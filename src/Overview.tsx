// Painel inicial (Visão geral) — tema grafite e dourado.
// Computador: 4 cartões no topo, atalhos + últimos empréstimos à esquerda,
// pendências + resumo do mês + gráfico de rosca à direita.
// Celular: saudação, cartão de destaque, cartões menores, atalhos, pendências, lista e resumos.
import { useState } from 'react'
import { AlertTriangle, ArrowDown, ArrowUp, ChevronRight, CreditCard, Download, Eye, EyeOff, Layers, Package, Sigma, UserPlus, Users, BarChart3, CheckCircle2 } from 'lucide-react'
import { Empty } from './ui'

export type OverviewLoan = { id: string; name: string; title: string; due: string; value: number; extra: number | null; late: boolean; paid: boolean }
export type OverviewPending = { id: string; name: string; title: string; reason: string; amount: number; late: boolean }

type Props = {
  firstName: string
  money: (v: number) => string
  toReceive: number
  received: number
  expenses: number
  peopleCount: number
  monthIn: number
  monthOut: number
  loans: OverviewLoan[]
  pendings: OverviewPending[]
  onNewPerson: () => void
  onNewLoan: () => void
  onNewExpense: () => void
  onRegisterPayment: () => void
  onOpenLoan: (id: string) => void
  onSeeLoans: () => void
  onSeePendings: () => void
}

const initials = (name: string) => name.split(/\s+/).filter(w => w.length > 2 || /^[A-ZÀ-Ú]/.test(w)).slice(0, 2).map(w => w[0]).join('').toUpperCase() || name.slice(0, 2).toUpperCase()

function readHidden() { try { return localStorage.getItem('nexus-hide-values') === '1' } catch { return false } }

