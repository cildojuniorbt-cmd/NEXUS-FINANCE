import { test } from 'node:test'
import assert from 'node:assert/strict'
import { categoryOf, findMonth, matchPerson, think, wordsToDigits } from '../src/lib/brain.ts'
import type { BrainCtx } from '../src/lib/brain.ts'

// Terça-feira, 15/12/2026
const ctx: BrainCtx = {
  today: '2026-12-15',
  people: [
    { id: 'p1', full_name: 'João Silva' },
    { id: 'p2', full_name: 'Maria Souza' },
    { id: 'p3', full_name: 'Carlos Lima' },
    { id: 'p4', full_name: 'Ana Paula Costa' },
  ],
  openLoans: [
    { id: 'r1', person_id: 'p1', title: 'Empréstimo do carro', outstanding: 5250 },
    { id: 'r2', person_id: 'p2', title: 'Reforma da loja', outstanding: 2350 },
    { id: 'r3', person_id: 'p3', title: 'Celular parcelado', outstanding: 800 },
    { id: 'r4', person_id: 'p3', title: 'Conserto da moto', outstanding: 300 },
  ],
}
const go = (t: string) => think(t, ctx) as any

test('números por extenso e abreviados', () => {
  assert.equal(wordsToDigits('dois mil e quinhentos reais'), '2500 reais')
  assert.equal(wordsToDigits('5 mil'), '5000')
  assert.equal(wordsToDigits('1,5 mil'), '1500')
  assert.equal(wordsToDigits('cento e vinte e cinco'), '125')
  assert.equal(wordsToDigits('mil reais'), '1000 reais')
  assert.equal(wordsToDigits('um emprestimo'), 'um emprestimo')
})

test('empréstimo para pessoa nova, "anota aí"', () => {
  const a = go('Emprestei 500 reais pro Lucas Pereira, anota aí')
  assert.equal(a.action, 'registrar_emprestimo')
  assert.equal(a.input.pessoa_id, null)
  assert.equal(a.input.pessoa_nome, 'Lucas Pereira')
  assert.equal(a.input.valor, 500)
  assert.equal(a.input.tipo, 'sem_juros')
  assert.equal(a.input.data_emprestimo, '2026-12-15')
})

test('empréstimo para pessoa cadastrada com juros, vencimento e atraso', () => {
  const a = go('emprestei 5 mil pro joão a 5% ao mês, vence dia 10, multa de 10 reais por dia com 3 dias de tolerância')
  assert.equal(a.input.pessoa_id, 'p1')
  assert.equal(a.input.valor, 5000)
  assert.equal(a.input.tipo, 'juros_todo_mes')
  assert.equal(a.input.taxa, 5)
  assert.equal(a.input.vencimento, '2027-01-10')
  assert.equal(a.input.atraso_tipo, 'fixed_daily')
  assert.equal(a.input.atraso_valor, 10)
  assert.equal(a.input.tolerancia_dias, 3)
})

test('empréstimo por extenso, ontem, parcelado', () => {
  const a = go('Ontem eu emprestei mil e duzentos pra Ana Paula em 3 vezes sem juros')
  assert.equal(a.input.pessoa_id, 'p4')
  assert.equal(a.input.valor, 1200)
  assert.equal(a.input.parcelas, 3)
  assert.equal(a.input.tipo, 'sem_juros')
  assert.equal(a.input.data_emprestimo, '2026-12-14')
})

test('empréstimo com valor de volta vira valor fixo', () => {
  const a = go('emprestei 1000 pro Pedro, ele vai devolver 1200 no dia 20')
  assert.equal(a.input.pessoa_nome, 'Pedro')
  assert.equal(a.input.tipo, 'valor_fixo')
  assert.equal(a.input.taxa, 20)
  assert.equal(a.input.vencimento, '2026-12-20')
})

test('"fulano me deve" anotado vira empréstimo', () => {
  const a = go('anota aí que o Roberto me deve 300 reais')
  assert.equal(a.action, 'registrar_emprestimo')
  assert.equal(a.input.pessoa_nome, 'Roberto')
  assert.equal(a.input.valor, 300)
})

test('faltou o valor: pergunta e continua', () => {
  const a = go('emprestei um dinheiro pro Lucas')
  assert.equal(a.action, 'perguntar')
  assert.match(a.input.mensagem, /valor/)
  const b = think('foram 350 reais', ctx, a.input.pendente) as any
  assert.equal(b.action, 'registrar_emprestimo')
  assert.equal(b.input.valor, 350)
  assert.equal(b.input.pessoa_nome, 'Lucas')
})

