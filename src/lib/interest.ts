// Cálculo de empréstimos do NEXUS FINANCE: juros, parcelas e cobrança por atraso.
// Todas as regras são escolhidas pelo usuário em cada empréstimo e ficam gravadas
// no próprio registro — mudar a sugestão nas Configurações não altera registros antigos.
//
// JUROS (taxa r = % / 100)
//   simple   -> juros = base × r por mês
//   compound -> juros sobre juros: saldo cresce × (1 + r) por mês
//   fixed    -> juros = principal × r, uma única vez (não depende do tempo)
//   Contagem (simple/compound):
//     monthly -> juros entram a cada mês completo desde a data do empréstimo
//     daily   -> pro rata: taxa mensal ÷ 30 por dia (30 dias = 1 mês)
//   Base (simple/compound):
//     original -> sempre sobre o valor emprestado
//     balance  -> sobre o saldo devedor. "Juros todo mês" = simple + balance + monthly:
//                 a pessoa paga os juros do mês e o valor emprestado só diminui
//                 quando ela paga além dos juros.
//
// VENCIMENTOS
//   - Juros (simple/compound) vencem a cada mês completo desde a data do empréstimo.
//   - Parcelado: usa as parcelas da tabela installments (valor e vencimento de cada uma).
//     Ao cadastrar, o valor emprestado (mais o juro fixo, se houver) é dividido em N
//     parcelas mensais; a 1ª vence na data informada (ou 1 mês após o empréstimo).
//     Quando a última parcela vence, tudo venceu.
//   - Sem parcelas: tudo vence na data de vencimento, se houver.
//
// ATRASO (opcional)
//   - Quem paga até o vencimento não paga atraso.
//   - Com tolerância de X dias, a cobrança só começa depois desses X dias
//     e conta apenas os dias após a tolerância.
//   - Cada dia de atraso cobra: daily_percent -> % do valor vencido e não pago;
//     fixed_daily   -> valor fixo em R$. Não há atraso sobre atraso.
//
// PAGAMENTOS quitam nesta ordem: atraso -> juros -> valor emprestado.
// Quando tudo é quitado, nada mais corre.

export type InterestMode = 'simple' | 'compound' | 'fixed'
export type InterestPeriod = 'monthly' | 'daily'
export type InterestBase = 'original' | 'balance'
export type LateFeeType = 'daily_percent' | 'fixed_daily'
export type LateMode = 'none' | LateFeeType

export type InterestTerms = {
  enabled: boolean
  rate: number // %
  mode: InterestMode
  period: InterestPeriod
  base: InterestBase
}
export type LateFee = { enabled: boolean; type: LateFeeType; value: number; graceDays: number }

// Espelha as colunas de public.user_settings usadas pelo app.
export type UserSettings = {
  default_interest_enabled: boolean
  default_monthly_interest_rate: number
  default_interest_mode: InterestMode
  default_interest_period: InterestPeriod
  default_interest_base: InterestBase
  default_late_interest_mode: LateMode
  default_late_interest_rate: number
  default_late_fee_fixed_daily: number
  default_late_grace_days: number
}

export const DEFAULT_SETTINGS: UserSettings = {
  default_interest_enabled: false,
  default_monthly_interest_rate: 0,
  default_interest_mode: 'simple',
  default_interest_period: 'monthly',
  default_interest_base: 'balance',
  default_late_interest_mode: 'none',
  default_late_interest_rate: 0,
  default_late_fee_fixed_daily: 0,
  default_late_grace_days: 0,
}
export const NO_LATE_FEE: LateFee = { enabled: false, type: 'fixed_daily', value: 0, graceDays: 0 }

export const MODE_LABEL: Record<InterestMode, string> = { simple: 'Simples', compound: 'Juros sobre juros', fixed: 'Fixo (único)' }
export const PERIOD_LABEL: Record<InterestPeriod, string> = { monthly: 'Meses completos', daily: 'Por dia (proporcional)' }
export const BASE_LABEL: Record<InterestBase, string> = { original: 'Sobre o valor emprestado', balance: 'Sobre o que ainda falta pagar' }
export const LATE_TYPE_LABEL: Record<LateFeeType, string> = { fixed_daily: 'R$ por dia', daily_percent: '% por dia sobre o valor atrasado' }

