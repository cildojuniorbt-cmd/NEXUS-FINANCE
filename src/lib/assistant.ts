// Assistente de voz: tipos das ações devolvidas pela função "assistente" e regras puras
// para transformá-las em registros do app. Nada aqui acessa a rede ou o banco.
import type { InterestTerms, LateFee, LateFeeType } from './interest'

const NO_LATE_FEE: LateFee = { enabled: false, type: 'fixed_daily', value: 0, graceDays: 0 }

export type LoanTipo = 'sem_juros' | 'juros_todo_mes' | 'valor_fixo'

export type VoiceLoan = {
  pessoa_id?: string | null
  pessoa_nome: string
  descricao?: string
  valor: number
  data_emprestimo?: string
  tipo: LoanTipo
  taxa?: number | null
  parcelas?: number | null
  vencimento?: string | null
  atraso_tipo?: LateFeeType | null
  atraso_valor?: number | null
  tolerancia_dias?: number | null
}
export type VoicePayment = {
  pessoa_id?: string | null
  pessoa_nome: string
  registro_id?: string | null
  valor?: number | null
  quitou_tudo: boolean
  data?: string
  observacao?: string | null
}
export type VoiceExpense = { descricao: string; valor: number; categoria: string; data?: string; empresa_id?: string | null }
export type VoiceIncome = { descricao: string; valor: number; categoria: string; data?: string; empresa_id?: string | null; empresa_nome?: string | null }
export type VoiceBusiness = { nome: string; tipo: 'empresa' | 'mei' | 'autonomo' | 'outro' }
export type VoicePerson = { nome: string; telefone?: string | null }
export type QueryTipo =
  | 'saldo_pessoa' | 'atrasados' | 'total_a_receber' | 'resumo_mes' | 'proximos_vencimentos'
  | 'quem_deve' | 'maior_devedor' | 'pago_pessoa' | 'gastos_mes' | 'recebido_mes' | 'emprestado' | 'pessoas' | 'gastos_categoria'
  | 'ganhos_mes' | 'saldo_mes' | 'empresa_resumo' | 'ganhos_categoria'
export type VoiceQuery = {
  tipo: QueryTipo
  pessoa_id?: string | null
  pessoa_nome?: string
  mes?: string | null
  empresa_id?: string | null
  empresa_nome?: string | null
}

export type AssistantAction =
  | { action: 'registrar_emprestimo'; input: VoiceLoan }
  | { action: 'registrar_recebimento'; input: VoicePayment }
  | { action: 'registrar_despesa'; input: VoiceExpense }
  | { action: 'cadastrar_pessoa'; input: VoicePerson }
  | { action: 'registrar_entrada'; input: VoiceIncome }
  | { action: 'cadastrar_empresa'; input: VoiceBusiness }
  | { action: 'consultar'; input: VoiceQuery }
  | { action: 'abrir_relatorio'; input: { mes: string } }
  | { action: 'nao_entendi'; input: { mensagem: string; sugestoes?: string[] } }
  | { action: 'conversa'; input: { mensagem: string; sugestoes?: string[] } }
  | { action: 'navegar'; input: { tela: Screen } }
  | { action: 'perguntar'; input: { mensagem: string; pendente: Pending; sugestoes?: string[] } }

export type Screen = 'overview' | 'people' | 'receivables' | 'expenses' | 'reports' | 'settings' | 'finance' | 'incomes' | 'businesses'
/** Pedido incompleto guardado enquanto o assistente pergunta o que falta. */
export type Pending =
  | { action: 'registrar_emprestimo'; input: Partial<VoiceLoan>; falta: 'valor' | 'pessoa' }
  | { action: 'registrar_recebimento'; input: Partial<VoicePayment>; falta: 'valor' | 'pessoa' }
  | { action: 'registrar_despesa'; input: Partial<VoiceExpense>; falta: 'valor' | 'descricao' }
  | { action: 'cadastrar_pessoa'; input: Partial<VoicePerson>; falta: 'pessoa' }
  | { action: 'registrar_entrada'; input: Partial<VoiceIncome>; falta: 'valor' | 'tipo' }
  | { action: 'cadastrar_empresa'; input: Partial<VoiceBusiness>; falta: 'nome' }

