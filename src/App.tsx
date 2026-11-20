import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { supabase, isSupabaseConfigured } from './lib/supabase'
import { Activity, ArrowDownLeft, ArrowUpRight, Bell, CalendarDays, Check, ChevronRight, CircleDollarSign, CreditCard, FileText, LayoutDashboard, LogOut, Menu, Plus, Search, Settings, TrendingUp, Users, Wallet, X } from 'lucide-react'

type Person = { id:string; full_name:string; phone?:string|null }
type Receivable = { id:string; person_id:string; title:string; principal:number; monthly_interest_rate:number; due_date?:string|null; status:string; start_date?:string|null }
type Payment = { id:string; receivable_id:string; amount:number; payment_date:string; notes?:string|null }
type Expense = { id:string; description:string; amount:number; category?:string|null; expense_date:string }
type Tab = 'overview'|'people'|'receivables'|'expenses'|'settings'
const money = (v:number) => new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(v || 0)
const dateBR = (v?:string|null) => v ? new Date(v+'T12:00:00').toLocaleDateString('pt-BR') : 'Sem data'

export default function App(){
  const [session,setSession]=useState<any>(null)
  const [loading,setLoading]=useState(true)
  const [email,setEmail]=useState('')
  const [password,setPassword]=useState('')
  const [authMode,setAuthMode]=useState<'login'|'signup'>('login')
  const [authError,setAuthError]=useState('')
  const [tab,setTab]=useState<Tab>('overview')
  const [people,setPeople]=useState<Person[]>([])
  const [receivables,setReceivables]=useState<Receivable[]>([])
  const [payments,setPayments]=useState<Payment[]>([])
  const [expenses,setExpenses]=useState<Expense[]>([])
  const [query,setQuery]=useState('')
  const [showPerson,setShowPerson]=useState(false)
  const [showLoan,setShowLoan]=useState(false)
  const [showExpense,setShowExpense]=useState(false)
  const [showPayment,setShowPayment]=useState<Receivable|null>(null)
  const [notice,setNotice]=useState('')
  const [personName,setPersonName]=useState('')
  const [personPhone,setPersonPhone]=useState('')
  const [loanPerson,setLoanPerson]=useState('')
  const [loanTitle,setLoanTitle]=useState('')
  const [loanAmount,setLoanAmount]=useState('')
  const [loanRate,setLoanRate]=useState('0')
  const [loanDue,setLoanDue]=useState('')
  const [expenseName,setExpenseName]=useState('')
  const [expenseAmount,setExpenseAmount]=useState('')
  const [expenseCategory,setExpenseCategory]=useState('Geral')
  const [paymentAmount,setPaymentAmount]=useState('')

  useEffect(()=>{
    if(!supabase){setLoading(false);return}
    supabase.auth.getSession().then(({data})=>{setSession(data.session);setLoading(false)})
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,s)=>{setSession(s);setLoading(false)})
    return ()=>subscription.unsubscribe()
  },[])
  useEffect(()=>{if(session?.user) loadData()},[session?.user?.id])
  async function loadData(){
    if(!supabase||!session?.user)return
    const uid=session.user.id
    const [p,r,pa,e]=await Promise.all([
      supabase.from('people').select('id,full_name,phone').eq('user_id',uid).order('full_name'),
      supabase.from('receivables').select('id,person_id,title,principal,monthly_interest_rate,due_date,status,start_date').eq('user_id',uid).order('created_at',{ascending:false}),
      supabase.from('payments').select('id,receivable_id,amount,payment_date,notes').eq('user_id',uid).order('payment_date',{ascending:false}),
      supabase.from('expenses').select('id,description,amount,category,expense_date').eq('user_id',uid).order('expense_date',{ascending:false})
    ])
    if(p.error||r.error||pa.error||e.error){setNotice('Não foi possível carregar todos os dados. Confira a conexão e as permissões.')}
    setPeople(p.data||[]);setReceivables(r.data||[]);setPayments(pa.data||[]);setExpenses(e.data||[])
  }
  const paidByLoan=useMemo(()=>payments.reduce<Record<string,number>>((a,p)=>({...a,[p.receivable_id]:(a[p.receivable_id]||0)+Number(p.amount)}),{}),[payments])
  const outstanding=(r:Receivable)=>Math.max(0,Number(r.principal)-(paidByLoan[r.id]||0))
  const totalPrincipal=receivables.filter(r=>r.status!=='cancelled').reduce((a,r)=>a+Number(r.principal),0)
  const totalReceived=payments.reduce((a,p)=>a+Number(p.amount),0)
  const totalOpen=receivables.filter(r=>r.status!=='cancelled').reduce((a,r)=>a+outstanding(r),0)
  const totalExpenses=expenses.reduce((a,e)=>a+Number(e.amount),0)
  const filteredPeople=people.filter(p=>p.full_name.toLowerCase().includes(query.toLowerCase()))
  const filteredLoans=receivables.filter(r=>(r.title+' '+(people.find(p=>p.id===r.person_id)?.full_name||'')).toLowerCase().includes(query.toLowerCase()))
  async function authSubmit(e:FormEvent){
    e.preventDefault();if(!supabase)return
    setAuthError('')
    const result=authMode==='login'?await supabase.auth.signInWithPassword({email,password}):await supabase.auth.signUp({email,password})
    if(result.error)setAuthError(result.error.message)
    else if(authMode==='signup')setAuthError('Conta criada. Se a confirmação por e-mail estiver ativa, confirme seu endereço antes de entrar.')
  }
  async function addPerson(e:FormEvent){
    e.preventDefault();if(!supabase||!session?.user)return
    const {error}=await supabase.from('people').insert({user_id:session.user.id,full_name:personName.trim(),phone:personPhone||null})
    if(error){setNotice(error.message);return}setPersonName('');setPersonPhone('');setShowPerson(false);setNotice('Pessoa cadastrada com sucesso.');loadData()
  }
  async function addLoan(e:FormEvent){
    e.preventDefault();if(!supabase||!session?.user)return
    const {error}=await supabase.from('receivables').insert({user_id:session.user.id,person_id:loanPerson,title:loanTitle.trim(),principal:Number(loanAmount),monthly_interest_rate:Number(loanRate||0),start_date:new Date().toISOString().slice(0,10),due_date:loanDue||null,status:'open'})
    if(error){setNotice(error.message);return}setShowLoan(false);setLoanTitle('');setLoanAmount('');setLoanRate('0');setLoanDue('');setNotice('Valor emprestado registrado.');loadData()
  }
  async function addExpense(e:FormEvent){
    e.preventDefault();if(!supabase||!session?.user)return
    const {error}=await supabase.from('expenses').insert({user_id:session.user.id,description:expenseName.trim(),amount:Number(expenseAmount),category:expenseCategory,expense_date:new Date().toISOString().slice(0,10)})
    if(error){setNotice(error.message);return}setShowExpense(false);setExpenseName('');setExpenseAmount('');setNotice('Despesa registrada.');loadData()
  }
  async function addPayment(e:FormEvent){
    e.preventDefault();if(!supabase||!session?.user||!showPayment)return
    const amount=Number(paymentAmount);const remaining=outstanding(showPayment)
    if(amount<=0||amount>remaining){setNotice('Informe um valor maior que zero e até o saldo pendente.');return}
    const {error}=await supabase.from('payments').insert({user_id:session.user.id,receivable_id:showPayment.id,amount,payment_date:new Date().toISOString().slice(0,10)})
    if(error){setNotice(error.message);return}
    const next=remaining-amount
    await supabase.from('receivables').update({status:next<=0?'paid':'partial'}).eq('id',showPayment.id).eq('user_id',session.user.id)
    setShowPayment(null);setPaymentAmount('');setNotice('Pagamento registrado.');loadData()
  }
  const nav=[{id:'overview' as Tab,label:'Visão geral',icon:LayoutDashboard},{id:'people' as Tab,label:'Pessoas',icon:Users},{id:'receivables' as Tab,label:'Valores emprestados',icon:Wallet},{id:'expenses' as Tab,label:'Despesas',icon:CreditCard},{id:'settings' as Tab,label:'Configurações',icon:Settings}]
  const title=nav.find(n=>n.id===tab)?.label||'Visão geral'
  if(loading)return <div className="loading">NEXUS <span>FINANCE</span><small>Preparando seu painel...</small></div>
  if(!session)return <main className="auth-shell"><div className="auth-card"><div className="brand-mark">N</div><div className="eyebrow">NEXUS WORKS DIGITAL</div><h1>NEXUS <span>FINANCE</span></h1><p className="muted">Seu dinheiro organizado. Seus registros sob controle.</p>{!isSupabaseConfigured?<div className="alert">Conecte o Supabase configurando as variáveis VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY.</div>:null}<form onSubmit={authSubmit} className="form-stack"><label>E-mail<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="voce@email.com"/></label><label>Senha<input type="password" value={password} onChange={e=>setPassword(e.target.value)} minLength={6} required placeholder="Mínimo de 6 caracteres"/></label>{authError&&<div className="alert">{authError}</div>}<button className="primary wide" disabled={!isSupabaseConfigured}>{authMode==='login'?'Entrar na minha conta':'Criar conta'}</button></form><button className="text-button" onClick={()=>{setAuthMode(authMode==='login'?'signup':'login');setAuthError('')}}>{authMode==='login'?'Ainda não tem conta? Criar cadastro':'Já tem conta? Fazer login'}</button><div className="secure-note">Acesso privado e dados protegidos por usuário.</div></div></main>
  return <div className="app-shell"><aside className="sidebar"><div className="brand"><div className="brand-mark small">N</div><div><b>NEXUS</b><span>FINANCE</span></div></div><div className="side-label">MENU PRINCIPAL</div><nav>{nav.map(n=><button key={n.id} className={tab===n.id?'nav-item active':'nav-item'} onClick={()=>setTab(n.id)}><n.icon size={18}/>{n.label}{tab===n.id&&<ChevronRight size={15}/>}</button>)}</nav><div className="side-bottom"><div className="profile-chip"><div className="avatar">{session.user.email?.[0]?.toUpperCase()}</div><div className="profile-text"><b>Minha conta</b><small>{session.user.email}</small></div></div><button className="nav-item logout" onClick={()=>supabase?.auth.signOut()}><LogOut size={18}/> Sair</button></div></aside>
  <main className="main"><header className="topbar"><div><div className="eyebrow">PAINEL FINANCEIRO</div><h2>{title}</h2></div><div className="top-actions"><div className="date-pill"><CalendarDays size={15}/>{new Date().toLocaleDateString('pt-BR',{day:'2-digit',month:'short',year:'numeric'})}</div><button className="icon-button" onClick={()=>setNotice('Você está em dia com seus registros.')} aria-label="Notificações"><Bell size={18}/></button></div></header>
  {notice&&<div className="toast" onClick={()=>setNotice('')}>{notice}<X size={15}/></div>}
  {tab==='overview'&&<><section className="welcome-row"><div><h3>Bem-vindo de volta 👋</h3><p>Acompanhe seus valores, recebimentos e despesas em um só lugar.</p></div><button className="primary" onClick={()=>setShowLoan(true)}><Plus size={17}/> Novo registro</button></section><section className="stats-grid"><Stat icon={Wallet} label="Saldo a receber" value={money(totalOpen)} tone="blue" detail="Principal em aberto"/><Stat icon={ArrowDownLeft} label="Total recebido" value={money(totalReceived)} tone="green" detail="Pagamentos registrados"/><Stat icon={ArrowUpRight} label="Despesas registradas" value={money(totalExpenses)} tone="orange" detail="Saídas cadastradas"/><Stat icon={Users} label="Pessoas cadastradas" value={String(people.length)} tone="purple" detail="Contatos no controle"/></section><section className="content-grid"><div className="panel"><div className="panel-head"><div><h3>Últimos valores emprestados</h3><p>Acompanhe o que ainda está pendente</p></div><button className="link-button" onClick={()=>setTab('receivables')}>Ver todos <ChevronRight size={15}/></button></div><LoanTable rows={receivables.slice(0,5)} people={people} paidByLoan={paidByLoan} onPay={setShowPayment}/></div><div className="panel quick-panel"><h3>Acesso rápido</h3><p>O que deseja registrar agora?</p><button onClick={()=>setShowPerson(true)}><span className="quick-icon blue"><Users size={18}/></span><span><b>Nova pessoa</b><small>Adicionar contato</small></span><ChevronRight size={16}/></button><button onClick={()=>setShowLoan(true)}><span className="quick-icon green"><CircleDollarSign size={18}/></span><span><b>Valor emprestado</b><small>Registrar novo valor</small></span><ChevronRight size={16}/></button><button onClick={()=>setShowExpense(true)}><span className="quick-icon orange"><CreditCard size={18}/></span><span><b>Nova despesa</b><small>Registrar uma saída</small></span><ChevronRight size={16}/></button></div></section></>}
  {tab==='people'&&<section className="panel page-panel"><div className="panel-head"><div><h3>Pessoas</h3><p>Contatos relacionados aos seus registros</p></div><button className="primary" onClick={()=>setShowPerson(true)}><Plus size={17}/> Nova pessoa</button></div><div className="search"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar pessoa..."/></div><div className="people-grid">{filteredPeople.map(p=><div className="person-card" key={p.id}><div className="avatar large">{p.full_name[0]?.toUpperCase()}</div><div><b>{p.full_name}</b><small>{p.phone||'Sem telefone'}</small><small>{receivables.filter(r=>r.person_id===p.id).length} registro(s)</small></div></div>)}{filteredPeople.length===0&&<Empty text="Nenhuma pessoa cadastrada ainda."/>}</div></section>}
  {tab==='receivables'&&<section className="panel page-panel"><div className="panel-head"><div><h3>Valores emprestados</h3><p>Principal, juros configurados e saldo pendente</p></div><button className="primary" onClick={()=>setShowLoan(true)}><Plus size={17}/> Novo registro</button></div><div className="search"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar por pessoa ou descrição..."/></div><LoanTable rows={filteredLoans} people={people} paidByLoan={paidByLoan} onPay={setShowPayment}/></section>}
  {tab==='expenses'&&<section className="panel page-panel"><div className="panel-head"><div><h3>Despesas</h3><p>Controle suas saídas de dinheiro</p></div><button className="primary" onClick={()=>setShowExpense(true)}><Plus size={17}/> Nova despesa</button></div><div className="expense-total"><span>Total registrado</span><b>{money(totalExpenses)}</b></div><div className="table-wrap"><table><thead><tr><th>Descrição</th><th>Categoria</th><th>Data</th><th>Valor</th></tr></thead><tbody>{expenses.map(e=><tr key={e.id}><td>{e.description}</td><td>{e.category||'Geral'}</td><td>{dateBR(e.expense_date)}</td><td className="amount negative">{money(Number(e.amount))}</td></tr>)}</tbody></table>{expenses.length===0&&<Empty text="Nenhuma despesa registrada."/></div></section>}
  {tab==='settings'&&<section className="panel page-panel"><div className="panel-head"><div><h3>Configurações</h3><p>Preferências e segurança da conta</p></div></div><div className="setting-row"><div className="setting-icon"><Settings/></div><div><b>Conta conectada</b><small>{session.user.email}</small></div><span className="status-ok"><Check size={14}/> Protegida</span></div><div className="setting-row"><div className="setting-icon"><Activity/></div><div><b>Banco de dados</b><small>Supabase PostgreSQL com políticas de acesso por usuário</small></div><span className="status-ok">Conectado</span></div><div className="setting-row"><div className="setting-icon"><FileText/></div><div><b>Regras financeiras</b><small>As taxas são registradas por operação. Confira os termos aplicáveis antes de utilizá-las.</small></div></div><button className="danger-button" onClick={()=>supabase?.auth.signOut()}><LogOut size={17}/> Encerrar sessão</button></section>}
  <footer>© 2026 NEXUS WORKS DIGITAL <span>Organização financeira simplificada.</span></footer></main>
  {showPerson&&<Modal title="Cadastrar pessoa" onClose={()=>setShowPerson(false)}><form onSubmit={addPerson} className="form-stack"><label>Nome completo<input value={personName} onChange={e=>setPersonName(e.target.value)} required placeholder="Nome da pessoa"/></label><label>Telefone (opcional)<input value={personPhone} onChange={e=>setPersonPhone(e.target.value)} placeholder="(00) 00000-0000"/></label><button className="primary wide">Salvar pessoa</button></form></Modal>}
  {showLoan&&<Modal title="Registrar valor emprestado" onClose={()=>setShowLoan(false)}><form onSubmit={addLoan} className="form-stack"><label>Pessoa<select value={loanPerson} onChange={e=>setLoanPerson(e.target.value)} required><option value="">Selecione uma pessoa</option>{people.map(p=><option value={p.id} key={p.id}>{p.full_name}</option>)}</select>{people.length===0&&<small>Cadastre uma pessoa antes de continuar.</small>}</label><label>Descrição<input value={loanTitle} onChange={e=>setLoanTitle(e.target.value)} required placeholder="Ex.: Empréstimo pessoal"/></label><label>Valor principal (R$)<input type="number" min="0.01" step="0.01" value={loanAmount} onChange={e=>setLoanAmount(e.target.value)} required placeholder="0,00"/></label><label>Taxa mensal registrada (%)<input type="number" min="0" step="0.01" value={loanRate} onChange={e=>setLoanRate(e.target.value)}/></label><label>Data de vencimento<input type="date" value={loanDue} onChange={e=>setLoanDue(e.target.value)}/></label><small className="hint">A taxa fica registrada como informação do acordo. O saldo exibido nesta versão considera o principal menos os pagamentos lançados, sem cálculo automático de juros.</small><button className="primary wide" disabled={people.length===0}>Salvar registro</button></form></Modal>}
  {showExpense&&<Modal title="Registrar despesa" onClose={()=>setShowExpense(false)}><form onSubmit={addExpense} className="form-stack"><label>Descrição<input value={expenseName} onChange={e=>setExpenseName(e.target.value)} required placeholder="Ex.: Conta de energia"/></label><label>Valor (R$)<input type="number" min="0.01" step="0.01" value={expenseAmount} onChange={e=>setExpenseAmount(e.target.value)} required placeholder="0,00"/></label><label>Categoria<select value={expenseCategory} onChange={e=>setExpenseCategory(e.target.value)}><option>Geral</option><option>Moradia</option><option>Alimentação</option><option>Transporte</option><option>Saúde</option><option>Contas</option><option>Lazer</option><option>Outros</option></select></label><button className="primary wide">Salvar despesa</button></form></Modal>}
  {showPayment&&<Modal title="Registrar recebimento" onClose={()=>setShowPayment(null)}><div className="payment-summary"><span>Saldo pendente</span><b>{money(outstanding(showPayment))}</b></div><form onSubmit={addPayment} className="form-stack"><label>Valor recebido (R$)<input type="number" min="0.01" max={outstanding(showPayment)} step="0.01" value={paymentAmount} onChange={e=>setPaymentAmount(e.target.value)} required placeholder="0,00"/></label><button className="primary wide">Confirmar recebimento</button></form></Modal>}
  </div>
}
function Stat({icon:Icon,label,value,tone,detail}:any){return <div className="stat-card"><div className={'stat-icon '+tone}><Icon size={19}/></div><span>{label}</span><strong>{value}</strong><small>{detail}</small></div>}
function Empty({text}:{text:string}){return <div className="empty">{text}</div>}
function LoanTable({rows,people,paidByLoan,onPay}:{rows:Receivable[];people:Person[];paidByLoan:Record<string,number>;onPay:(r:Receivable)=>void}){
 return <div className="table-wrap"><table><thead><tr><th>Pessoa</th><th>Descrição</th><th>Vencimento</th><th>Principal</th><th>Recebido</th><th>Pendente</th><th>Status</th><th></th></tr></thead><tbody>{rows.map(r=>{const paid=paidByLoan[r.id]||0;const due=Math.max(0,Number(r.principal)-paid);return <tr key={r.id}><td><b>{people.find(p=>p.id===r.person_id)?.full_name||'Pessoa'}</b></td><td>{r.title}<small className="subline">{Number(r.monthly_interest_rate)>0?Number(r.monthly_interest_rate)+'% ao mês registrado':'Sem taxa registrada'}</small></td><td>{dateBR(r.due_date)}</td><td>{money(Number(r.principal))}</td><td className="amount positive">{money(paid)}</td><td className="amount">{money(due)}</td><td><span className={'status '+(due===0?'paid':paid>0?'partial':'open')}>{due===0?'Quitado':paid>0?'Parcial':'Em aberto'}</span></td><td>{due>0&&<button className="small-action" onClick={()=>onPay(r)}>Receber</button>}</td></tr>})}</tbody></table>{rows.length===0&&<Empty text="Nenhum registro encontrado."/></div>
}
function Modal({title,children,onClose}:{title:string;children:any;onClose:()=>void}){return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}><div className="modal"><div className="modal-head"><h3>{title}</h3><button className="icon-button" onClick={onClose}><X size={18}/></button></div>{children}</div></div>}