// Jeitos de cobrar em linguagem simples (o que aparece no formulário).
export type PlanKind = 'none' | 'interest_only' | 'fixed' | 'custom'
export const PLAN_PLAIN: Record<PlanKind, { title: string; example: string }> = {
  none: { title: 'Sem juros', example: 'Vai abatendo do total conforme os pagamentos' },
  interest_only: { title: 'Juros todo mês', example: 'Paga os juros do mês; o valor emprestado só diminui se pagar a mais' },
  fixed: { title: 'Valor fixo a mais', example: 'Ex.: emprestei R$ 1.000, recebo R$ 1.200' },
  custom: { title: 'Outro jeito', example: 'Juros sobre juros, por dia, sobre o valor original…' },
}
export function planOf(t: InterestTerms): PlanKind {
  if (!t.enabled) return 'none'
  if (t.mode === 'fixed') return 'fixed'
  if (t.mode === 'simple' && t.base === 'balance' && t.period === 'monthly') return 'interest_only'
  return 'custom'
}
export function applyPlan(t: InterestTerms, plan: PlanKind): InterestTerms {
  if (plan === 'none') return { ...t, enabled: false }
  if (plan === 'fixed') return { ...t, enabled: true, mode: 'fixed' }
  if (plan === 'interest_only') return { ...t, enabled: true, mode: 'simple', base: 'balance', period: 'monthly' }
  // "Outro jeito" começa em juros sobre juros para não coincidir com "Juros todo mês".
  return { ...t, enabled: true, mode: 'compound' }
}

export type PaymentLike = { amount: number; payment_date: string }
export type LoanBalance = {
  principal: number
  interest: number // juros gerados até hoje
  lateFee: number // atraso cobrado até hoje
  total: number
  paid: number
  outstanding: number // quanto falta receber hoje
  principalOutstanding: number
  interestOutstanding: number
  lateFeeOutstanding: number
  overdue: number // valor vencido e não pago (sem contar o atraso)
  daysLate: number
}

const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100
const EPS = 0.005

function parts(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return { y, m, d }
}
export function dayNumber(iso: string) {
  const { y, m, d } = parts(iso)
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000)
}
export function isoFromDay(n: number) {
  return new Date(n * 86400000).toISOString().slice(0, 10)
}
// Dia (número) do n-ésimo aniversário mensal de uma data; ajusta para o último dia do mês.
function anniversary(startIso: string, n: number) {
  const { y, m, d } = parts(startIso)
  const idx = m - 1 + n
  const ty = y + Math.floor(idx / 12)
  const tm = ((idx % 12) + 12) % 12
  const last = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate()
  return Math.floor(Date.UTC(ty, tm, Math.min(d, last)) / 86400000)
}
export function fullMonthsBetween(startIso: string, endIso: string) {
  const s = parts(startIso), e = parts(endIso)
  let n = (e.y - s.y) * 12 + (e.m - s.m)
  const end = dayNumber(endIso)
  while (n > 0 && anniversary(startIso, n) > end) n--
  return Math.max(0, n)
}

// Primeiro aniversário mensal da data de início que cai em fromIso ou depois (próximo vencimento dos juros).
export function nextMonthlyAfter(startIso: string, fromIso: string) {
  const from = dayNumber(fromIso)
  let n = Math.max(1, fullMonthsBetween(startIso, fromIso))
  while (anniversary(startIso, n) < from) n++
  return isoFromDay(anniversary(startIso, n))
}

export function termsActive(t: InterestTerms) {
  return t.enabled && Number(t.rate) > 0
}

export type ScheduleItem = { due_date: string; amount_due: number }
export type ScheduleOptions = { dueDate?: string | null; schedule?: ScheduleItem[]; lateFee?: LateFee }

