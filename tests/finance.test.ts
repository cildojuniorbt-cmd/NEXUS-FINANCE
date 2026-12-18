import { test } from 'node:test'
import assert from 'node:assert/strict'
import { byCategory, change, monthsBack, perBusiness, series, totals } from '../src/lib/finance.ts'

const incomes = [
  { id: 'i1', description: 'Salário', amount: 3500, category: 'Salário', income_date: '2026-12-05', business_id: null },
  { id: 'i2', description: 'Venda', amount: 1200, category: 'Vendas', income_date: '2026-12-10', business_id: 'b1' },
  { id: 'i3', description: 'Venda', amount: 800, category: 'Vendas', income_date: '2026-11-20', business_id: 'b1' },
]
const expenses = [
  { id: 'e1', description: 'Mercado', amount: 600, category: 'Alimentação', expense_date: '2026-12-06', business_id: null },
  { id: 'e2', description: 'Fornecedor', amount: 450.5, category: 'Outros', expense_date: '2026-12-08', business_id: 'b1' },
  { id: 'e3', description: 'Luz', amount: 180, category: 'Contas', expense_date: '2026-11-15' },
]

test('totais do mês e do período todo', () => {
  assert.deepEqual(totals(incomes, expenses, '2026-12'), { income: 4700, expense: 1050.5, balance: 3649.5, incomeCount: 2, expenseCount: 2 })
  assert.equal(totals(incomes, expenses, 'all').income, 5500)
})

test('por empresa e pessoal (despesa sem empresa conta como pessoal)', () => {
  const r = perBusiness([{ id: 'b1', name: 'Loja' }], incomes, expenses, '2026-12')
  assert.equal(r.rows[0].income, 1200)
  assert.equal(r.rows[0].expense, 450.5)
  assert.equal(r.rows[0].balance, 749.5)
  assert.equal(r.personal.income, 3500)
  assert.equal(totals(incomes, expenses, '2026-11', null).expense, 180)
})

test('meses anteriores e série', () => {
  assert.deepEqual(monthsBack('2027-02', 4), ['2026-11', '2026-12', '2027-01', '2027-02'])
  const s = series(incomes, expenses, '2026-12', 2)
  assert.deepEqual(s.map(x => [x.ym, x.income, x.expense]), [['2026-11', 800, 180], ['2026-12', 4700, 1050.5]])
})

test('categorias e variação', () => {
  assert.deepEqual(byCategory(incomes), [{ c: 'Salário', v: 3500 }, { c: 'Vendas', v: 2000 }])
  assert.equal(change(150, 100), 50)
  assert.equal(change(50, 0), null)
})
