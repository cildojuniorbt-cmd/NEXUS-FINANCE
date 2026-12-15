import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildInstallments, computeBalance, fullMonthsBetween, nextMonthlyAfter } from '../src/lib/interest.ts'
import type { InterestTerms } from '../src/lib/interest.ts'

const T = (over: Partial<InterestTerms>): InterestTerms => ({ enabled: true, rate: 10, mode: 'simple', period: 'monthly', base: 'original', ...over })
const pay = (amount: number, payment_date: string) => ({ amount, payment_date })

test('sem juros mantém comportamento antigo (principal - pagamentos)', () => {
  const b = computeBalance(1000, T({ enabled: false, rate: 5 }), [pay(300, '2026-02-01')], '2026-01-01', '2026-12-01')
  assert.equal(b.interest, 0)
  assert.equal(b.outstanding, 700)
})

test('juros ativado com taxa 0 não gera juros', () => {
  assert.equal(computeBalance(1000, T({ rate: 0 }), [], '2026-01-01', '2026-06-01').outstanding, 1000)
})

test('meses completos por aniversário, incluindo fim de mês', () => {
  assert.equal(fullMonthsBetween('2026-01-15', '2026-02-14'), 0)
  assert.equal(fullMonthsBetween('2026-01-15', '2026-02-15'), 1)
  assert.equal(fullMonthsBetween('2026-01-31', '2026-02-28'), 1)
  assert.equal(fullMonthsBetween('2026-01-31', '2026-03-30'), 1)
  assert.equal(fullMonthsBetween('2026-01-31', '2026-03-31'), 2)
  assert.equal(fullMonthsBetween('2026-05-10', '2026-03-01'), 0)
})

test('simples, meses completos, sobre o original', () => {
  const b = computeBalance(1000, T({}), [], '2026-01-10', '2026-04-09')
  assert.equal(b.interest, 200) // 2 meses completos
  assert.equal(b.outstanding, 1200)
})

test('composto, meses completos, sobre o original', () => {
  const b = computeBalance(1000, T({ mode: 'compound' }), [], '2026-01-10', '2026-04-10')
  assert.equal(b.outstanding, 1331)
})

test('simples pro rata diário: 15 dias = meio mês', () => {
  assert.equal(computeBalance(1000, T({ period: 'daily' }), [], '2026-01-01', '2026-01-16').interest, 50)
})

test('composto diário: 30 dias = exatamente 1 mês', () => {
  assert.equal(computeBalance(1000, T({ mode: 'compound', period: 'daily' }), [], '2026-01-01', '2026-01-31').outstanding, 1100)
})

test('fixo: aplicado uma vez, independente do tempo', () => {
  const b = computeBalance(1000, T({ mode: 'fixed', rate: 20 }), [pay(200, '2026-03-01')], '2026-01-01', '2027-01-01')
  assert.equal(b.total, 1200)
  assert.equal(b.outstanding, 1000)
})

test('base original: pagamento parcial abate do total, juros seguem sobre o principal', () => {
  const b = computeBalance(1000, T({}), [pay(500, '2026-02-01')], '2026-01-01', '2026-03-01')
  assert.equal(b.interest, 200)
  assert.equal(b.outstanding, 700)
})

test('base saldo devedor: pagamento quita juros primeiro e reduz a base', () => {
  // mês 1: juros 100 -> paga 600 (100 juros + 500 principal) -> principal 500
  // mês 2: juros 50 -> saldo 550
  const b = computeBalance(1000, T({ base: 'balance' }), [pay(600, '2026-02-01')], '2026-01-01', '2026-03-01')
  assert.equal(b.interest, 150)
  assert.equal(b.outstanding, 550)
})

test('quitado: juros param de correr depois da quitação', () => {
  const orig = computeBalance(1000, T({}), [pay(1100, '2026-02-01')], '2026-01-01', '2027-01-01')
  assert.equal(orig.outstanding, 0)
  assert.equal(orig.interest, 100)
  const bal = computeBalance(1000, T({ base: 'balance', mode: 'compound' }), [pay(1100, '2026-02-01')], '2026-01-01', '2027-01-01')
  assert.equal(bal.outstanding, 0)
})

test('pagamento com data anterior ao início é tratado na data de início', () => {
  const b = computeBalance(1000, T({ base: 'balance' }), [pay(1000, '2025-12-01')], '2026-01-01', '2026-06-01')
  assert.equal(b.outstanding, 0)
})

// ---- Juros todo mês, parcelas e atraso ----
const fee = (type: 'fixed_daily' | 'daily_percent', value: number, graceDays = 0) => ({ enabled: true, type, value, graceDays })
const ONLY = T({ rate: 5, mode: 'simple', base: 'balance', period: 'monthly' })

test('juros todo mês: pagando só os juros, o valor emprestado continua igual', () => {
  const b = computeBalance(5000, ONLY, [pay(250, '2026-02-01'), pay(250, '2026-03-01'), pay(250, '2026-04-01')], '2026-01-01', '2026-04-15')
  assert.equal(b.outstanding, 5000)
  assert.equal(b.overdue, 0)
})

test('juros todo mês: pagar a mais abate do valor emprestado e reduz os juros seguintes', () => {
  const b = computeBalance(5000, ONLY, [pay(1250, '2026-02-01')], '2026-01-01', '2026-03-01')
  assert.equal(b.principalOutstanding, 4000)
  assert.equal(b.interestOutstanding, 200) // 5% de 4.000
})