export function addMonthsIso(iso: string, n: number) {
  return isoFromDay(anniversary(iso.slice(0, 10), n))
}
// Divide o total em N parcelas mensais (centavos de diferença vão na última).
export function buildInstallments(total: number, n: number, firstDueIso: string): ScheduleItem[] {
  const N = Math.max(1, Math.floor(n))
  const cents = Math.round(total * 100)
  const base = Math.floor(cents / N)
  return Array.from({ length: N }, (_, i) => ({
    due_date: addMonthsIso(firstDueIso, i),
    amount_due: (i === N - 1 ? cents - base * (N - 1) : base) / 100,
  }))
}

export function computeBalance(
  principal: number,
  terms: InterestTerms,
  payments: PaymentLike[],
  startIso: string | null | undefined,
  asOfIso: string,
  opts: ScheduleOptions = {},
): LoanBalance {
  const P = Number(principal) || 0
  const paidAll = payments.reduce((a, p) => a + Number(p.amount), 0)
  const late = opts.lateFee && opts.lateFee.enabled && Number(opts.lateFee.value) > 0 ? opts.lateFee : null
  const active = termsActive(terms)

  const result = (p: number, acc: number, fee: number, interest: number, feeTotal: number, overdue: number, daysLate: number): LoanBalance => {
    const po = Math.max(0, round2(p)), io = Math.max(0, round2(acc)), fo = Math.max(0, round2(fee))
    const out = round2(po + io + fo)
    const done = out < EPS
    return {
      principal: round2(P), interest: round2(interest), lateFee: round2(feeTotal), total: round2(P + interest + feeTotal),
      paid: round2(paidAll), outstanding: done ? 0 : out,
      principalOutstanding: po, interestOutstanding: io, lateFeeOutstanding: fo,
      overdue: done ? 0 : Math.max(0, round2(overdue)), daysLate: done ? 0 : daysLate,
    }
  }

  // Sem juros, sem atraso e sem data de vencimento: comportamento original do app (principal − pagamentos).
  // Com vencimento ou parcelas, segue o cálculo abaixo para saber se há valor vencido (status Atrasado).
  if (!active && !late && !opts.dueDate && !(opts.schedule && opts.schedule.length)) return result(Math.max(0, P - paidAll), 0, 0, 0, 0, 0, 0)

  const r = active ? Number(terms.rate) / 100 : 0
  const fixed = active && terms.mode === 'fixed'
  const start = (startIso || asOfIso).slice(0, 10)
  const s = dayNumber(start)
  const asOf = dayNumber(asOfIso)

  // Pagamentos por dia (datas anteriores ao início contam no dia do início).
  const payByDay = new Map<number, number>()
  let lastPay = s
  for (const p of payments) {
    const d = Math.max(s, dayNumber(p.payment_date))
    payByDay.set(d, (payByDay.get(d) || 0) + Number(p.amount))
    lastPay = Math.max(lastPay, d)
  }
  const end = Math.max(asOf, lastPay)

  // Vencimentos.
  const schedule = (opts.schedule || []).map(it => ({ day: dayNumber(it.due_date), amount: Number(it.amount_due) || 0 })).sort((a, b) => a.day - b.day)
  const N = schedule.length
  const finalDue = opts.dueDate ? dayNumber(opts.dueDate) : null
  const J = fixed ? P * r : 0

  let p = P, acc = 0, fee = 0, interestTotal = 0, feeTotal = 0, paidNonFee = 0
  let overdue = 0, daysLate = 0
  const snapshots: Array<[number, number]> = [] // [dia do aniversário, juros gerados até ele]
  let nextN = 1
  let nextAnniv = anniversary(start, 1)

  if (fixed) { acc += J; interestTotal += J }

  const accrue = (d: number) => {
    if (active && !fixed && terms.period === 'daily') {
      const k = 1 / 30
      const t = (d - s) / 30
      let add: number
      if (terms.mode === 'simple') add = (terms.base === 'original' ? P : p) * r * k
      else if (terms.base === 'original') add = P * (Math.pow(1 + r, t) - Math.pow(1 + r, t - k))
      else add = (p + acc) * (Math.pow(1 + r, k) - 1)
      acc += add; interestTotal += add
    }
    if (d === nextAnniv) {
      if (active && !fixed && terms.period === 'monthly') {
        let add: number
        if (terms.mode === 'simple') add = (terms.base === 'original' ? P : p) * r
        else if (terms.base === 'original') add = P * Math.pow(1 + r, nextN - 1) * r
        else add = (p + acc) * r
        acc += add; interestTotal += add
      }
      snapshots.push([d, interestTotal])
      nextN++
      nextAnniv = anniversary(start, nextN)
    }
  }

  // Quanto já deveria ter sido pago (sem atraso) até o dia ref.
  const dueAt = (ref: number) => {
    if (finalDue !== null && !N && ref >= finalDue) return P + interestTotal
    let interestDue = 0
    if (!fixed) for (let i = snapshots.length - 1; i >= 0; i--) if (snapshots[i][0] <= ref) { interestDue = snapshots[i][1]; break }
    let scheduled = 0
    if (N) {
      let k = 0
      for (const it of schedule) if (it.day <= ref) { scheduled += it.amount; k++ }
      if (k === N) return P + interestTotal
    }
    return interestDue + scheduled
  }

  for (let d = s; d <= end; d++) {
    if (d > s) accrue(d)
    const amt = payByDay.get(d)
    if (amt) {
      let rest = amt
      const toFee = Math.min(fee, rest); fee -= toFee; rest -= toFee
      const toInt = Math.min(acc, rest); acc -= toInt; rest -= toInt
      p -= rest
      paidNonFee += amt - toFee
      if (p + acc + fee < EPS) return result(0, 0, 0, interestTotal, feeTotal, 0, 0)
    }
    if (late) {
      overdue = Math.max(0, dueAt(d - late.graceDays - 1) - paidNonFee)
      if (overdue > EPS) {
        const add = late.type === 'daily_percent' ? overdue * (Number(late.value) / 100) : Number(late.value)
        fee += add; feeTotal += add; daysLate++
      } else daysLate = 0
    } else {
      overdue = Math.max(0, dueAt(d - 1) - paidNonFee)
      daysLate = overdue > EPS ? daysLate + 1 : 0
    }
  }
  return result(p, acc, fee, interestTotal, feeTotal, overdue, daysLate)
}