export type LoanPlanLike = { terms: InterestTerms; installments: number | null; lateFee: LateFee }

const isIso = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
export const validDate = (v: unknown, fallback: string) => (isIso(v) ? v : fallback)

/** Condições do empréstimo a partir do que foi falado. O que não foi dito segue a sugestão das Configurações. */
export function planFromVoice(v: VoiceLoan, base: LoanPlanLike): LoanPlanLike {
  const rate = Number(v.taxa) > 0 ? Number(v.taxa) : 0
  let terms: InterestTerms
  if (v.tipo === 'juros_todo_mes' && rate > 0) terms = { ...base.terms, enabled: true, rate, mode: 'simple', base: 'balance', period: 'monthly' }
  else if (v.tipo === 'valor_fixo' && rate > 0) terms = { ...base.terms, enabled: true, rate, mode: 'fixed' }
  else terms = { ...base.terms, enabled: false, rate: 0 }
  const n = Number(v.parcelas)
  const installments = v.tipo !== 'juros_todo_mes' && Number.isFinite(n) && n >= 2 ? Math.min(360, Math.floor(n)) : null
  const lateValue = Number(v.atraso_valor)
  const lateFee: LateFee = v.atraso_tipo && lateValue > 0
    ? { enabled: true, type: v.atraso_tipo, value: lateValue, graceDays: Math.max(0, Math.floor(Number(v.tolerancia_dias) || 0)) }
    : base.lateFee.enabled ? base.lateFee : NO_LATE_FEE
  return { terms, installments, lateFee }
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

/** Acha a pessoa pelo id devolvido pela IA ou, se não veio, pelo nome (exato ou primeiro nome único). */
export function resolvePerson<P extends { id: string; full_name: string }>(people: P[], id?: string | null, name?: string): P | null {
  if (id) { const byId = people.find(p => p.id === id); if (byId) return byId }
  if (!name) return null
  const n = norm(name)
  const exact = people.filter(p => norm(p.full_name) === n)
  if (exact.length === 1) return exact[0]
  const first = people.filter(p => norm(p.full_name).split(/\s+/)[0] === n.split(/\s+/)[0])
  return first.length === 1 ? first[0] : null
}

/** Empréstimo a receber: o indicado pela IA, se for da pessoa e tiver saldo; senão o único pendente dela. */
export function resolveLoan<L extends { id: string; person_id: string }>(openLoans: L[], personId: string | null, loanId?: string | null): { loan: L | null; options: L[] } {
  const options = personId ? openLoans.filter(l => l.person_id === personId) : []
  const chosen = loanId ? options.find(l => l.id === loanId) || null : null
  return { loan: chosen || (options.length === 1 ? options[0] : null), options }
}

/** Valor do recebimento: quitar tudo usa o saldo; nunca passa do saldo. */
export function paymentAmount(v: VoicePayment, outstanding: number): number {
  const raw = v.quitou_tudo || !(Number(v.valor) > 0) ? outstanding : Number(v.valor)
  return Math.round(Math.min(raw, outstanding) * 100) / 100
}

export const ERROR_TEXT: Record<string, string> = {
  not_configured: 'O assistente ainda não foi ativado: falta colocar a chave da IA no Supabase.',
  limit: 'Você chegou ao limite de comandos de voz de hoje. Amanhã libera de novo.',
  unauthorized: 'Sua sessão expirou. Entre de novo para usar o assistente.',
  ai_error: 'A IA não respondeu agora. Tente de novo em instantes.',
  not_deployed: 'O assistente ainda não foi publicado no Supabase.',
  network: 'Sem conexão com o servidor. Confira a internet e tente de novo.',
}