export default function Overview(p: Props) {
  const [hidden, setHidden] = useState(readHidden)
  const m = (v: number) => (hidden ? 'R$ •••••' : p.money(v))
  const toggle = () => { const n = !hidden; setHidden(n); try { localStorage.setItem('nexus-hide-values', n ? '1' : '0') } catch { /* ignora */ } }
  const balance = Math.round((p.monthIn - p.monthOut) * 100) / 100
  const late = p.pendings.filter(x => x.late).length
  const donutTotal = p.toReceive + p.received + p.expenses
  const share = (v: number) => (donutTotal > 0 ? v / donutTotal : 0)
  const pct = Math.round(share(p.toReceive) * 100)
  const C = 2 * Math.PI * 42
  const seg = [
    { v: share(p.toReceive), cls: 'gold' },
    { v: share(p.received), cls: 'green' },
    { v: share(p.expenses), cls: 'red' },
  ]
  let offset = 0

  return <div className="ov">
    <div className="ov-hello"><h3>Olá, {p.firstName}</h3><p>Aqui está o resumo da sua movimentação.</p></div>

    <section className="ov-stats">
      <div className="ov-stat gold hero">
        <Package size={26} className="ov-stat-icon" />
        <span>Saldo a receber</span>
        <strong>{m(p.toReceive)}</strong>
        <button className="ov-eye" onClick={toggle} aria-label={hidden ? 'Mostrar valores' : 'Esconder valores'}>{hidden ? <EyeOff size={18} /> : <Eye size={18} />}</button>
      </div>
      <div className="ov-stat green"><ArrowDown size={26} className="ov-stat-icon" /><span>Total recebido</span><strong>{m(p.received)}</strong></div>
      <div className="ov-stat red"><CreditCard size={26} className="ov-stat-icon" /><span>Despesas</span><strong>{m(p.expenses)}</strong></div>
      <div className="ov-stat gray"><Users size={26} className="ov-stat-icon" /><span>Pessoas cadastradas</span><strong>{p.peopleCount}</strong></div>
    </section>

    <div className="ov-grid">
      <div className="ov-left">
        <section className="ov-actions">
          <button onClick={p.onNewPerson}><UserPlus size={30} /><b>Nova pessoa</b></button>
          <button onClick={p.onNewLoan}><Layers size={30} /><b>Novo empréstimo</b></button>
          <button onClick={p.onNewExpense}><CreditCard size={30} /><b>Nova despesa</b></button>
          <button onClick={p.onRegisterPayment}><Download size={30} /><b>Registrar pagamento</b></button>
        </section>

        <section className="ov-card ov-loans">
          <div className="ov-card-head"><Layers size={22} /><h3>Últimos empréstimos</h3><button className="ov-link" onClick={p.onSeeLoans}>Ver todos <ChevronRight size={16} /></button></div>
          {p.loans.length === 0 ? <Empty text="Nenhum empréstimo registrado ainda." /> : <>
            <table className="ov-table">
              <thead><tr><th>Pessoa</th><th>Descrição</th><th>Vencimento</th><th>Valor</th><th>Juros/atr</th><th>Status</th></tr></thead>
              <tbody>{p.loans.map(l => <tr key={l.id} onClick={() => p.onOpenLoan(l.id)}>
                <td><span className="ov-person"><span className="ov-avatar">{initials(l.name)}</span><b>{l.name}</b></span></td>
                <td>{l.title}</td>
                <td>{l.due}</td>
                <td>{m(l.value)}</td>
                <td className={l.late ? 'neg' : ''}>{l.extra && l.extra > 0 ? m(l.extra) : '—'}</td>
                <td><span className={'ov-pill ' + (l.paid ? 'paid' : l.late ? 'late' : 'ok')}>{l.paid ? 'Quitado' : l.late ? 'Atrasado' : 'Em dia'}</span></td>
              </tr>)}</tbody>
            </table>
            <div className="ov-loan-list">{p.loans.map(l => <button key={l.id} onClick={() => p.onOpenLoan(l.id)}>
              <span className="ov-avatar">{initials(l.name)}</span>
              <span className="ov-ll-main"><b>{l.name}</b><small>{l.title} · {l.due}</small></span>
              <span className="ov-ll-side"><b className={l.late ? 'neg' : ''}>{m(l.value)}</b><span className={'ov-pill ' + (l.paid ? 'paid' : l.late ? 'late' : 'ok')}>{l.paid ? 'Quitado' : l.late ? 'Atrasado' : 'Em dia'}</span></span>
            </button>)}</div>
          </>}
        </section>
      </div>

      <aside className="ov-right">
        <section className="ov-card ov-pend">
          <div className="ov-card-head"><AlertTriangle size={22} className="warn" /><h3>Pendências</h3>{late > 0 ? <span className="ov-badge">{late} em atraso</span> : p.pendings.length > 0 ? <span className="ov-badge soon">{p.pendings.length} em breve</span> : null}</div>
          {p.pendings.length === 0
            ? <div className="ov-allgood"><CheckCircle2 size={18} /> Tudo em dia. Nada atrasado ou vencendo nos próximos 7 dias.</div>
            : p.pendings.slice(0, 4).map(x => <button className="ov-pend-row" key={x.id} onClick={() => p.onOpenLoan(x.id)}>
              <span><b>{x.name}</b><small>{x.title} • {x.reason}</small></span>
              <strong className={x.late ? 'neg' : 'soon'}>{m(x.amount)}</strong><ChevronRight size={18} />
            </button>)}
          {p.pendings.length > 4 && <button className="ov-link block" onClick={p.onSeePendings}>Ver todas as pendências <ChevronRight size={16} /></button>}
        </section>

        <section className="ov-card ov-month">
          <div className="ov-card-head"><BarChart3 size={22} /><h3>Resumo do mês</h3></div>
          <div className="ov-month-row"><ArrowDown size={18} className="pos" /><span>Recebimentos</span><b>{m(p.monthIn)}</b></div>
          <div className="ov-month-row"><ArrowUp size={18} className="neg" /><span>Despesas</span><b>{m(p.monthOut)}</b></div>
          <div className="ov-month-row total"><Sigma size={18} /><span>Saldo</span><b className={balance < 0 ? 'neg' : 'pos'}>{balance < 0 ? '- ' : ''}{m(Math.abs(balance))}</b></div>
        </section>

        <section className="ov-card ov-donut">
          <svg viewBox="0 0 100 100" className="donut" role="img" aria-label={`${pct}% a receber`}>
            <circle cx="50" cy="50" r="42" className="donut-bg" />
            {donutTotal > 0 && seg.map((s, i) => { const len = s.v * C; const el = <circle key={i} cx="50" cy="50" r="42" className={'donut-seg ' + s.cls} strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-offset} />; offset += len; return el })}
            <text x="50" y="50" className="donut-pct">{pct}%</text>
            <text x="50" y="63" className="donut-lbl">A receber</text>
          </svg>
          <ul>
            <li><i className="gold" />A receber<b>{m(p.toReceive)}</b></li>
            <li><i className="green" />Recebido<b>{m(p.received)}</b></li>
            <li><i className="red" />Despesas<b>{m(p.expenses)}</b></li>
          </ul>
        </section>
      </aside>
    </div>
  </div>
}