const brl = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v)

export function describeTerms(t: InterestTerms, legacyRate?: number) {
  if (!t.enabled) {
    return Number(legacyRate) > 0 ? `Sem juros calculados (taxa ${Number(legacyRate)}% registrada)` : 'Sem juros'
  }
  const plan = planOf(t)
  if (plan === 'interest_only') return `Juros todo mês · ${Number(t.rate)}% a.m.`
  if (t.mode === 'fixed') return `Valor fixo a mais · ${Number(t.rate)}%`
  return `${MODE_LABEL[t.mode]} ${Number(t.rate)}% a.m. · ${PERIOD_LABEL[t.period].toLowerCase()} · ${BASE_LABEL[t.base].toLowerCase()}`
}

export function describeLateFee(l: LateFee) {
  if (!l.enabled || !(Number(l.value) > 0)) return ''
  const v = l.type === 'daily_percent' ? `${Number(l.value)}% ao dia` : `${brl(Number(l.value))} por dia`
  return `Atraso: ${v}${l.graceDays ? ` após ${l.graceDays} dia(s) de tolerância` : ''}`
}

// Frase de exemplo mostrada no cadastro.
export function interestPreview(t: InterestTerms, amount?: number, installments?: number | null) {
  const P = Number(amount) || 0
  if (P <= 0) return ''
  const N = installments && installments > 0 ? Math.floor(installments) : 0
  if (!termsActive(t)) return N ? `${N}x de ${brl(P / N)} sem juros` : ''
  const r = Number(t.rate) / 100
  if (t.mode === 'fixed') {
    const total = P * (1 + r)
    return `Total a receber ${brl(total)}${N ? ` · ${N}x de ${brl(total / N)}` : ''}`
  }
  if (planOf(t) === 'interest_only') return `${brl(P * r)} de juros por mês; os ${brl(P)} continuam até serem pagos`
  if (t.mode === 'simple') return `${brl(P * r)} de juros por mês`
  return `${brl(P * r)} de juros no 1º mês, ${brl(P * (1 + r) * r)} no 2º`
}