test('atraso R$ por dia: juros do mês vencido e não pago', () => {
  // juros de 250 vencem em 01/02; sem pagamento, 02/02 a 06/02 = 5 dias × R$10
  const b = computeBalance(5000, ONLY, [], '2026-01-01', '2026-02-06', { lateFee: fee('fixed_daily', 10) })
  assert.equal(b.lateFee, 50)
  assert.equal(b.daysLate, 5)
  assert.equal(b.outstanding, 5300)
})

test('atraso: quem paga no dia do vencimento não paga atraso', () => {
  const b = computeBalance(5000, ONLY, [pay(250, '2026-02-01')], '2026-01-01', '2026-02-20', { lateFee: fee('fixed_daily', 10) })
  assert.equal(b.lateFee, 0)
})

test('atraso: tolerância de 3 dias', () => {
  // vence 01/02; tolerância 02-04/02; cobra 05/02 e 06/02
  const b = computeBalance(5000, ONLY, [], '2026-01-01', '2026-02-06', { lateFee: fee('fixed_daily', 10, 3) })
  assert.equal(b.lateFee, 20)
  const ok = computeBalance(5000, ONLY, [pay(250, '2026-02-04')], '2026-01-01', '2026-02-10', { lateFee: fee('fixed_daily', 10, 3) })
  assert.equal(ok.lateFee, 0)
})

test('atraso: pagamento quita primeiro o atraso, depois juros, depois o valor emprestado', () => {
  // vence 01/02; atraso em 02/02 e 03/02 = 20; paga 270 em 04/02: 20 atraso + 250 juros
  const b = computeBalance(5000, ONLY, [pay(270, '2026-02-04')], '2026-01-01', '2026-02-20', { lateFee: fee('fixed_daily', 10) })
  assert.equal(b.lateFee, 20)
  assert.equal(b.outstanding, 5000)
})

test('parcelado sem juros: abate conforme paga, sem atraso se pagar em dia', () => {
  const opts = { schedule: buildInstallments(1200, 3, '2026-02-01'), lateFee: fee('daily_percent', 1) }
  const b = computeBalance(1200, T({ enabled: false }), [pay(400, '2026-02-01'), pay(400, '2026-03-01')], '2026-01-01', '2026-03-10', opts)
  assert.equal(b.outstanding, 400)
  assert.equal(b.lateFee, 0)
})

test('parcelado sem juros: atraso de % ao dia sobre a parcela vencida', () => {
  const opts = { schedule: buildInstallments(1200, 3, '2026-02-01'), lateFee: fee('daily_percent', 1) }
  const b = computeBalance(1200, T({ enabled: false }), [], '2026-01-01', '2026-02-03', opts)
  assert.equal(b.overdue, 400)
  assert.equal(b.lateFee, 8) // 2 dias × 1% de 400
})

test('parcelado sem atraso configurado mantém o cálculo antigo', () => {
  const b = computeBalance(1200, T({ enabled: false }), [pay(100, '2026-02-01')], '2026-01-01', '2026-12-01', { schedule: buildInstallments(1200, 3, '2026-02-01') })
  assert.equal(b.outstanding, 1100)
})

test('valor fixo parcelado: total dividido nas parcelas', () => {
  const opts = { schedule: buildInstallments(1200, 2, '2026-02-01'), lateFee: fee('fixed_daily', 5) }
  const b = computeBalance(1000, T({ mode: 'fixed', rate: 20 }), [pay(600, '2026-02-01')], '2026-01-01', '2026-02-20', opts)
  assert.equal(b.outstanding, 600)
  assert.equal(b.lateFee, 0)
})

test('sem parcelas: tudo vence na data de vencimento', () => {
  const b = computeBalance(1000, T({ enabled: false }), [], '2026-01-01', '2026-03-03', { dueDate: '2026-03-01', lateFee: fee('fixed_daily', 2) })
  assert.equal(b.overdue, 1000)
  assert.equal(b.lateFee, 4)
})

test('parcelas: divide centavos e coloca a diferença na última', () => {
  const s = buildInstallments(1000, 3, '2026-01-31')
  assert.deepEqual(s.map(x => x.amount_due), [333.33, 333.33, 333.34])
  assert.deepEqual(s.map(x => x.due_date), ['2026-01-31', '2026-02-28', '2026-03-31'])
})

test('sem juros com vencimento passado fica atrasado, sem mudar o saldo', () => {
  const b = computeBalance(1000, T({ enabled: false }), [pay(200, '2026-01-20')], '2026-01-01', '2026-02-11', { dueDate: '2026-02-01' })
  assert.equal(b.outstanding, 800)
  assert.equal(b.interest, 0)
  assert.equal(b.overdue, 800)
  assert.equal(b.daysLate, 10)
})

test('sem juros e parcelado: só a parcela vencida conta como atraso', () => {
  const schedule = buildInstallments(900, 3, '2026-02-01')
  const b = computeBalance(900, T({ enabled: false }), [], '2026-01-01', '2026-02-10', { schedule })
  assert.equal(b.outstanding, 900)
  assert.equal(b.overdue, 300)
})

test('sem juros, vencimento no futuro: não está atrasado', () => {
  const b = computeBalance(1000, T({ enabled: false }), [], '2026-01-01', '2026-01-20', { dueDate: '2026-02-01' })
  assert.equal(b.overdue, 0)
  assert.equal(b.outstanding, 1000)
})

test('próximo vencimento dos juros: aniversário mensal a partir de hoje', () => {
  assert.equal(nextMonthlyAfter('2026-09-12', '2026-12-12'), '2026-12-12')
  assert.equal(nextMonthlyAfter('2026-09-12', '2026-12-13'), '2027-01-12')
  assert.equal(nextMonthlyAfter('2026-01-31', '2026-02-10'), '2026-02-28')
  assert.equal(nextMonthlyAfter('2026-12-10', '2026-12-10'), '2027-01-10')
})
