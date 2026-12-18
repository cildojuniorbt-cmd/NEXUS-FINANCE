// Aba "Finanças": dinheiro do dia a dia, separado dos empréstimos.
// Resumo (entrou, saiu, sobrou), Entradas, Saídas e Empresas.
import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { ArrowDownLeft, ArrowUpRight, Briefcase, Pencil, Plus, Scale, Search, Trash2 } from 'lucide-react'
import { BUSINESS_KINDS, INCOME_CATEGORIES, byCategory, change, inMonth, perBusiness, prevMonth, series, totals } from './lib/finance'
import type { Business, ExpenseLike, Income } from './lib/finance'
import { deleteBusiness, deleteIncome, saveBusiness, saveIncome } from './lib/financeApi'
import { Empty, Modal } from './ui'

export type FinanceView = 'resumo' | 'entradas' | 'saidas' | 'empresas'

type Props = {
  supabase: SupabaseClient
  userId: string
  ready: boolean
  incomes: Income[]
  expenses: ExpenseLike[]
  businesses: Business[]
  today: string
  period: string
  periodOptions: string[]
  onPeriod: (p: string) => void
  view: FinanceView
  onView: (v: FinanceView) => void
  money: (v: number) => string
  dateBR: (v?: string | null) => string
  monthLabel: (ym: string) => string
  reload: () => Promise<void>
  notify: (msg: string) => void
  onNewExpense: () => void
  onEditExpense: (e: ExpenseLike) => void
  onDeleteExpense: (e: ExpenseLike) => void
}

