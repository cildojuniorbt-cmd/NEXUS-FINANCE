import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { supabase, isSupabaseConfigured } from './lib/supabase'
import { BASE_LABEL, DEFAULT_SETTINGS, addMonthsIso, buildInstallments, LATE_TYPE_LABEL, MODE_LABEL, NO_LATE_FEE, PERIOD_LABEL, PLAN_PLAIN, applyPlan, computeBalance, describeLateFee, describeTerms, interestPreview, planOf } from './lib/interest'
import type { InterestBase, InterestMode, InterestPeriod, InterestTerms, LateFee, LateFeeType, LateMode, LoanBalance, PlanKind, UserSettings } from './lib/interest'
import { Activity, ArrowDownLeft, BadgePercent, ArrowUpRight, Bell, CalendarDays, Check, ChevronRight, CircleDollarSign, CreditCard, FileText, LayoutDashboard, LogOut, Menu, Plus, Search, Settings, TrendingUp, Users, Wallet, X } from 'lucide-react'

type Person = { id:string; full_name:string; phone?:string|null }
type Receivable = { id:string; person_id:string; title:string; principal:number; monthly_interest_rate:number; due_date?:string|null; status:string; start_date?:string|null; interest_enabled?:boolean|null; interest_mode?:InterestMode|null; interest_period?:InterestPeriod|null; interest_base?:InterestBase|null; calc_version?:number|null; late_interest_mode?:LateMode|null; late_interest_rate?:number|null; late_fee_fixed_daily?:number|null; late_grace_days?:number|null }
type Installment = { id:string; receivable_id:string; installment_number:number; amount_due:number; due_date:string; status:string }
type Payment = { id:string; receivable_id:string; amount:number; payment_date:string; notes?:string|null }
type Expense = { id:string; description:string; amount:number; category?:string|null; expense_date:string }
type Tab = 'overview'|'people'|'receivables'|'expenses'|'settings'
const money = (v:number) => new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(v || 0)
const dateBR = (v?:string|null) => v ? new Date(v+'T12:00:00').toLocaleDateString('pt-BR') : 'Sem data'
const today = () => new Date().toISOString().slice(0,10)
// Termos de juros gravados no próprio empréstimo. Registros antigos (sem interest_enabled) ficam sem juros calculados.
// Formulário de condições do empréstimo (juros + parcelas + atraso).
type LoanPlan = { terms:InterestTerms; installments:number|null; lateFee:LateFee }
const settingsToPlan = (s:UserSettings):LoanPlan => ({terms:{enabled:s.default_interest_enabled,rate:s.default_monthly_interest_rate,mode:s.default_interest_mode,period:s.default_interest_period,base:s.default_interest_base},installments:null,lateFee:s.default_late_interest_mode==='none'?{...NO_LATE_FEE,graceDays:s.default_late_grace_days}:{enabled:true,type:s.default_late_interest_mode,value:s.default_late_interest_mode==='daily_percent'?s.default_late_interest_rate:s.default_late_fee_fixed_daily,graceDays:s.default_late_grace_days}})
const planToSettings = (p:LoanPlan):UserSettings => {const lf=p.lateFee,v=Number(lf.value)||0;return {default_interest_enabled:p.terms.enabled,default_monthly_interest_rate:Number(p.terms.rate)||0,default_interest_mode:p.terms.mode,default_interest_period:p.terms.period,default_interest_base:p.terms.base,default_late_interest_mode:lf.enabled?lf.type:'none',default_late_interest_rate:lf.enabled&&lf.type==='daily_percent'?v:0,default_late_fee_fixed_daily:lf.enabled&&lf.type==='fixed_daily'?v:0,default_late_grace_days:Math.max(0,Math.floor(Number(lf.graceDays)||0))}}
// Só registros criados pelo app novo (calc_version = 1) usam juros/atraso. Os antigos seguem principal − pagamentos.
const usesCalc = (r:Receivable) => Number(r.calc_version)===1
const loanLateFee = (r:Receivable):LateFee => {const m=r.late_interest_mode;if(!usesCalc(r)||!m||m==='none')return NO_LATE_FEE;return {enabled:true,type:m,value:Number(m==='daily_percent'?r.late_interest_rate:r.late_fee_fixed_daily)||0,graceDays:Number(r.late_grace_days)||0}}
const loanTerms = (r:Receivable):InterestTerms => ({enabled:usesCalc(r)&&Boolean(r.interest_enabled),rate:Number(r.monthly_interest_rate)||0,mode:r.interest_mode||'simple',period:r.interest_period||'monthly',base:r.interest_base||'original'})
const loanBalance = (r:Receivable,pays:Payment[],asOf:string,inst:Installment[]=[]) => computeBalance(Number(r.principal),loanTerms(r),pays,r.start_date,asOf,{dueDate:r.due_date,schedule:usesCalc(r)?inst:[],lateFee:loanLateFee(r)})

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
  const [installments,setInstallments]=useState<Installment[]>([])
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
  const [loanDue,setLoanDue]=useState('')
  const [expenseName,setExpenseName]=useState('')
  const [expenseAmount,setExpenseAmount]=useState('')
  const [expenseCategory,setExpenseCategory]=useState('Geral')
  const [paymentAmount,setPaymentAmount]=useState('')
  const [settings,setSettings]=useState<UserSettings>(DEFAULT_SETTINGS)
  const [settingsDraft,setSettingsDraft]=useState<UserSettings>(DEFAULT_SETTINGS)
  const [settingsReady,setSettingsReady]=useState(false)
  const [loanPlan,setLoanPlan]=useState<LoanPlan>(settingsToPlan(DEFAULT_SETTINGS))
  const [loanStart,setLoanStart]=useState(today())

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
      supabase.from('receivables').select('*').eq('user_id',uid).order('created_at',{ascending:false}),
      supabase.from('payments').select('id,receivable_id,amount,payment_date,notes').eq('user_id',uid).order('payment_date',{ascending:false}),
      supabase.from('expenses').select('id,description,amount,category,expense_date').eq('user_id',uid).order('expense_date',{ascending:false})
    ])
    if(p.error||r.error||pa.error||e.error){setNotice('Não foi possível carregar todos os dados. Confira a conexão e as permissões.')}
    setPeople(p.data||[]);setReceivables(r.data||[]);setPayments(pa.data||[]);setExpenses(e.data||[])
    const inst=await supabase.from('installments').select('id,receivable_id,installment_number,amount_due,due_date,status').eq('user_id',uid).order('installment_number')
    setInstallments(inst.data||[])
    const s=await supabase.from('user_settings').select('default_interest_enabled,default_monthly_interest_rate,default_interest_mode,default_interest_period,default_interest_base,default_late_interest_mode,default_late_interest_rate,default_late_fee_fixed_daily,default_late_grace_days').eq('user_id',uid).maybeSingle()
    if(s.error){setSettingsReady(false);setNotice('Configurações de juros indisponíveis. Execute a migração supabase/migrations/20261130120000_interest_settings.sql no Supabase.');return}
    setSettingsReady(true)
    const loaded:UserSettings=s.data?{...DEFAULT_SETTINGS,...s.data,default_monthly_interest_rate:Number(s.data.default_monthly_interest_rate)||0,default_late_interest_rate:Number(s.data.default_late_interest_rate)||0,default_late_fee_fixed_daily:Number(s.data.default_late_fee_fixed_daily)||0,default_late_grace_days:Number(s.data.default_late_grace_days)||0}:DEFAULT_SETTINGS
    setSettings(loaded);setSettingsDraft(loaded)
  }
  async function saveSettings(next:UserSettings){
    if(!supabase||!session?.user)return false
    if(!(next.default_monthly_interest_rate>=0)){setNotice('Informe uma taxa padrão válida (0 ou maior).');return false}
    const {error}=await supabase.from('user_settings').upsert({user_id:session.user.id,...next,updated_at:new Date().toISOString()})
    if(error){setNotice(error.message);return false}
    setSettings(next);setSettingsDraft(next);setNotice('Sugestão salva. Empréstimos já cadastrados não foram alterados.');return true
  }
  function openLoan(){
    setLoanPlan(settingsToPlan(settings));setLoanStart(today())
    setShowLoan(true)
  }
  const balances=useMemo(()=>{
    const asOf=today()
    return receivables.reduce<Record<string,LoanBalance>>((a,r)=>({...a,[r.id]:loanBalance(r,payments.filter(p=>p.receivable_id===r.id),asOf,installments.filter(i=>i.receivable_id===r.id))}),{})
  },[receivables,payments,installments])
  const installmentCount=(r:Receivable)=>usesCalc(r)?installments.filter(i=>i.receivable_id===r.id).length:0
  const balanceOf=(r:Receivable)=>balances[r.id]||loanBalance(r,[],today())
  const outstanding=(r:Receivable)=>balanceOf(r).outstanding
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
  async function signInWithGoogle(){
    if(!supabase)return
    setAuthError('')
    const {error}=await supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo:window.location.origin}})
    if(error)setAuthError(error.message.includes('provider is not enabled')?'Login com Google ainda não foi ativado no Supabase (Authentication → Providers → Google).':error.message)
  }
  async function addPerson(e:FormEvent){
    e.preventDefault();if(!supabase||!session?.user)return
    const {error}=await supabase.from('people').insert({user_id:session.user.id,full_name:personName.trim(),phone:personPhone||null})
    if(error){setNotice(error.message);return}setPersonName('');setPersonPhone('');setShowPerson(false);setNotice('Pessoa cadastrada com sucesso.');loadData()
  }
  async function addLoan(e:FormEvent){
    e.preventDefault();if(!supabase||!session?.user)return
    const li=loanPlan.terms
    const useInterest=li.enabled
    const rate=useInterest?Number(li.rate||0):0
    const lf=loanPlan.lateFee
    const n=loanPlan.installments&&loanPlan.installments>0?Math.floor(loanPlan.installments):null
    if(useInterest&&!(rate>0)){setNotice('Informe a taxa de juros ou escolha "Sem juros".');return}
    if(lf.enabled&&!(Number(lf.value)>0)){setNotice('Informe o valor cobrado por dia de atraso ou desligue "Cobrar por atraso".');return}
    if((useInterest||lf.enabled||n)&&!settingsReady){setNotice('Para usar juros, parcelas ou atraso, execute antes a migração no Supabase.');return}
    const start=loanStart||today()
    const lateValue=Number(lf.value)||0
    const extra=settingsReady?{calc_version:1,interest_enabled:useInterest,interest_mode:useInterest?li.mode:null,interest_period:useInterest&&li.mode!=='fixed'?li.period:null,interest_base:useInterest&&li.mode!=='fixed'?li.base:null,late_interest_mode:lf.enabled?lf.type:'none',late_interest_rate:lf.enabled&&lf.type==='daily_percent'?lateValue:0,late_fee_fixed_daily:lf.enabled&&lf.type==='fixed_daily'?lateValue:0,late_grace_days:lf.enabled?Math.max(0,Math.floor(Number(lf.graceDays)||0)):0}:{}
    const {data:created,error}=await supabase.from('receivables').insert({user_id:session.user.id,person_id:loanPerson,title:loanTitle.trim(),principal:Number(loanAmount),monthly_interest_rate:rate,...extra,start_date:start,due_date:n?null:(loanDue||null),status:'open'}).select('id').single()
    if(error){setNotice(error.message);return}
    if(n&&created){
      const total=Number(loanAmount)*(useInterest&&li.mode==='fixed'?1+rate/100:1)
      const rows=buildInstallments(total,n,loanDue||addMonthsIso(start,1)).map((it,idx)=>({user_id:session.user.id,receivable_id:created.id,installment_number:idx+1,amount_due:it.amount_due,due_date:it.due_date,status:'pending'}))
      const ins=await supabase.from('installments').insert(rows)
      if(ins.error){await supabase.from('receivables').delete().eq('id',created.id).eq('user_id',session.user.id);setNotice('Não foi possível criar as parcelas: '+ins.error.message);return}
    }
    setShowLoan(false);setLoanTitle('');setLoanAmount('');setLoanDue('');setNotice('Valor emprestado registrado.');loadData()
  }
  async function addExpense(e:FormEvent){
    e.preventDefault();if(!supabase||!session?.user)return
    const {error}=await supabase.from('expenses').insert({user_id:session.user.id,description:expenseName.trim(),amount:Number(expenseAmount),category:expenseCategory,expense_date:new Date().toISOString().slice(0,10)})
    if(error){setNotice(error.message);return}setShowExpense(false);setExpenseName('');setExpenseAmount('');setNotice('Despesa registrada.');loadData()
  }
  async function addPayment(e:FormEvent){
    e.preventDefault();if(!supabase||!session?.user||!showPayment)return
    const amount=Number(paymentAmount);const remaining=outstanding(showPayment)
    if(amount<=0||Math.round(amount*100)>Math.round(remaining*100)){setNotice('Informe um valor maior que zero e até o saldo pendente.');return}
    const {error}=await supabase.from('payments').insert({user_id:session.user.id,receivable_id:showPayment.id,amount,payment_date:new Date().toISOString().slice(0,10)})
    if(error){setNotice(error.message);return}
    const next=Math.round((remaining-amount)*100)/100
    await supabase.from('receivables').update({status:next<=0?'paid':'partial'}).eq('id',showPayment.id).eq('user_id',session.user.id)
    setShowPayment(null);setPaymentAmount('');setNotice('Pagamento registrado.');loadData()
  }
  const nav=[{id:'overview' as Tab,label:'Visão geral',icon:LayoutDashboard},{id:'people' as Tab,label:'Pessoas',icon:Users},{id:'receivables' as Tab,label:'Valores emprestados',icon:Wallet},{id:'expenses' as Tab,label:'Despesas',icon:CreditCard},{id:'settings' as Tab,label:'Configurações',icon:Settings}]
  const title=nav.find(n=>n.id===tab)?.label||'Visão geral'
  if(loading)return <div className="loading">NEXUS <span>FINANCE</span><small>Preparando seu painel...</small></div>
  if(!session)return <main className="auth-shell"><div className="auth-card"><div className="brand-mark">N</div><div className="eyebrow">NEXUS WORKS DIGITAL</div><h1>NEXUS <span>FINANCE</span></h1><p className="muted">Seu dinheiro organizado. Seus registros sob controle.</p>{!isSupabaseConfigured?<div className="alert">Conecte o Supabase configurando as variáveis VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY.</div>:null}<button type="button" className="google-button" onClick={signInWithGoogle} disabled={!isSupabaseConfigured}><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>Continuar com Google</button><div className="auth-divider"><span>ou com e-mail</span></div><form onSubmit={authSubmit} className="form-stack"><label>E-mail<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="voce@email.com"/></label><label>Senha<input type="password" value={password} onChange={e=>setPassword(e.target.value)} minLength={6} required placeholder="Mínimo de 6 caracteres"/></label>{authError&&<div className="alert">{authError}</div>}<button className="primary wide" disabled={!isSupabaseConfigured}>{authMode==='login'?'Entrar na minha conta':'Criar conta'}</button></form><button className="text-button" onClick={()=>{setAuthMode(authMode==='login'?'signup':'login');setAuthError('')}}>{authMode==='login'?'Ainda não tem conta? Criar cadastro':'Já tem conta? Fazer login'}</button><div className="secure-note">Acesso privado e dados protegidos por usuário.</div></div></main>
  return <div className="app-shell"><aside className="sidebar"><div className="brand"><div className="brand-mark small">N</div><div><b>NEXUS</b><span>FINANCE</span></div></div><div className="side-label">MENU PRINCIPAL</div><nav>{nav.map(n=><button key={n.id} className={tab===n.id?'nav-item active':'nav-item'} onClick={()=>setTab(n.id)}><n.icon size={18}/>{n.label}{tab===n.id&&<ChevronRight size={15}/>}</button>)}</nav><div className="side-bottom"><div className="profile-chip"><div className="avatar">{session.user.email?.[0]?.toUpperCase()}</div><div className="profile-text"><b>Minha conta</b><small>{session.user.email}</small></div></div><button className="nav-item logout" onClick={()=>supabase?.auth.signOut()}><LogOut size={18}/> Sair</button></div></aside>
  <main className="main"><header className="topbar"><div><div className="eyebrow">PAINEL FINANCEIRO</div><h2>{title}</h2></div><div className="top-actions"><div className="date-pill"><CalendarDays size={15}/>{new Date().toLocaleDateString('pt-BR',{day:'2-digit',month:'short',year:'numeric'})}</div><button className="icon-button" onClick={()=>setNotice('Você está em dia com seus registros.')} aria-label="Notificações"><Bell size={18}/></button></div></header>
  {notice&&<div className="toast" onClick={()=>setNotice('')}>{notice}<X size={15}/></div>}
  {tab==='overview'&&<><section className="welcome-row"><div><h3>Bem-vindo de volta 👋</h3><p>Acompanhe seus valores, recebimentos e despesas em um só lugar.</p></div><button className="primary" onClick={openLoan}><Plus size={17}/> Novo registro</button></section><section className="stats-grid"><Stat icon={Wallet} label="Saldo a receber" value={money(totalOpen)} tone="blue" detail={receivables.some(r=>r.interest_enabled)?"Pendente, juros incluídos":"Principal em aberto"}/><Stat icon={ArrowDownLeft} label="Total recebido" value={money(totalReceived)} tone="green" detail="Pagamentos registrados"/><Stat icon={ArrowUpRight} label="Despesas registradas" value={money(totalExpenses)} tone="orange" detail="Saídas cadastradas"/><Stat icon={Users} label="Pessoas cadastradas" value={String(people.length)} tone="purple" detail="Contatos no controle"/></section><section className="content-grid"><div className="panel"><div className="panel-head"><div><h3>Últimos valores emprestados</h3><p>Acompanhe o que ainda está pendente</p></div><button className="link-button" onClick={()=>setTab('receivables')}>Ver todos <ChevronRight size={15}/></button></div><LoanTable rows={receivables.slice(0,5)} people={people} balanceOf={balanceOf} installmentCount={installmentCount} onPay={setShowPayment}/></div><div className="panel quick-panel"><h3>Acesso rápido</h3><p>O que deseja registrar agora?</p><button onClick={()=>setShowPerson(true)}><span className="quick-icon blue"><Users size={18}/></span><span><b>Nova pessoa</b><small>Adicionar contato</small></span><ChevronRight size={16}/></button><button onClick={openLoan}><span className="quick-icon green"><CircleDollarSign size={18}/></span><span><b>Valor emprestado</b><small>Registrar novo valor</small></span><ChevronRight size={16}/></button><button onClick={()=>setShowExpense(true)}><span className="quick-icon orange"><CreditCard size={18}/></span><span><b>Nova despesa</b><small>Registrar uma saída</small></span><ChevronRight size={16}/></button></div></section></>}
  {tab==='people'&&<section className="panel page-panel"><div className="panel-head"><div><h3>Pessoas</h3><p>Contatos relacionados aos seus registros</p></div><button className="primary" onClick={()=>setShowPerson(true)}><Plus size={17}/> Nova pessoa</button></div><div className="search"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar pessoa..."/></div><div className="people-grid">{filteredPeople.map(p=><div className="person-card" key={p.id}><div className="avatar large">{p.full_name[0]?.toUpperCase()}</div><div><b>{p.full_name}</b><small>{p.phone||'Sem telefone'}</small><small>{receivables.filter(r=>r.person_id===p.id).length} registro(s)</small></div></div>)}{filteredPeople.length===0&&<Empty text="Nenhuma pessoa cadastrada ainda."/>}</div></section>}
  {tab==='receivables'&&<section className="panel page-panel"><div className="panel-head"><div><h3>Valores emprestados</h3><p>Principal, juros configurados e saldo pendente</p></div><button className="primary" onClick={openLoan}><Plus size={17}/> Novo registro</button></div><div className="search"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar por pessoa ou descrição..."/></div><LoanTable rows={filteredLoans} people={people} balanceOf={balanceOf} installmentCount={installmentCount} onPay={setShowPayment}/></section>}
  {tab==='expenses'&&<section className="panel page-panel"><div className="panel-head"><div><h3>Despesas</h3><p>Controle suas saídas de dinheiro</p></div><button className="primary" onClick={()=>setShowExpense(true)}><Plus size={17}/> Nova despesa</button></div><div className="expense-total"><span>Total registrado</span><b>{money(totalExpenses)}</b></div><div className="table-wrap"><table><thead><tr><th>Descrição</th><th>Categoria</th><th>Data</th><th>Valor</th></tr></thead><tbody>{expenses.map(e=><tr key={e.id}><td>{e.description}</td><td>{e.category||'Geral'}</td><td>{dateBR(e.expense_date)}</td><td className="amount negative">{money(Number(e.amount))}</td></tr>)}</tbody></table>{expenses.length===0&&<Empty text="Nenhuma despesa registrada."/>}</div></section>}
  {tab==='settings'&&<section className="panel page-panel"><div className="panel-head"><div><h3>Configurações</h3><p>Preferências e segurança da conta</p></div></div><div className="setting-row"><div className="setting-icon"><Settings/></div><div><b>Conta conectada</b><small>{session.user.email}</small></div><span className="status-ok"><Check size={14}/> Protegida</span></div><div className="setting-row"><div className="setting-icon"><Activity/></div><div><b>Banco de dados</b><small>Supabase PostgreSQL com políticas de acesso por usuário</small></div><span className="status-ok">Conectado</span></div><div className="settings-section"><div className="section-title"><BadgePercent size={17}/><div><b>Sugestão para novos empréstimos</b><small>Em cada empréstimo você escolhe se terá juros, parcelas e cobrança por atraso. Aqui fica só o que vem pré-selecionado. Alterar não modifica empréstimos já cadastrados.</small></div></div>{settingsReady?<><PlanChoice value={settingsToPlan(settingsDraft)} onChange={p=>setSettingsDraft(planToSettings(p))} idPrefix="settings"/><button className="primary" onClick={()=>saveSettings(settingsDraft)}><Check size={16}/> Salvar sugestão</button></>:<div className="alert">As configurações de juros ainda não estão disponíveis no banco. Execute a migração <b>supabase/migrations/20261130120000_interest_settings.sql</b> no SQL Editor do Supabase.</div>}</div><div className="setting-row"><div className="setting-icon"><FileText/></div><div><b>Regras financeiras</b><small>As taxas são registradas por operação. Confira os termos aplicáveis antes de utilizá-las.</small></div></div><button className="danger-button" onClick={()=>supabase?.auth.signOut()}><LogOut size={17}/> Encerrar sessão</button></section>}
  <footer>© 2026 NEXUS WORKS DIGITAL <span>Organização financeira simplificada.</span></footer></main>
  {showPerson&&<Modal title="Cadastrar pessoa" onClose={()=>setShowPerson(false)}><form onSubmit={addPerson} className="form-stack"><label>Nome completo<input value={personName} onChange={e=>setPersonName(e.target.value)} required placeholder="Nome da pessoa"/></label><label>Telefone (opcional)<input value={personPhone} onChange={e=>setPersonPhone(e.target.value)} placeholder="(00) 00000-0000"/></label><button className="primary wide">Salvar pessoa</button></form></Modal>}
  {showLoan&&<Modal title="Registrar valor emprestado" onClose={()=>setShowLoan(false)}><form onSubmit={addLoan} className="form-stack"><label>Pessoa<select value={loanPerson} onChange={e=>setLoanPerson(e.target.value)} required><option value="">Selecione uma pessoa</option>{people.map(p=><option value={p.id} key={p.id}>{p.full_name}</option>)}</select>{people.length===0&&<small>Cadastre uma pessoa antes de continuar.</small>}</label><label>Descrição<input value={loanTitle} onChange={e=>setLoanTitle(e.target.value)} required placeholder="Ex.: Empréstimo pessoal"/></label><label>Valor emprestado (R$)<input type="number" min="0.01" step="0.01" value={loanAmount} onChange={e=>setLoanAmount(e.target.value)} required placeholder="0,00"/></label><label>Data do empréstimo<input type="date" value={loanStart} onChange={e=>setLoanStart(e.target.value)} required/></label><PlanChoice value={loanPlan} onChange={setLoanPlan} amount={Number(loanAmount)} idPrefix="loan" withInstallments/><label>{loanPlan.installments?'Vencimento da 1ª parcela':planOf(loanPlan.terms)==='interest_only'?'Data para devolver o valor (opcional)':'Data de vencimento (opcional)'}<input type="date" value={loanDue} onChange={e=>setLoanDue(e.target.value)}/>{planOf(loanPlan.terms)==='interest_only'&&<small>Os juros vencem todo mês no mesmo dia do empréstimo.</small>}{loanPlan.installments?<small>Se ficar em branco, a 1ª parcela vence 1 mês após o empréstimo.</small>:null}</label><button className="primary wide" disabled={people.length===0}>Salvar registro</button></form></Modal>}
  {showExpense&&<Modal title="Registrar despesa" onClose={()=>setShowExpense(false)}><form onSubmit={addExpense} className="form-stack"><label>Descrição<input value={expenseName} onChange={e=>setExpenseName(e.target.value)} required placeholder="Ex.: Conta de energia"/></label><label>Valor (R$)<input type="number" min="0.01" step="0.01" value={expenseAmount} onChange={e=>setExpenseAmount(e.target.value)} required placeholder="0,00"/></label><label>Categoria<select value={expenseCategory} onChange={e=>setExpenseCategory(e.target.value)}><option>Geral</option><option>Moradia</option><option>Alimentação</option><option>Transporte</option><option>Saúde</option><option>Contas</option><option>Lazer</option><option>Outros</option></select></label><button className="primary wide">Salvar despesa</button></form></Modal>}
  {showPayment&&<Modal title="Registrar recebimento" onClose={()=>setShowPayment(null)}><div className="payment-summary"><span>Saldo pendente</span><b>{money(outstanding(showPayment))}</b></div>{(()=>{const b=balanceOf(showPayment);const t=loanTerms(showPayment);const lf=describeLateFee(loanLateFee(showPayment));return <div className="loan-breakdown"><div><span>Condição</span><b className={t.enabled?'on':''}>{describeTerms(t,Number(showPayment.monthly_interest_rate))}{installmentCount(showPayment)?` · ${installmentCount(showPayment)}x`:''}</b></div>{lf&&<div><span>Atraso</span><b>{lf}</b></div>}<div><span>Valor emprestado em aberto</span><b>{money(b.principalOutstanding)}</b></div>{t.enabled&&<div><span>Juros em aberto</span><b>{money(b.interestOutstanding)}</b></div>}{b.lateFee>0&&<div><span>Atraso em aberto</span><b className="late">{money(b.lateFeeOutstanding)}</b></div>}{b.overdue>0&&<div><span>Vencido{b.daysLate?` há ${b.daysLate} dia(s)`:''}</span><b className="late">{money(b.overdue)}</b></div>}<div><span>Já recebido</span><b>{money(b.paid)}</b></div><small className="breakdown-note">O pagamento quita primeiro o atraso, depois os juros e por último o valor emprestado.</small></div>})()}<form onSubmit={addPayment} className="form-stack"><label>Valor recebido (R$)<input type="number" min="0.01" max={outstanding(showPayment)} step="0.01" value={paymentAmount} onChange={e=>setPaymentAmount(e.target.value)} required placeholder="0,00"/></label><button className="primary wide">Confirmar recebimento</button></form></Modal>}
  </div>
}
function Stat({icon:Icon,label,value,tone,detail}:any){return <div className="stat-card"><div className={'stat-icon '+tone}><Icon size={19}/></div><span>{label}</span><strong>{value}</strong><small>{detail}</small></div>}
function Empty({text}:{text:string}){return <div className="empty">{text}</div>}
function LoanTable({rows,people,balanceOf,installmentCount,onPay}:{rows:Receivable[];people:Person[];balanceOf:(r:Receivable)=>LoanBalance;installmentCount:(r:Receivable)=>number;onPay:(r:Receivable)=>void}){
 return <div className="table-wrap"><table><thead><tr><th>Pessoa</th><th>Descrição</th><th>Vencimento</th><th>Emprestado</th><th>Juros/atraso</th><th>Recebido</th><th>Pendente</th><th>Status</th><th></th></tr></thead><tbody>{rows.map(r=>{const b=balanceOf(r);const t=loanTerms(r);const paid=b.paid;const due=b.outstanding;return <tr key={r.id}><td><b>{people.find(p=>p.id===r.person_id)?.full_name||'Pessoa'}</b></td><td>{r.title}<small className="subline"><span className={'interest-tag '+(t.enabled?'on':'off')}>{describeTerms(t,Number(r.monthly_interest_rate))}{installmentCount(r)?` · ${installmentCount(r)}x`:''}</span>{loanLateFee(r).enabled&&<span className="interest-tag off"> · {describeLateFee(loanLateFee(r))}</span>}</small></td><td>{dateBR(r.due_date)}</td><td>{money(Number(r.principal))}</td><td className="amount">{t.enabled||b.lateFee>0?money(b.interest+b.lateFee):'—'}{b.lateFee>0&&<small className="subline late">{money(b.lateFee)} de atraso</small>}</td><td className="amount positive">{money(paid)}</td><td className="amount">{money(due)}</td><td><span className={'status '+(due===0?'paid':b.overdue>0?'late':paid>0?'partial':'open')}>{due===0?'Quitado':b.overdue>0?'Atrasado'+(b.daysLate?` ${b.daysLate}d`:''):paid>0?'Parcial':'Em aberto'}</span></td><td>{due>0&&<button className="small-action" onClick={()=>onPay(r)}>Receber</button>}</td></tr>})}</tbody></table>{rows.length===0&&<Empty text="Nenhum registro encontrado."/>}</div>
}
function PlanChoice({value,onChange,amount,idPrefix,withInstallments}:{value:LoanPlan;onChange:(v:LoanPlan)=>void;amount?:number;idPrefix:string;withInstallments?:boolean}){
 const t=value.terms, lf=value.lateFee, plan=planOf(t)
 const setT=(patch:Partial<InterestTerms>)=>onChange({...value,terms:{...t,...patch}})
 const setL=(patch:Partial<LateFee>)=>onChange({...value,lateFee:{...lf,...patch}})
 const preview=interestPreview(t,amount,withInstallments?value.installments:null)
 return <div className="interest-box form-stack">
  <div className="choice-list"><span className="choice-title">Como vai ser o pagamento?</span>{(Object.keys(PLAN_PLAIN) as PlanKind[]).map(k=><label key={k} className={'choice'+(plan===k?' active':'')}><input type="radio" name={idPrefix+'-plan'} checked={plan===k} onChange={()=>onChange({...value,terms:applyPlan(t,k),installments:k==='interest_only'?null:value.installments})}/><span><b>{PLAN_PLAIN[k].title}</b><small>{PLAN_PLAIN[k].example}</small></span></label>)}</div>
  {plan!=='none'&&<label>{plan==='fixed'?'Quanto a mais (%)':'Juros por mês (%)'}<input type="number" min="0" step="0.01" value={t.rate||''} placeholder="Ex.: 5" onChange={e=>setT({rate:Number(e.target.value)})}/></label>}
  {plan==='custom'&&<div className="form-stack sub-options">
   <label>Tipo de juros<select value={t.mode} onChange={e=>setT({mode:e.target.value as InterestMode})}>{(['simple','compound'] as InterestMode[]).map(m=><option key={m} value={m}>{MODE_LABEL[m]}</option>)}</select></label>
   <label>Contagem do tempo<select value={t.period} onChange={e=>setT({period:e.target.value as InterestPeriod})}>{(Object.keys(PERIOD_LABEL) as InterestPeriod[]).map(m=><option key={m} value={m}>{PERIOD_LABEL[m]}</option>)}</select></label>
   <label>Calcular os juros<select value={t.base} onChange={e=>setT({base:e.target.value as InterestBase})}>{(Object.keys(BASE_LABEL) as InterestBase[]).map(m=><option key={m} value={m}>{BASE_LABEL[m]}</option>)}</select></label>
  </div>}
  {withInstallments&&plan!=='interest_only'&&<label>Parcelas (opcional)<input type="number" min="1" max="360" step="1" value={value.installments||''} placeholder="Deixe em branco se não for parcelado" onChange={e=>onChange({...value,installments:e.target.value?Math.max(1,Math.floor(Number(e.target.value))):null})}/></label>}
  {preview&&<div className="interest-preview">{preview}</div>}
  <label className="toggle-row"><span><b>Cobrar por atraso</b><small>Valor extra por dia quando um pagamento passa do vencimento.</small></span><input type="checkbox" className="toggle" checked={lf.enabled} onChange={e=>setL({enabled:e.target.checked})}/></label>
  {lf.enabled&&<div className="form-stack sub-options">
   <div className="segmented" role="radiogroup">{(Object.keys(LATE_TYPE_LABEL) as LateFeeType[]).map(k=><button type="button" key={k} role="radio" aria-checked={lf.type===k} className={lf.type===k?'active':''} onClick={()=>setL({type:k})}>{k==='fixed_daily'?'R$ por dia':'% por dia'}</button>)}</div>
   <label>{lf.type==='fixed_daily'?'Valor por dia de atraso (R$)':'% por dia sobre o valor atrasado'}<input type="number" min="0" step="0.01" value={lf.value||''} placeholder={lf.type==='fixed_daily'?'Ex.: 10':'Ex.: 1'} onChange={e=>setL({value:Number(e.target.value)})}/></label>
   <label>Dias de tolerância<input type="number" min="0" max="365" step="1" value={lf.graceDays||''} placeholder="0" onChange={e=>setL({graceDays:Math.max(0,Math.floor(Number(e.target.value)||0))})}/><small>Quem paga dentro da tolerância não paga atraso.</small></label>
  </div>}
 </div>
}
function Modal({title,children,onClose}:{title:string;children:any;onClose:()=>void}){return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}><div className="modal"><div className="modal-head"><h3>{title}</h3><button className="icon-button" onClick={onClose}><X size={18}/></button></div>{children}</div></div>}
