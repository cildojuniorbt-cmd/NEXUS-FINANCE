// Finanças do dia a dia (independente dos empréstimos): entradas, saídas e empresas.
// Funções puras, sem acesso ao banco, para o app e para o assessor.

export type Income = { id: string; description: string; amount: number; category?: string | null; income_date: string; business_id?: string | null; notes?: string | null }
export type ExpenseLike = { id: string; description: string; amount: number; category?: string | null; expense_date: string; business_id?: string | null }
export type Business = { id: string; name: string; kind?: string | null; document?: string | null; notes?: string | null }

export const INCOME_CATEGORIES = ['Salário', 'Vendas', 'Serviços', 'Comissão', 'Aluguel', 'Investimentos', 'Reembolso', 'Outros']
export const BUSINESS_KINDS: Record<string, string> = { empresa: 'Empresa', mei: 'MEI', autonomo: 'Autônomo / freelancer', outro: 'Outro' }

/** 'all' = todo o período; senão AAAA-MM. */
export const inMonth = (iso: string | null | undefined, ym: string) => ym === 'all' || (iso || '').slice(0, 7) === ym
const sum = (xs: { amount: number }[]) => Math.round(xs.reduce((a, x) => a + Number(x.amount), 0) * 100) / 100

export type Totals = { income: number; expense: number; balance: number; incomeCount: number; expenseCount: number }
export function totals(incomes: Income[], expenses: ExpenseLike[], ym: string, businessId?: string | null): Totals {
  const byBiz = <T extends { business_id?: string | null }>(x: T) => businessId === undefined || (x.business_id || null) === businessId
  const inc = incomes.filter(i => inMonth(i.income_date, ym) && byBiz(i))
  const exp = expenses.filter(e => inMonth(e.expense_date, ym) && byBiz(e))
  const income = sum(inc), expense = sum(exp)
  return { income, expense, balance: Math.round((income - expense) * 100) / 100, incomeCount: inc.length, expenseCount: exp.length }
}

/** Mês anterior de AAAA-MM. */
export function prevMonth(ym: string) {
  const [y, m] = ym.split('-').map(Number)
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
}
/** Últimos n meses terminando em ym (do mais antigo ao mais novo). */
export function monthsBack(ym: string, n: number) {
  const out = [ym]
  while (out.length < n) out.unshift(prevMonth(out[0]))
  return out
}
export function series(incomes: Income[], expenses: ExpenseLike[], endYm: string, n = 6) {
  return monthsBack(endYm, n).map(ym => ({ ym, ...totals(incomes, expenses, ym) }))
}

export function byCategory<T extends { amount: number; category?: string | null }>(items: T[], fallback = 'Outros') {
  const map = new Map<string, number>()
  for (const x of items) map.set(x.category || fallback, (map.get(x.category || fallback) || 0) + Number(x.amount))
  return [...map.entries()].map(([c, v]) => ({ c, v: Math.round(v * 100) / 100 })).sort((a, b) => b.v - a.v)
}

/** Faturamento, custos e lucro de cada empresa no período, mais a linha "Pessoal". */
export function perBusiness(businesses: Business[], incomes: Income[], expenses: ExpenseLike[], ym: string) {
  const rows = businesses.map(b => ({ id: b.id as string | null, name: b.name, ...totals(incomes, expenses, ym, b.id) }))
  const personal = totals(incomes, expenses, ym, null)
  return { rows, personal: { id: null, name: 'Pessoal', ...personal } }
}

/** Variação percentual entre dois valores (null se não dá para comparar). */
export function change(now: number, before: number) {
  if (!(before > 0)) return null
  return Math.round(((now - before) / before) * 1000) / 10
}