test('faltou a pessoa: pergunta e continua; cancelar', () => {
  const a = go('emprestei 200')
  assert.equal(a.action, 'perguntar')
  const b = think('pra Maria', ctx, a.input.pendente) as any
  assert.equal(b.input.pessoa_id, 'p2')
  assert.equal(think('cancela', ctx, a.input.pendente).action, 'conversa')
})

test('recebimentos', () => {
  const a = go('A Maria me pagou 200 no Pix hoje')
  assert.equal(a.action, 'registrar_recebimento')
  assert.equal(a.input.pessoa_id, 'p2')
  assert.equal(a.input.registro_id, 'r2')
  assert.equal(a.input.valor, 200)
  assert.equal(a.input.observacao, 'Pix')
  const b = go('o joao quitou tudo ontem')
  assert.equal(b.input.quitou_tudo, true)
  assert.equal(b.input.data, '2026-12-14')
  const c = go('recebi 150 do Carlos referente ao conserto da moto')
  assert.equal(c.input.pessoa_id, 'p3')
  assert.equal(c.input.registro_id, 'r4')
  const d = go('o Carlos pagou')
  assert.equal(d.action, 'perguntar')
  assert.equal((think('tudo', ctx, d.input.pendente) as any).input.quitou_tudo, true)
})

test('despesas: descrição, categoria e data', () => {
  const a = go('gastei 150 de gasolina')
  assert.equal(a.action, 'registrar_despesa')
  assert.equal(a.input.descricao, 'Gasolina')
  assert.equal(a.input.categoria, 'Transporte')
  assert.equal(a.input.valor, 150)
  const b = go('paguei a conta de luz, 180 reais ontem')
  assert.equal(b.input.descricao, 'Conta de luz')
  assert.equal(b.input.categoria, 'Contas')
  assert.equal(b.input.data, '2026-12-14')
  const c = go('comprei um tênis de 300 reais')
  assert.equal(c.input.descricao, 'Tênis')
  assert.equal(c.input.categoria, 'Outros')
  assert.equal(go('R$ 89,90 no mercado, anota como despesa').input.valor, 89.9)
})

test('cadastrar pessoa com telefone', () => {
  const a = go('cadastra o Lucas Pereira, telefone 85 99999 1111')
  assert.equal(a.action, 'cadastrar_pessoa')
  assert.equal(a.input.nome, 'Lucas Pereira')
  assert.equal(a.input.telefone, '85 99999 1111')
})

test('perguntas', () => {
  assert.deepEqual([go('Quanto o João ainda me deve?').input.tipo, go('Quanto o João ainda me deve?').input.pessoa_id], ['saldo_pessoa', 'p1'])
  assert.equal(go('quem está atrasado?').input.tipo, 'atrasados')
  assert.equal(go('quem me deve?').input.tipo, 'quem_deve')
  assert.equal(go('quanto eu tenho pra receber').input.tipo, 'total_a_receber')
  assert.equal(go('quanto gastei esse mês').input.tipo, 'gastos_mes')
  assert.equal(go('quanto gastei em novembro').input.mes, '2026-11')
  assert.equal(go('quanto recebi mês passado').input.tipo, 'recebido_mes')
  assert.equal(go('quem deve mais?').input.tipo, 'maior_devedor')
  assert.equal(go('o que vence essa semana?').input.tipo, 'proximos_vencimentos')
  assert.equal(go('quanto a Maria já me pagou?').input.tipo, 'pago_pessoa')
  assert.equal(go('com o que eu mais gastei?').input.tipo, 'gastos_categoria')
  assert.equal(go('me dá um resumo').input.tipo, 'resumo_mes')
  assert.equal(go('Carlos').input.tipo, 'saldo_pessoa')
})

test('relatório e navegação', () => {
  assert.deepEqual(go('me mostra o relatório de novembro'), { action: 'abrir_relatorio', input: { mes: '2026-11' } })
  assert.deepEqual(go('abre a tela de despesas'), { action: 'navegar', input: { tela: 'expenses' } })
  assert.deepEqual(go('vai para configurações'), { action: 'navegar', input: { tela: 'settings' } })
})

test('conversa e quando não entende sempre responde', () => {
  assert.equal(go('bom dia').action, 'conversa')
  assert.equal(go('obrigado').action, 'conversa')
  assert.equal(go('o que você sabe fazer?').action, 'conversa')
  const x = go('qual a previsão do tempo')
  assert.equal(x.action, 'nao_entendi')
  assert.ok(x.input.sugestoes.length > 0)
  assert.match(go('300 reais').input.mensagem, /entrou, que saiu ou um empréstimo/)
})