const compact = (v: number) => v >= 1000 ? `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : `R$ ${Math.round(v)}`

const VIEWS: [FinanceView, string][] = [['resumo', 'Resumo'], ['entradas', 'Entradas'], ['saidas', 'Saídas'], ['empresas', 'Empresas']]

export default function Finance(p: Props) {
  const { incomes, expenses, businesses, period, money, dateBR } = p
  const [query, setQuery] = useState('')
  const [incomeForm, setIncomeForm] = useState<null | { id: string | null; description: string; amount: string; category: string; date: string; business: string; notes: string }>(null)
  const [bizForm, setBizForm] = useState<null | { id: string | null; name: string; kind: string; document: string; notes: string }>(null)
  const [saving, setSaving] = useState(false)

  const ym = period
  const monthName = ym === 'all' ? 'Todo o período' : p.monthLabel(ym)
  const now = totals(incomes, expenses, ym)
  const before = ym === 'all' ? null : totals(incomes, expenses, prevMonth(ym))
  const last6 = useMemo(() => series(incomes, expenses, ym === 'all' ? p.today.slice(0, 7) : ym, 6), [incomes, expenses, ym, p.today])
  const maxBar = Math.max(1, ...last6.flatMap(m => [m.income, m.expense]))
  const incByCat = byCategory(incomes.filter(i => inMonth(i.income_date, ym)))
  const expByCat = byCategory(expenses.filter(e => inMonth(e.expense_date, ym)), 'Geral')
  const biz = perBusiness(businesses, incomes, expenses, ym)
  const bizName = (id?: string | null) => (id && businesses.find(b => b.id === id)?.name) || 'Pessoal'
  const q = query.trim().toLowerCase()
  const listIncomes = incomes.filter(i => inMonth(i.income_date, ym) && (`${i.description} ${i.category || ''} ${bizName(i.business_id)}`).toLowerCase().includes(q))
  const listExpenses = expenses.filter(e => inMonth(e.expense_date, ym) && (`${e.description} ${e.category || ''} ${bizName(e.business_id)}`).toLowerCase().includes(q))

  function openIncome(i?: Income) {
    setIncomeForm({ id: i?.id || null, description: i?.description || '', amount: i ? String(i.amount) : '', category: i?.category || 'Salário', date: i?.income_date || p.today, business: i?.business_id || '', notes: i?.notes || '' })
  }
  function openBiz(b?: Business) {
    setBizForm({ id: b?.id || null, name: b?.name || '', kind: b?.kind || 'empresa', document: b?.document || '', notes: b?.notes || '' })
  }
  async function submitIncome(e: FormEvent) {
    e.preventDefault()
    if (!incomeForm) return
    setSaving(true)
    const { error } = await saveIncome(p.supabase, p.userId, { description: incomeForm.description, amount: Number(incomeForm.amount), category: incomeForm.category, income_date: incomeForm.date || p.today, business_id: incomeForm.business || null, notes: incomeForm.notes || null }, incomeForm.id)
    setSaving(false)
    if (error) { p.notify(error.message); return }
    p.notify(incomeForm.id ? 'Entrada atualizada.' : 'Entrada registrada.')
    setIncomeForm(null)
    await p.reload()
  }
  async function removeIncome(i: Income) {
    if (!window.confirm(`Excluir a entrada "${i.description}" de ${money(Number(i.amount))}?`)) return
    const { error } = await deleteIncome(p.supabase, p.userId, i.id)
    if (error) { p.notify(error.message); return }
    p.notify('Entrada excluída.')
    await p.reload()
  }
  async function submitBiz(e: FormEvent) {
    e.preventDefault()
    if (!bizForm) return
    setSaving(true)
    const { error } = await saveBusiness(p.supabase, p.userId, { name: bizForm.name, kind: bizForm.kind, document: bizForm.document || null, notes: bizForm.notes || null }, bizForm.id)
    setSaving(false)
    if (error) { p.notify(error.message); return }
    p.notify(bizForm.id ? 'Empresa atualizada.' : 'Empresa cadastrada.')
    setBizForm(null)
    await p.reload()
  }
  async function removeBiz(b: Business) {
    if (!window.confirm(`Excluir a empresa "${b.name}"? As entradas e saídas dela continuam registradas, mas passam a aparecer como Pessoal.`)) return
    const { error } = await deleteBusiness(p.supabase, p.userId, b.id)
    if (error) { p.notify(error.message); return }
    p.notify('Empresa excluída.')
    await p.reload()
  }

  const variation = (n: number, b: number | undefined, goodWhenUp: boolean) => {
    if (b === undefined) return null
    const c = change(n, b)
    if (c === null) return null
    const good = goodWhenUp ? c >= 0 : c <= 0
    return <em className={good ? 'up' : 'down'}>{c > 0 ? '+' : ''}{c.toLocaleString('pt-BR')}% vs mês anterior</em>
  }

  if (!p.ready) return <section className="panel page-panel"><div className="panel-head"><div><h3>Finanças</h3><p>Entradas, saídas e empresas</p></div></div><div className="alert">Para usar Finanças, execute no Supabase a migração <b>supabase/migrations/20261215140000_finance_module.sql</b>. Suas despesas continuam funcionando normalmente.</div></section>

  return <section className="page-panel finance">
    <div className="panel finance-head">
      <div><h3>Finanças</h3><p>Seu dinheiro do dia a dia, separado dos empréstimos</p></div>
      <div className="finance-actions">
        <select className="period" value={period} onChange={e => p.onPeriod(e.target.value)} aria-label="Período">
          <option value="all">Todo o período</option>
          {p.periodOptions.map(m => <option key={m} value={m}>{p.monthLabel(m)}</option>)}
        </select>
        <button className="primary income-btn" onClick={() => openIncome()}><ArrowDownLeft size={16} /> Entrada</button>
        <button className="primary expense-btn" onClick={p.onNewExpense}><ArrowUpRight size={16} /> Saída</button>
      </div>
    </div>

    <div className="fin-tabs" role="tablist">
      {VIEWS.map(([v, label]) => <button key={v} role="tab" aria-selected={p.view === v} className={p.view === v ? 'active' : ''} onClick={() => { p.onView(v); setQuery('') }}>{label}</button>)}
    </div>

    {p.view === 'resumo' && <>
      <div className="fin-stats">
        <div className="fin-stat in"><span><ArrowDownLeft size={16} /> Entrou</span><strong>{money(now.income)}</strong>{variation(now.income, before?.income, true)}<small>{now.incomeCount} entrada{now.incomeCount === 1 ? '' : 's'} · {monthName}</small></div>
        <div className="fin-stat out"><span><ArrowUpRight size={16} /> Saiu</span><strong>{money(now.expense)}</strong>{variation(now.expense, before?.expense, false)}<small>{now.expenseCount} saída{now.expenseCount === 1 ? '' : 's'} · {monthName}</small></div>
        <div className={'fin-stat bal ' + (now.balance < 0 ? 'neg' : 'pos')}><span><Scale size={16} /> {now.balance < 0 ? 'Faltou' : 'Sobrou'}</span><strong>{money(Math.abs(now.balance))}</strong><small>{now.balance < 0 ? 'Você gastou mais do que ganhou' : now.income > 0 ? `${Math.round((now.balance / now.income) * 100)}% do que entrou` : 'Entradas menos saídas'}</small></div>
      </div>

      <div className="panel">
        <h3 className="side-title">Últimos 6 meses</h3>
        <div className="month-chart">
          {last6.map(m => <div className="month-col" key={m.ym} title={`${p.monthLabel(m.ym)}: entrou ${money(m.income)}, saiu ${money(m.expense)}`}>
            <div className="month-bars"><span className="in" style={{ height: `${(m.income / maxBar) * 100}%` }} /><span className="out" style={{ height: `${(m.expense / maxBar) * 100}%` }} /></div>
            <b className={m.balance < 0 ? 'neg' : ''}>{m.balance < 0 ? '−' : ''}{compact(Math.abs(m.balance))}</b>
            <small>{p.monthLabel(m.ym).slice(0, 3)}</small>
          </div>)}
        </div>
        <div className="chart-legend"><span className="in">Entradas</span><span className="out">Saídas</span><span>Valor = quanto sobrou</span></div>
      </div>

      <div className="fin-two">
        <div className="panel"><h3 className="side-title">De onde veio o dinheiro</h3>{incByCat.length ? <CatBars items={incByCat} money={money} tone="in" /> : <Empty text="Nenhuma entrada no período." />}</div>
        <div className="panel"><h3 className="side-title">Para onde foi o dinheiro</h3>{expByCat.length ? <CatBars items={expByCat} money={money} tone="out" /> : <Empty text="Nenhuma saída no período." />}</div>
      </div>

      <div className="panel">
        <div className="panel-head"><div><h3 className="side-title">Por empresa</h3><p>Faturamento, custos e lucro de cada uma</p></div><button className="text-button" onClick={() => p.onView('empresas')}>Gerenciar empresas</button></div>
        {businesses.length === 0
          ? <div className="biz-cta"><Briefcase size={20} /><div><b>Tem empresa, MEI ou trabalha por conta?</b><small>Cadastre e marque as entradas e saídas dela para saber quanto fatura e quanto lucra.</small></div><button className="primary" onClick={() => openBiz()}><Plus size={15} /> Cadastrar</button></div>
          : <div className="fin-list">{[...biz.rows, biz.personal].map(r => <div className="fin-row" key={r.id || 'personal'}>
            <div className="fin-row-main"><b>{r.name}</b><small>Faturou {money(r.income)} · Custos {money(r.expense)}</small></div>
            <div className={'fin-amount ' + (r.balance < 0 ? 'out' : 'in')}>{r.balance < 0 ? '−' : ''}{money(Math.abs(r.balance))}<small>{r.balance < 0 ? 'prejuízo' : 'lucro'}</small></div>
          </div>)}</div>}
      </div>
    </>}

    {(p.view === 'entradas' || p.view === 'saidas') && <div className="panel">
      <div className="panel-head">
        <div><h3>{p.view === 'entradas' ? 'Entradas' : 'Saídas'}</h3><p>{monthName} · {p.view === 'entradas' ? `${money(now.income)} recebidos` : `${money(now.expense)} gastos`}</p></div>
        <button className="primary" onClick={() => p.view === 'entradas' ? openIncome() : p.onNewExpense()}><Plus size={16} /> {p.view === 'entradas' ? 'Nova entrada' : 'Nova saída'}</button>
      </div>
      <div className="search"><Search size={17} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Buscar por descrição, categoria ou empresa..." /></div>
      <div className="fin-list">
        {p.view === 'entradas' && listIncomes.map(i => <div className="fin-row" key={i.id}>
          <div className="fin-row-main"><b>{i.description}</b><small>{i.category || 'Outros'} · {bizName(i.business_id)} · {dateBR(i.income_date)}</small></div>
          <div className="fin-amount in">+{money(Number(i.amount))}</div>
          <div className="row-actions"><button className="icon-mini" aria-label={'Editar ' + i.description} onClick={() => openIncome(i)}><Pencil size={14} /></button><button className="icon-mini danger" aria-label={'Excluir ' + i.description} onClick={() => removeIncome(i)}><Trash2 size={14} /></button></div>
        </div>)}
        {p.view === 'saidas' && listExpenses.map(e => <div className="fin-row" key={e.id}>
          <div className="fin-row-main"><b>{e.description}</b><small>{e.category || 'Geral'} · {bizName(e.business_id)} · {dateBR(e.expense_date)}</small></div>
          <div className="fin-amount out">−{money(Number(e.amount))}</div>
          <div className="row-actions"><button className="icon-mini" aria-label={'Editar ' + e.description} onClick={() => p.onEditExpense(e)}><Pencil size={14} /></button><button className="icon-mini danger" aria-label={'Excluir ' + e.description} onClick={() => p.onDeleteExpense(e)}><Trash2 size={14} /></button></div>
        </div>)}
        {(p.view === 'entradas' ? listIncomes : listExpenses).length === 0 && <Empty text={p.view === 'entradas' ? 'Nenhuma entrada no período. Registre salário, vendas, serviços...' : 'Nenhuma saída no período.'} />}
      </div>
    </div>}

    {p.view === 'empresas' && <div className="panel">
      <div className="panel-head"><div><h3>Empresas</h3><p>Suas empresas, MEI ou trabalhos por conta · {monthName}</p></div><button className="primary" onClick={() => openBiz()}><Plus size={16} /> Nova empresa</button></div>
      {businesses.length === 0 ? <Empty text="Nenhuma empresa cadastrada ainda." /> : <div className="biz-grid">{biz.rows.map(r => {
        const b = businesses.find(x => x.id === r.id)!
        return <div className="biz-card" key={b.id}>
          <div className="biz-top"><div><b>{b.name}</b><span className="tag">{BUSINESS_KINDS[b.kind || 'empresa'] || 'Empresa'}</span></div><div className="row-actions"><button className="icon-mini" aria-label={'Editar ' + b.name} onClick={() => openBiz(b)}><Pencil size={14} /></button><button className="icon-mini danger" aria-label={'Excluir ' + b.name} onClick={() => removeBiz(b)}><Trash2 size={14} /></button></div></div>
          <div className="biz-nums"><div><span>Faturou</span><b className="positive">{money(r.income)}</b></div><div><span>Custos</span><b className="negative">{money(r.expense)}</b></div><div><span>{r.balance < 0 ? 'Prejuízo' : 'Lucro'}</span><b className={r.balance < 0 ? 'negative' : ''}>{money(Math.abs(r.balance))}</b></div></div>
          {b.document && <small className="muted">Documento: {b.document}</small>}
        </div>
      })}</div>}
    </div>}

    {incomeForm && <Modal title={incomeForm.id ? 'Editar entrada' : 'Registrar entrada'} onClose={() => setIncomeForm(null)}>
      <form onSubmit={submitIncome} className="form-stack">
        <label>Descrição<input value={incomeForm.description} onChange={e => setIncomeForm({ ...incomeForm, description: e.target.value })} required placeholder="Ex.: Salário de dezembro, venda para cliente..." /></label>
        <label>Valor (R$)<input type="number" min="0.01" step="0.01" value={incomeForm.amount} onChange={e => setIncomeForm({ ...incomeForm, amount: e.target.value })} required placeholder="0,00" /></label>
        <label>Data<input type="date" value={incomeForm.date} onChange={e => setIncomeForm({ ...incomeForm, date: e.target.value })} required /></label>
        <label>Tipo de entrada<select value={incomeForm.category} onChange={e => setIncomeForm({ ...incomeForm, category: e.target.value })}>{INCOME_CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></label>
        <label>De onde veio<select value={incomeForm.business} onChange={e => setIncomeForm({ ...incomeForm, business: e.target.value })}><option value="">Pessoal</option>{businesses.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        <label>Observação (opcional)<input value={incomeForm.notes} onChange={e => setIncomeForm({ ...incomeForm, notes: e.target.value })} placeholder="Ex.: Pix do cliente João" /></label>
        <button className="primary wide" disabled={saving}>{incomeForm.id ? 'Salvar alterações' : 'Salvar entrada'}</button>
      </form>
    </Modal>}

    {bizForm && <Modal title={bizForm.id ? 'Editar empresa' : 'Cadastrar empresa'} onClose={() => setBizForm(null)}>
      <form onSubmit={submitBiz} className="form-stack">
        <label>Nome<input value={bizForm.name} onChange={e => setBizForm({ ...bizForm, name: e.target.value })} required placeholder="Ex.: Loja do Centro, Nexus Works..." /></label>
        <label>Tipo<select value={bizForm.kind} onChange={e => setBizForm({ ...bizForm, kind: e.target.value })}>{Object.entries(BUSINESS_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>CNPJ / documento (opcional)<input value={bizForm.document} onChange={e => setBizForm({ ...bizForm, document: e.target.value })} placeholder="00.000.000/0000-00" /></label>
        <label>Observação (opcional)<input value={bizForm.notes} onChange={e => setBizForm({ ...bizForm, notes: e.target.value })} /></label>
        <button className="primary wide" disabled={saving}>{bizForm.id ? 'Salvar alterações' : 'Cadastrar empresa'}</button>
      </form>
    </Modal>}
  </section>
}

function CatBars({ items, money, tone }: { items: { c: string; v: number }[]; money: (v: number) => string; tone: 'in' | 'out' }) {
  const max = Math.max(1, ...items.map(x => x.v))
  const total = items.reduce((a, x) => a + x.v, 0)
  return <div className="bars">{items.slice(0, 6).map(x => <div className="bar-row" key={x.c}>
    <div className="bar-top"><span>{x.c} <small>{Math.round((x.v / total) * 100)}%</small></span><b>{money(x.v)}</b></div>
    <div className={'bar ' + tone}><span style={{ width: `${(x.v / max) * 100}%` }} /></div>
  </div>)}</div>
}
