import { test } from 'node:test'
import assert from 'node:assert/strict'
import { paymentAmount, planFromVoice, resolveLoan, resolvePerson } from '../src/lib/assistant.ts'
import type { LoanPlanLike } from '../src/lib/assistant.ts'

const base: LoanPlanLike = {
  terms: { enabled: false, rate: 0, mode: 'simple', period: 'monthly', base: 'balance' },
  installments: null,
  lateFee: { enabled: false, type: 'fixed_daily', value: 0, graceDays: 0 },
}

test('juros todo mês vira simples, sobre o saldo, mensal', () => {
  const p = planFromVoice({ pessoa_nome: 'João', valor: 5000, tipo: 'juros_todo_mes', taxa: 5, parcelas: 3 }, base)
  assert.deepEqual(p.terms, { enabled: true, rate: 5, mode: 'simple', period: 'monthly', base: 'balance' })
  assert.equal(p.installments, null) // juros todo mês não é parcelado
})

test('valor fixo e parcelado', () => {
  const p = planFromVoice({ pessoa_nome: 'Ana', valor: 1000, tipo: 'valor_fixo', taxa: 20, parcelas: 4 }, base)
  assert.equal(p.terms.mode, 'fixed')
  assert.equal(p.terms.rate, 20)
  assert.equal(p.installments, 4)
})

test('juros sem taxa vira sem juros', () => {
  assert.equal(planFromVoice({ pessoa_nome: 'Ana', valor: 100, tipo: 'juros_todo_mes', taxa: null }, base).terms.enabled, false)
})

test('atraso falado substitui a sugestão; sem falar, segue a sugestão', () => {
  const withDefault = { ...base, lateFee: { enabled: true, type: 'daily_percent' as const, value: 1, graceDays: 2 } }
  const spoken = planFromVoice({ pessoa_nome: 'Ana', valor: 100, tipo: 'sem_juros', atraso_tipo: 'fixed_daily', atraso_valor: 10 }, withDefault)
  assert.deepEqual(spoken.lateFee, { enabled: true, type: 'fixed_daily', value: 10, graceDays: 0 })
  assert.deepEqual(planFromVoice({ pessoa_nome: 'Ana', valor: 100, tipo: 'sem_juros' }, withDefault).lateFee, withDefault.lateFee)
})

const people = [
  { id: 'p1', full_name: 'João Silva' },
  { id: 'p2', full_name: 'Maria Souza' },
  { id: 'p3', full_name: 'Maria Lima' },
]

test('pessoa: por id, por nome exato, por primeiro nome único', () => {
  assert.equal(resolvePerson(people, 'p2', 'x')?.id, 'p2')
  assert.equal(resolvePerson(people, null, 'joao silva')?.id, 'p1')
  assert.equal(resolvePerson(people, null, 'João')?.id, 'p1')
  assert.equal(resolvePerson(people, null, 'Maria'), null) // ambíguo
  assert.equal(resolvePerson(people, 'nao-existe', 'Pedro'), null)
})

test('empréstimo: único pendente da pessoa é escolhido sozinho', () => {
  const loans = [{ id: 'r1', person_id: 'p1' }, { id: 'r2', person_id: 'p2' }, { id: 'r3', person_id: 'p2' }]
  assert.equal(resolveLoan(loans, 'p1').loan?.id, 'r1')
  assert.equal(resolveLoan(loans, 'p2').loan, null)
  assert.equal(resolveLoan(loans, 'p2').options.length, 2)
  assert.equal(resolveLoan(loans, 'p2', 'r3').loan?.id, 'r3')
  assert.equal(resolveLoan(loans, 'p2', 'r1').loan, null) // id de outra pessoa não vale
})

test('valor do recebimento: quitar tudo e limite do saldo', () => {
  assert.equal(paymentAmount({ pessoa_nome: 'x', quitou_tudo: true }, 550.5), 550.5)
  assert.equal(paymentAmount({ pessoa_nome: 'x', quitou_tudo: false, valor: 200 }, 550.5), 200)
  assert.equal(paymentAmount({ pessoa_nome: 'x', quitou_tudo: false, valor: 900 }, 550.5), 550.5)
})