test('pessoas: apelido, sem acento, erro de 1 letra', () => {
  assert.equal(matchPerson('o joao pagou', ctx.people)?.id, 'p1')
  assert.equal(matchPerson('a ana paula', ctx.people)?.id, 'p4')
  assert.equal(matchPerson('o carlo pagou', ctx.people)?.id, 'p3')
  assert.equal(matchPerson('o pedro pagou', ctx.people), null)
})

test('categorias e meses', () => {
  assert.equal(categoryOf('almoco no restaurante'), 'Alimentação')
  assert.equal(categoryOf('farmacia'), 'Saúde')
  assert.equal(findMonth('relatorio de janeiro', '2026-12-15'), '2026-01')
  assert.equal(findMonth('mes passado', '2026-01-10'), '2025-12')
})

// ---- Finanças: entradas, empresas, perguntas de ganho ----
const fctx: BrainCtx = { ...ctx, businesses: [{ id: 'b1', name: 'Loja do Centro' }, { id: 'b2', name: 'Nexus Works' }] }
const fgo = (t: string) => think(t, fctx) as any

test('entradas: salário, venda da empresa, serviço, entrou na conta', () => {
  const a = fgo('Recebi meu salário de 3.500 hoje')
  assert.equal(a.action, 'registrar_entrada')
  assert.deepEqual([a.input.descricao, a.input.valor, a.input.categoria, a.input.empresa_id], ['Salário', 3500, 'Salário', null])
  const b = fgo('a loja faturou 5 mil ontem')
  assert.deepEqual([b.action, b.input.valor, b.input.categoria, b.input.empresa_id, b.input.data], ['registrar_entrada', 5000, 'Vendas', 'b1', '2026-12-14'])
  const c = fgo('ganhei 800 de um freela de design')
  assert.equal(c.input.categoria, 'Serviços')
  assert.equal(c.input.valor, 800)
  assert.equal(fgo('entrou 1200 na conta da Nexus Works').input.empresa_id, 'b2')
})

test('recebi sem dizer de quê: pergunta se é entrada ou empréstimo', () => {
  const a = fgo('recebi 500')
  assert.equal(a.action, 'conversa')
  assert.ok(a.input.sugestoes.includes('Recebi 500 de salário'))
  assert.equal(fgo('Recebi 500 de salário').action, 'registrar_entrada')
  // quem tem empréstimo aberto continua sendo recebimento
  assert.equal(fgo('recebi 300 da Maria').action, 'registrar_recebimento')
  assert.equal(fgo('o João me pagou 200').action, 'registrar_recebimento')
})

test('despesa da empresa', () => {
  const a = fgo('paguei 300 de fornecedor da Loja do Centro')
  assert.equal(a.action, 'registrar_despesa')
  assert.equal(a.input.empresa_id, 'b1')
  assert.equal(a.input.valor, 300)
})

test('cadastrar empresa', () => {
  const a = fgo('cadastra minha empresa chamada Doce Sabor')
  assert.deepEqual([a.action, a.input.nome, a.input.tipo], ['cadastrar_empresa', 'Doce Sabor', 'empresa'])
  assert.equal(fgo('abri um MEI chamado Cildo Fretes').input.tipo, 'mei')
  const b = fgo('cadastrar empresa')
  assert.equal(b.action, 'perguntar')
  assert.equal((think('Padaria Pão Quente', fctx, b.input.pendente) as any).input.nome, 'Padaria Pão Quente')
})

test('perguntas de finanças', () => {
  assert.equal(fgo('quanto sobrou esse mês?').input.tipo, 'saldo_mes')
  assert.equal(fgo('quanto eu ganhei em novembro?').input.tipo, 'ganhos_mes')
  assert.equal(fgo('quanto eu ganhei em novembro?').input.mes, '2026-11')
  const e = fgo('quanto a loja faturou esse mês?')
  assert.deepEqual([e.input.tipo, e.input.empresa_id], ['empresa_resumo', 'b1'])
  assert.equal(fgo('quanto a Nexus Works lucrou?').input.tipo, 'empresa_resumo')
  assert.deepEqual(fgo('abre minhas entradas'), { action: 'navegar', input: { tela: 'incomes' } })
  assert.deepEqual(fgo('mostra as empresas'), { action: 'navegar', input: { tela: 'businesses' } })
})
