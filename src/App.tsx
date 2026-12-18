import { useEffect, useMemo, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { supabase, isSupabaseConfigured } from './lib/supabase'
import { BASE_LABEL, DEFAULT_SETTINGS, addMonthsIso, buildInstallments, nextMonthlyAfter, LATE_TYPE_LABEL, MODE_LABEL, NO_LATE_FEE, PERIOD_LABEL, PLAN_PLAIN, applyPlan, computeBalance, describeLateFee, describeTerms, interestPreview, planOf } from './lib/interest'
import { addDaysIso, lastMonths, statusFrom, toCSV, todayLocal } from './lib/reports'
import Assistant from './Assistant'
import Finance from './Finance'
import type { FinanceView } from './Finance'
import { Empty, Modal, NexusMark } from './ui'
import Overview from './Overview'
import { INCOME_CATEGORIES, totals as financeTotals } from './lib/finance'
import type { Business, Income } from './lib/finance'
import { saveBusiness, saveIncome } from './lib/financeApi'
import { resolvePerson } from './lib/assistant'
import type { AssistantAction, VoiceQuery } from './lib/assistant'
import type { InterestBase, InterestMode, InterestPeriod, InterestTerms, LateFee, LateFeeType, LateMode, LoanBalance, PlanKind, UserSettings } from './lib/interest'
import { Activity, ArrowDownLeft, BadgePercent, ArrowUpRight, Bell, CalendarDays, Check, ChevronRight, CircleDollarSign, Clock, CreditCard, Download, FileText, LayoutDashboard, LogOut, Mic, Pencil, PiggyBank, Home, Layers, BarChart3, MoreHorizontal, ChevronDown, Plus, Search, Settings, Trash2, TrendingUp, Users, Wallet, X } from 'lucide-react'

type Person = { id:string; full_name:string; phone?:string|null }
type Receivable = { id:string; person_id:string; title:string; principal:number; monthly_interest_rate:number; due_date?:string|null; status:string; start_date?:string|null; interest_enabled?:boolean|null; interest_mode?:InterestMode|null; interest_period?:InterestPeriod|null; interest_base?:InterestBase|null; calc_version?:number|null; late_interest_mode?:LateMode|null; late_interest_rate?:number|null; late_fee_fixed_daily?:number|null; late_grace_days?:number|null }
type Installment = { id:string; receivable_id:string; installment_number:number; amount_due:number; due_date:string; status:string }
type Payment = { id:string; receivable_id:string; amount:number; payment_date:string; notes?:string|null }
type Expense = { id:string; description:string; amount:number; category?:string|null; expense_date:string; business_id?:string|null }
type Tab = 'overview'|'people'|'receivables'|'expenses'|'reports'|'settings'
type LoanEdit = { id:string; person_id:string; title:string; due_date:string; hasInstallments:boolean }
const money = (v:number) => new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(v || 0)
const dateBR = (v?:string|null) => v ? new Date(v.slice(0,10)+'T12:00:00').toLocaleDateString('pt-BR') : 'Sem data'
const today = () => todayLocal()
const monthLabel = (ym:string) => {const t=new Date(ym+'-15T12:00:00').toLocaleDateString('pt-BR',{month:'long',year:'numeric'});return t.charAt(0).toUpperCase()+t.slice(1)}
const plural = (n:number,one:string,many:string) => `${n} ${n===1?one:many}`
const CATEGORIES = ['Geral','Moradia','Alimentação','Transporte','Saúde','Contas','Lazer','Outros']
const csvDownload = (text:string, filename:string) => {const url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000)}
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
  const [incomes,setIncomes]=useState<Income[]>([])
  const [businesses,setBusinesses]=useState<Business[]>([])
  const [financeReady,setFinanceReady]=useState(false)
  const [financeView,setFinanceView]=useState<FinanceView>('resumo')
  const [financePeriod,setFinancePeriod]=useState(todayLocal().slice(0,7))
  const [expenseBusiness,setExpenseBusiness]=useState('')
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
  const [editPersonId,setEditPersonId]=useState<string|null>(null)
  const [editExpenseId,setEditExpenseId]=useState<string|null>(null)
  const [expenseDate,setExpenseDate]=useState(today())
  const [paymentDate,setPaymentDate]=useState(today())
  const [paymentNotes,setPaymentNotes]=useState('')
  const [detailId,setDetailId]=useState<string|null>(null)
  const [loanEdit,setLoanEdit]=useState<LoanEdit|null>(null)
  const [showAlerts,setShowAlerts]=useState(false)
  const [loanFilter,setLoanFilter]=useState<'all'|'pending'|'late'|'paid'>('all')
  const [period,setPeriod]=useState(today().slice(0,7))
  const [busy,setBusy]=useState(false)
  const [showAssistant,setShowAssistant]=useState(false)
  const [showPayPicker,setShowPayPicker]=useState(false)
  const [showMore,setShowMore]=useState(false)
  const [showSearch,setShowSearch]=useState(false)
  const [globalQuery,setGlobalQuery]=useState('')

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
      supabase.from('expenses').select('*').eq('user_id',uid).order('expense_date',{ascending:false})
    ])
    if(p.error||r.error||pa.error||e.error){setNotice('Não foi possível carregar todos os dados. Confira a conexão e as permissões.')}
    setPeople(p.data||[]);setReceivables(r.data||[]);setPayments(pa.data||[]);setExpenses(e.data||[])
    const [inc,biz]=await Promise.all([supabase.from('incomes').select('id,description,amount,category,income_date,business_id,notes').eq('user_id',uid).order('income_date',{ascending:false}),supabase.from('businesses').select('id,name,kind,document,notes').eq('user_id',uid).order('name')])
    setFinanceReady(!inc.error&&!biz.error);setIncomes(inc.data||[]);setBusinesses(biz.data||[])
    const inst=await supabase.from('installments').select('id,receivable_id,installment_number,amount_due,due_date,status').eq('user_id',uid).order('installment_number')
    setInstallments(inst.data||[])
    // Mantém o status gravado no banco igual ao saldo calculado (ex.: depois de excluir um recebimento).
    const recs:Receivable[]=r.data||[],pays:Payment[]=pa.data||[],insts:Installment[]=inst.data||[]
    const fixes=recs.filter(x=>x.status!=='cancelled').map(x=>{const b=loanBalance(x,pays.filter(y=>y.receivable_id===x.id),today(),insts.filter(i=>i.receivable_id===x.id));return {id:x.id,from:x.status,to:statusFrom(b.outstanding,b.paid)}}).filter(f=>f.to!==f.from)
    if(fixes.length){await Promise.all(fixes.map(f=>supabase!.from('receivables').update({status:f.to}).eq('id',f.id).eq('user_id',uid)));setReceivables(recs.map(x=>{const f=fixes.find(y=>y.id===x.id);return f?{...x,status:f.to}:x}))}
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
  const personNameOf=(id:string)=>people.find(p=>p.id===id)?.full_name||'Pessoa'
  const activeLoans=receivables.filter(r=>r.status!=='cancelled')
  const filteredLoans=receivables.filter(r=>(r.title+' '+personNameOf(r.person_id)).toLowerCase().includes(query.toLowerCase())).filter(r=>{const b=balanceOf(r);if(loanFilter==='pending')return b.outstanding>0;if(loanFilter==='late')return b.overdue>0;if(loanFilter==='paid')return b.outstanding<=0;return true})
  const filteredExpenses=expenses.filter(e=>(e.description+' '+(e.category||'')).toLowerCase().includes(query.toLowerCase()))
  const lateLoans=activeLoans.filter(r=>balanceOf(r).overdue>0)
  const soonLimit=addDaysIso(today(),7)
  const nextDue=(r:Receivable)=>{const t=loanTerms(r);const cands=[usesCalc(r)?installments.filter(i=>i.receivable_id===r.id&&i.due_date>=today()).map(i=>i.due_date).sort()[0]:undefined,r.due_date&&r.due_date>=today()?r.due_date:undefined,t.enabled&&t.mode!=='fixed'&&r.start_date?nextMonthlyAfter(r.start_date,today()):undefined].filter(Boolean) as string[];return cands.sort()[0]}
  const dueSoon=activeLoans.filter(r=>{const b=balanceOf(r);const d=nextDue(r);return b.outstanding>0&&b.overdue<=0&&!!d&&d<=soonLimit})
  const alertCount=lateLoans.length+dueSoon.length
  const detail=receivables.find(r=>r.id===detailId)||null
  // Relatórios
  const inPeriod=(d?:string|null)=>!!d&&(period==='all'||d.slice(0,7)===period)
  const periodReceived=payments.filter(p=>inPeriod(p.payment_date)).reduce((a,p)=>a+Number(p.amount),0)
  const periodExpenses=expenses.filter(e=>inPeriod(e.expense_date))
  const periodExpenseTotal=periodExpenses.reduce((a,e)=>a+Number(e.amount),0)
  const periodLent=activeLoans.filter(r=>inPeriod(r.start_date)).reduce((a,r)=>a+Number(r.principal),0)
  const byCategory=CATEGORIES.map(c=>({c,v:periodExpenses.filter(e=>(e.category||'Geral')===c).reduce((a,e)=>a+Number(e.amount),0)})).filter(x=>x.v>0).sort((a,b)=>b.v-a.v)
  const maxCategory=Math.max(1,...byCategory.map(x=>x.v))
  const byPerson=people.map(p=>{const loans=activeLoans.filter(r=>r.person_id===p.id);return {p,lent:loans.reduce((a,r)=>a+Number(r.principal),0),received:loans.reduce((a,r)=>a+balanceOf(r).paid,0),open:loans.reduce((a,r)=>a+balanceOf(r).outstanding,0),late:loans.some(r=>balanceOf(r).overdue>0)}}).filter(x=>x.lent>0).sort((a,b)=>b.open-a.open)
  const statusLabel=(b:LoanBalance)=>b.outstanding<=0?'Quitado':b.overdue>0?'Atrasado':b.paid>0?'Parcial':'Em aberto'
  function exportLoans(){csvDownload(toCSV(['Pessoa','Descrição','Data do empréstimo','Vencimento','Emprestado','Condição','Juros gerados','Atraso gerado','Recebido','Pendente','Status'],receivables.map(r=>{const b=balanceOf(r);return [personNameOf(r.person_id),r.title,dateBR(r.start_date),dateBR(r.due_date),Number(r.principal),describeTerms(loanTerms(r),Number(r.monthly_interest_rate)),b.interest,b.lateFee,b.paid,b.outstanding,statusLabel(b)]})),`nexus-finance-registros-${today()}.csv`)}
  function exportPayments(){csvDownload(toCSV(['Data','Pessoa','Registro','Valor','Observação'],payments.filter(p=>inPeriod(p.payment_date)).map(p=>{const r=receivables.find(x=>x.id===p.receivable_id);return [dateBR(p.payment_date),r?personNameOf(r.person_id):'',r?.title||'',Number(p.amount),p.notes||'']})),`nexus-finance-recebimentos-${period}.csv`)}
  function exportExpenses(){csvDownload(toCSV(['Data','Descrição','Categoria','Valor'],periodExpenses.map(e=>[dateBR(e.expense_date),e.description,e.category||'Geral',Number(e.amount)])),`nexus-finance-despesas-${period}.csv`)}
  async function run(action:()=>PromiseLike<{error:any}>|Promise<{error:any}>,ok:string){
    if(!supabase||!session?.user)return false
    setBusy(true)
    try{const {error}=await action();if(error){setNotice(error.message||'Não foi possível salvar.');return false}setNotice(ok);await loadData();return true}
    catch(err:any){setNotice(err?.message||'Erro inesperado.');return false}
    finally{setBusy(false)}
  }
  function openPerson(p?:Person){setEditPersonId(p?.id||null);setPersonName(p?.full_name||'');setPersonPhone(p?.phone||'');setShowPerson(true)}
  async function deletePerson(p:Person){
    const n=receivables.filter(r=>r.person_id===p.id).length
    if(n){setNotice(`${p.full_name} tem ${n} registro(s). Exclua os registros antes de excluir a pessoa.`);return}
    if(!confirm(`Excluir ${p.full_name}?`))return
    await run(()=>supabase!.from('people').delete().eq('id',p.id).eq('user_id',session.user.id),'Pessoa excluída.')
  }
  function openExpense(x?:Expense){setEditExpenseId(x?.id||null);setExpenseBusiness(x?.business_id||'');setExpenseName(x?.description||'');setExpenseAmount(x?String(x.amount):'');setExpenseCategory(x?.category||'Geral');setExpenseDate(x?.expense_date||today());setShowExpense(true)}
  async function deleteExpense(x:Expense){
    if(!confirm(`Excluir a despesa "${x.description}" (${money(Number(x.amount))})?`))return
    await run(()=>supabase!.from('expenses').delete().eq('id',x.id).eq('user_id',session.user.id),'Despesa excluída.')
  }
  function openPayment(r:Receivable){setShowPayment(r);setPaymentAmount('');setPaymentDate(today());setPaymentNotes('')}
  async function deletePayment(p:Payment){
    if(!confirm(`Excluir o recebimento de ${money(Number(p.amount))} em ${dateBR(p.payment_date)}?`))return
    await run(()=>supabase!.from('payments').delete().eq('id',p.id).eq('user_id',session.user.id),'Recebimento excluído.')
  }
  async function deleteLoan(r:Receivable){
    const n=payments.filter(p=>p.receivable_id===r.id).length,ni=installments.filter(i=>i.receivable_id===r.id).length
    if(!confirm(`Excluir "${r.title}" de ${personNameOf(r.person_id)}${n?`, com ${n} recebimento(s)`:''}${ni?` e ${ni} parcela(s)`:''}? Isso não pode ser desfeito.`))return
    const uid=session.user.id
    const ok=await run(async()=>{
      if(n){const d=await supabase!.from('payments').delete().eq('receivable_id',r.id).eq('user_id',uid);if(d.error)return d}
      if(ni){const d=await supabase!.from('installments').delete().eq('receivable_id',r.id).eq('user_id',uid);if(d.error)return d}
      return await supabase!.from('receivables').delete().eq('id',r.id).eq('user_id',uid)
    },'Registro excluído.')
    if(ok)setDetailId(null)
  }
  async function saveLoanEdit(e:FormEvent){
    e.preventDefault();if(!loanEdit)return
    const r=receivables.find(x=>x.id===loanEdit.id)
    if(!loanEdit.hasInstallments&&loanEdit.due_date&&r?.start_date&&loanEdit.due_date<r.start_date){setNotice('O vencimento não pode ser antes da data do empréstimo.');return}
    const data:Record<string,unknown>={person_id:loanEdit.person_id,title:loanEdit.title.trim()}
    if(!loanEdit.hasInstallments)data.due_date=loanEdit.due_date||null
    const ok=await run(()=>supabase!.from('receivables').update(data).eq('id',loanEdit.id).eq('user_id',session.user.id),'Registro atualizado.')
    if(ok)setLoanEdit(null)
  }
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
    const {error}=await supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo:new URL('.',window.location.href).href}})
    if(error)setAuthError(error.message.includes('provider is not enabled')?'Login com Google ainda não foi ativado no Supabase (Authentication → Providers → Google).':error.message)
  }
  async function createPerson(name:string,phone:string):Promise<string|null>{
    if(!supabase||!session?.user)return null
    const {data,error}=await supabase.from('people').insert({user_id:session.user.id,full_name:name.trim(),phone:phone.trim()||null}).select('id').single()
    if(error){setNotice(error.message);return null}
    setNotice('Pessoa cadastrada com sucesso.');await loadData();return data?.id||null
  }
  async function addPerson(e:FormEvent){
    e.preventDefault();if(!supabase||!session?.user)return
    const data={full_name:personName.trim(),phone:personPhone.trim()||null}
    const {error}=editPersonId?await supabase.from('people').update(data).eq('id',editPersonId).eq('user_id',session.user.id):await supabase.from('people').insert({user_id:session.user.id,...data})
    if(error){setNotice(error.message);return}setPersonName('');setPersonPhone('');setShowPerson(false);setNotice(editPersonId?'Pessoa atualizada.':'Pessoa cadastrada com sucesso.');setEditPersonId(null);loadData()
  }
  async function createLoan(p:{personId:string;title:string;amount:number;start:string;due:string;plan:LoanPlan}):Promise<boolean>{
    if(!supabase||!session?.user)return false
    const li=p.plan.terms
    const useInterest=li.enabled
    const rate=useInterest?Number(li.rate||0):0
    const lf=p.plan.lateFee
    const n=p.plan.installments&&p.plan.installments>0?Math.floor(p.plan.installments):null
    if(!p.personId){setNotice('Escolha a pessoa.');return false}
    if(!(p.amount>0)){setNotice('Informe um valor maior que zero.');return false}
    if(useInterest&&!(rate>0)){setNotice('Informe a taxa de juros ou escolha "Sem juros".');return false}
    if(lf.enabled&&!(Number(lf.value)>0)){setNotice('Informe o valor cobrado por dia de atraso ou desligue "Cobrar por atraso".');return false}
    if((useInterest||lf.enabled||n)&&!settingsReady){setNotice('Para usar juros, parcelas ou atraso, execute antes a migração no Supabase.');return false}
    const start=p.start||today()
    const lateValue=Number(lf.value)||0
    const extra=settingsReady?{calc_version:1,interest_enabled:useInterest,interest_mode:useInterest?li.mode:null,interest_period:useInterest&&li.mode!=='fixed'?li.period:null,interest_base:useInterest&&li.mode!=='fixed'?li.base:null,late_interest_mode:lf.enabled?lf.type:'none',late_interest_rate:lf.enabled&&lf.type==='daily_percent'?lateValue:0,late_fee_fixed_daily:lf.enabled&&lf.type==='fixed_daily'?lateValue:0,late_grace_days:lf.enabled?Math.max(0,Math.floor(Number(lf.graceDays)||0)):0}:{}
    const {data:created,error}=await supabase.from('receivables').insert({user_id:session.user.id,person_id:p.personId,title:p.title.trim(),principal:p.amount,monthly_interest_rate:rate,...extra,start_date:start,due_date:n?null:(p.due||null),status:'open'}).select('id').single()
    if(error){setNotice(error.message);return false}
    if(n&&created){
      const total=p.amount*(useInterest&&li.mode==='fixed'?1+rate/100:1)
      const rows=buildInstallments(total,n,p.due||addMonthsIso(start,1)).map((it,idx)=>({user_id:session.user.id,receivable_id:created.id,installment_number:idx+1,amount_due:it.amount_due,due_date:it.due_date,status:'pending'}))
      const ins=await supabase.from('installments').insert(rows)
      if(ins.error){await supabase.from('receivables').delete().eq('id',created.id).eq('user_id',session.user.id);setNotice('Não foi possível criar as parcelas: '+ins.error.message);return false}
    }
    setNotice('Valor emprestado registrado.');await loadData();return true
  }
  async function addLoan(e:FormEvent){
    e.preventDefault()
    const ok=await createLoan({personId:loanPerson,title:loanTitle,amount:Number(loanAmount),start:loanStart,due:loanDue,plan:loanPlan})
    if(ok){setShowLoan(false);setLoanTitle('');setLoanAmount('');setLoanDue('')}
  }
  async function createExpense(p:{description:string;amount:number;category:string;date:string;businessId?:string|null}):Promise<boolean>{
    if(!supabase||!session?.user)return false
    if(!(p.amount>0)||!p.description.trim()){setNotice('Informe a descrição e um valor maior que zero.');return false}
    const {error}=await supabase.from('expenses').insert({user_id:session.user.id,description:p.description.trim(),amount:p.amount,category:CATEGORIES.includes(p.category)?p.category:'Geral',expense_date:p.date||today(),...(financeReady&&p.businessId?{business_id:p.businessId}:{})})
    if(error){setNotice(error.message);return false}
    setNotice('Saída registrada.');await loadData();return true
  }
  async function createIncome(p:{description:string;amount:number;category:string;date:string;businessId?:string|null;notes?:string|null}):Promise<boolean>{
    if(!supabase||!session?.user)return false
    if(!financeReady){setNotice('Para registrar entradas, execute antes a migração de Finanças no Supabase.');return false}
    const {error}=await saveIncome(supabase,session.user.id,{description:p.description,amount:p.amount,category:p.category,income_date:p.date||today(),business_id:p.businessId||null,notes:p.notes||null})
    if(error){setNotice(error.message);return false}
    setNotice('Entrada registrada.');await loadData();return true
  }
  async function createBusiness(name:string,kind:string):Promise<string|null>{
    if(!supabase||!session?.user)return null
    if(!financeReady){setNotice('Para cadastrar empresas, execute antes a migração de Finanças no Supabase.');return null}
    const {data,error}=await saveBusiness(supabase,session.user.id,{name,kind,document:null,notes:null})
    if(error){setNotice(error.message);return null}
    setNotice('Empresa cadastrada.');await loadData();return (data as any)?.id||null
  }
  async function addExpense(e:FormEvent){
    e.preventDefault();if(!supabase||!session?.user)return
    if(!(Number(expenseAmount)>0)){setNotice('Informe um valor maior que zero.');return}
    const data={description:expenseName.trim(),amount:Number(expenseAmount),category:expenseCategory,expense_date:expenseDate||today(),...(financeReady?{business_id:expenseBusiness||null}:{})}
    const {error}=editExpenseId?await supabase.from('expenses').update(data).eq('id',editExpenseId).eq('user_id',session.user.id):await supabase.from('expenses').insert({user_id:session.user.id,...data})
    if(error){setNotice(error.message);return}setShowExpense(false);setExpenseName('');setExpenseAmount('');setNotice(editExpenseId?'Despesa atualizada.':'Despesa registrada.');setEditExpenseId(null);loadData()
  }
  async function createPayment(loanId:string,amount:number,date:string,notes:string):Promise<boolean>{
    if(!supabase||!session?.user)return false
    const r=receivables.find(x=>x.id===loanId)
    if(!r){setNotice('Escolha o empréstimo.');return false}
    const remaining=outstanding(r)
    if(!(amount>0)||Math.round(amount*100)>Math.round(remaining*100)){setNotice('Informe um valor maior que zero e até o saldo pendente.');return false}
    if((date||today())>today()){setNotice('A data do recebimento não pode estar no futuro.');return false}
    const {error}=await supabase.from('payments').insert({user_id:session.user.id,receivable_id:r.id,amount,payment_date:date||today(),notes:notes.trim()||null})
    if(error){setNotice(error.message);return false}
    const next=Math.round((remaining-amount)*100)/100
    await supabase.from('receivables').update({status:next<=0?'paid':'partial'}).eq('id',r.id).eq('user_id',session.user.id)
    setNotice('Pagamento registrado.');await loadData();return true
  }
  async function addPayment(e:FormEvent){
    e.preventDefault();if(!showPayment)return
    const ok=await createPayment(showPayment.id,Number(paymentAmount),paymentDate,paymentNotes)
    if(ok){setShowPayment(null);setPaymentAmount('')}
  }
  // Assistente de voz
  async function askAssistant(text:string,context:unknown):Promise<{data?:AssistantAction;error?:string}>{
    if(!supabase)return {error:'network'}
    try{
      const {data,error}=await supabase.functions.invoke('assistente',{body:{text,context}})
      if(error){
        const res:any=(error as any).context
        const status=res?.status
        let code=''
        try{code=(await res?.json?.())?.error||''}catch{/* corpo vazio */}
        if(status===404)return {error:'not_deployed'}
        return {error:code||(status===401?'unauthorized':status===429?'limit':status===503?'not_configured':'network')}
      }
      if(!data?.action)return {error:'ai_error'}
      return {data:data as AssistantAction}
    }catch{return {error:'network'}}
  }
  function voiceAnswer(q:VoiceQuery):{text:string;go?:()=>void;goLabel?:string}{
    const close=()=>setShowAssistant(false)
    const openLoansOf=(pid:string)=>activeLoans.filter(r=>r.person_id===pid&&balanceOf(r).outstanding>0)
    if(q.tipo==='saldo_pessoa'){
      const p=resolvePerson(people,q.pessoa_id,q.pessoa_nome)
      if(!p)return {text:q.pessoa_nome?`Não achei ${q.pessoa_nome} na sua lista de pessoas.`:'De qual pessoa você quer saber?'}
      const loans=openLoansOf(p.id)
      if(!loans.length)return {text:`${p.full_name} não deve nada no momento.`}
      const open=loans.reduce((a,r)=>a+balanceOf(r).outstanding,0),late=loans.reduce((a,r)=>a+balanceOf(r).overdue,0)
      return {text:`${p.full_name} deve ${money(open)}${loans.length>1?` em ${loans.length} empréstimos`:''}${late>0?`, e ${money(late)} já está vencido`:''}.`,go:()=>{close();if(loans.length===1)setDetailId(loans[0].id);else{setTab('receivables');setLoanFilter('pending');setQuery(p.full_name)}},goLabel:'Ver detalhes'}
    }
    if(q.tipo==='atrasados'){
      if(!lateLoans.length)return {text:'Ninguém está atrasado. Está tudo em dia!'}
      const list=lateLoans.slice(0,5).map(r=>`${personNameOf(r.person_id)}, ${money(balanceOf(r).overdue)}`).join('; ')
      return {text:`${plural(lateLoans.length,'registro em atraso','registros em atraso')}: ${list}${lateLoans.length>5?' e outros':''}.`,go:()=>{close();setTab('receivables');setLoanFilter('late');setQuery('')},goLabel:'Ver atrasados'}
    }
    if(q.tipo==='total_a_receber'){
      const n=activeLoans.filter(r=>balanceOf(r).outstanding>0).length,late=lateLoans.reduce((a,r)=>a+balanceOf(r).overdue,0)
      return {text:`Você tem ${money(totalOpen)} a receber em ${plural(n,'empréstimo','empréstimos')}${late>0?`, sendo ${money(late)} vencido`:''}.`,go:()=>{close();setTab('receivables');setLoanFilter('pending');setQuery('')},goLabel:'Ver valores'}
    }
    if(q.tipo==='proximos_vencimentos'){
      const limit=addDaysIso(today(),7)
      const soon=activeLoans.map(r=>({r,d:nextDue(r),b:balanceOf(r)})).filter(x=>x.b.outstanding>0&&x.b.overdue<=0&&x.d&&x.d<=limit).sort((a,b)=>a.d!.localeCompare(b.d!))
      if(!soon.length)return {text:'Nada vence nos próximos 7 dias.'}
      return {text:`Nos próximos 7 dias: ${soon.slice(0,5).map(x=>`${personNameOf(x.r.person_id)} em ${dateBR(x.d)}`).join('; ')}.`,go:()=>{close();setShowAlerts(true)},goLabel:'Ver vencimentos'}
    }
    const ym=q.mes&&/^\d{4}-\d{2}$/.test(q.mes)?q.mes:today().slice(0,7)
    const all=q.mes==='all'
    const inPeriod=(d?:string|null)=>all||(d||'').slice(0,7)===ym
    const periodName=all?'No total,':`Em ${monthLabel(ym).toLowerCase()},`
    const debtors=people.map(p=>{const ls=openLoansOf(p.id);return {p,open:ls.reduce((a,r)=>a+balanceOf(r).outstanding,0),late:ls.reduce((a,r)=>a+balanceOf(r).overdue,0)}}).filter(x=>x.open>0).sort((a,b)=>b.open-a.open)
    if(q.tipo==='quem_deve'){
      if(!debtors.length)return {text:'Ninguém te deve nada no momento.'}
      return {text:`${plural(debtors.length,'pessoa te deve','pessoas te devem')}: ${debtors.slice(0,5).map(x=>`${x.p.full_name}, ${money(x.open)}`).join('; ')}${debtors.length>5?' e outras':''}.`,go:()=>{close();setTab('receivables');setLoanFilter('pending');setQuery('')},goLabel:'Ver valores'}
    }
    if(q.tipo==='maior_devedor'){
      if(!debtors.length)return {text:'Ninguém te deve nada no momento.'}
      const top=debtors[0]
      return {text:`Quem mais te deve é ${top.p.full_name}: ${money(top.open)}${top.late>0?`, com ${money(top.late)} vencido`:''}.`,go:()=>{close();setTab('receivables');setLoanFilter('pending');setQuery(top.p.full_name)},goLabel:'Ver detalhes'}
    }
    if(q.tipo==='pago_pessoa'){
      const p=resolvePerson(people,q.pessoa_id,q.pessoa_nome)
      if(!p)return {text:q.pessoa_nome?`Não achei ${q.pessoa_nome} na sua lista de pessoas.`:'De qual pessoa você quer saber?'}
      const ids=new Set(receivables.filter(r=>r.person_id===p.id).map(r=>r.id))
      const paid=payments.filter(x=>ids.has(x.receivable_id)&&(!q.mes||inPeriod(x.payment_date))).reduce((a,x)=>a+Number(x.amount),0)
      return {text:paid>0?`${p.full_name} já te pagou ${money(paid)}${q.mes&&!all?` em ${monthLabel(ym).toLowerCase()}`:''}.`:`${p.full_name} ainda não fez nenhum pagamento${q.mes&&!all?' nesse mês':''}.`}
    }
    if(q.tipo==='gastos_mes'){
      const list=expenses.filter(e=>inPeriod(e.expense_date))
      const total=list.reduce((a,e)=>a+Number(e.amount),0)
      return {text:total>0?`${periodName} você gastou ${money(total)} em ${plural(list.length,'despesa','despesas')}.`:`${periodName} não há despesas registradas.`,go:()=>{close();setTab('expenses')},goLabel:'Ver despesas'}
    }
    if(q.tipo==='gastos_categoria'){
      const by:Record<string,number>={}
      for(const e of expenses.filter(e=>inPeriod(e.expense_date)))by[e.category||'Geral']=(by[e.category||'Geral']||0)+Number(e.amount)
      const top=Object.entries(by).sort((a,b)=>b[1]-a[1])
      if(!top.length)return {text:`${periodName} não há despesas registradas.`}
      return {text:`${periodName} você mais gastou com ${top[0][0]}: ${money(top[0][1])}.${top[1]?` Depois vem ${top[1][0]}, com ${money(top[1][1])}.`:''}`,go:()=>{close();setPeriod(all?'all':ym);setTab('reports')},goLabel:'Abrir relatório'}
    }
    if(q.tipo==='recebido_mes'){
      const total=payments.filter(x=>inPeriod(x.payment_date)).reduce((a,x)=>a+Number(x.amount),0)
      const inc=financeTotals(incomes,expenses,all?'all':ym).income
      if(financeReady&&inc>0)return {text:`${periodName} entraram ${money(inc)} nas suas finanças${total>0?` e ${money(total)} de pagamentos de empréstimos`:''}.`,go:()=>{close();setFinancePeriod(all?'all':ym);setFinanceView('entradas');setTab('expenses')},goLabel:'Ver entradas'}
      return {text:total>0?`${periodName} você recebeu ${money(total)} de empréstimos.`:`${periodName} ainda não entrou nenhum recebimento.`,go:()=>{close();setPeriod(all?'all':ym);setTab('reports')},goLabel:'Abrir relatório'}
    }
    const goFinance=(v:FinanceView)=>()=>{close();setFinancePeriod(all?'all':ym);setFinanceView(v);setTab('expenses')}
    if(q.tipo==='ganhos_mes'){
      const t=financeTotals(incomes,expenses,all?'all':ym)
      return {text:t.income>0?`${periodName} você ganhou ${money(t.income)} em ${plural(t.incomeCount,'entrada','entradas')}.`:`${periodName} ainda não há entradas registradas.`,go:goFinance('entradas'),goLabel:'Ver entradas'}
    }
    if(q.tipo==='saldo_mes'){
      const t=financeTotals(incomes,expenses,all?'all':ym)
      if(!t.income&&!t.expense)return {text:`${periodName} ainda não há entradas nem saídas registradas.`}
      return {text:`${periodName} entrou ${money(t.income)} e saiu ${money(t.expense)}. ${t.balance>=0?`Sobrou ${money(t.balance)}.`:`Faltou ${money(-t.balance)}: você gastou mais do que ganhou.`}`,go:goFinance('resumo'),goLabel:'Ver resumo'}
    }
    if(q.tipo==='ganhos_categoria'){
      const by:Record<string,number>={}
      for(const i of incomes.filter(i=>inPeriod(i.income_date)))by[i.category||'Outros']=(by[i.category||'Outros']||0)+Number(i.amount)
      const top=Object.entries(by).sort((a,b)=>b[1]-a[1])
      if(!top.length)return {text:`${periodName} ainda não há entradas registradas.`}
      return {text:`${periodName} a maior parte do seu dinheiro veio de ${top[0][0]}: ${money(top[0][1])}.${top[1]?` Depois vem ${top[1][0]}, com ${money(top[1][1])}.`:''}`,go:goFinance('resumo'),goLabel:'Ver resumo'}
    }
    if(q.tipo==='empresa_resumo'){
      const b=businesses.find(x=>x.id===q.empresa_id)
      if(!b)return {text:q.empresa_nome?`Não achei a empresa ${q.empresa_nome}.`:'De qual empresa você quer saber?'}
      const t=financeTotals(incomes,expenses,all?'all':ym,b.id)
      return {text:`${periodName} ${b.name} faturou ${money(t.income)} e teve ${money(t.expense)} de custos. ${t.balance>=0?`Lucro de ${money(t.balance)}.`:`Prejuízo de ${money(-t.balance)}.`}`,go:goFinance('empresas'),goLabel:'Ver empresas'}
    }
    if(q.tipo==='emprestado'){
      const list=activeLoans.filter(r=>!q.mes||inPeriod(r.start_date))
      const total=list.reduce((a,r)=>a+Number(r.principal),0)
      return {text:total>0?`${q.mes&&!all?`${periodName} você`:'Você já'} emprestou ${money(total)} em ${plural(list.length,'empréstimo','empréstimos')}.`:'Nenhum empréstimo nesse período.',go:()=>{close();setTab('receivables');setLoanFilter('all');setQuery('')},goLabel:'Ver valores'}
    }
    if(q.tipo==='pessoas'){
      return {text:people.length?`Você tem ${plural(people.length,'pessoa cadastrada','pessoas cadastradas')}, e ${plural(debtors.length,'delas te deve','delas te devem')} no momento.`:'Você ainda não cadastrou ninguém.',go:()=>{close();setTab('people')},goLabel:'Ver pessoas'}
    }
    const rec=payments.filter(p=>p.payment_date.slice(0,7)===ym).reduce((a,p)=>a+Number(p.amount),0)
    const exp=expenses.filter(e=>e.expense_date.slice(0,7)===ym).reduce((a,e)=>a+Number(e.amount),0)
    const lent=activeLoans.filter(r=>(r.start_date||'').slice(0,7)===ym).reduce((a,r)=>a+Number(r.principal),0)
    const ft=financeTotals(incomes,expenses,ym)
    if(financeReady&&(ft.income>0||ft.expense>0))return {text:`${monthLabel(ym)}: entrou ${money(ft.income)}, saiu ${money(ft.expense)} e ${ft.balance>=0?`sobrou ${money(ft.balance)}`:`faltou ${money(-ft.balance)}`}. Nos empréstimos você recebeu ${money(rec)} e emprestou ${money(lent)}.`,go:goFinance('resumo'),goLabel:'Ver resumo'}
    return {text:`${monthLabel(ym)}: você recebeu ${money(rec)}, gastou ${money(exp)} e emprestou ${money(lent)}.`,go:()=>{close();setPeriod(ym);setTab('reports')},goLabel:'Abrir relatório'}
  }
  function voiceReport(mes:string){setPeriod(mes==='all'||/^\d{4}-\d{2}$/.test(mes)?mes:today().slice(0,7));setTab('reports');setShowAssistant(false);setNotice('Abrindo o relatório.')}
  const nav=[{id:'overview' as Tab,label:'Visão geral',short:'Início',icon:Home},{id:'people' as Tab,label:'Pessoas',short:'Pessoas',icon:Users},{id:'receivables' as Tab,label:'Empréstimos',short:'Empréstimos',icon:Layers},{id:'expenses' as Tab,label:'Finanças',short:'Finanças',icon:PiggyBank},{id:'reports' as Tab,label:'Relatórios',short:'Relatórios',icon:BarChart3},{id:'settings' as Tab,label:'Configurações',short:'Ajustes',icon:Settings}]
  const title=nav.find(n=>n.id===tab)?.label||'Visão geral'
  if(loading)return <div className="loading">NEXUS <span>FINANCE</span><small>Preparando seu painel...</small></div>
  if(!session)return <main className="auth-shell"><div className="auth-card"><div className="brand-mark">N</div><div className="eyebrow">NEXUS WORKS DIGITAL</div><h1>NEXUS <span>FINANCE</span></h1><p className="muted">Seu dinheiro organizado. Seus registros sob controle.</p>{!isSupabaseConfigured?<div className="alert">Conecte o Supabase configurando as variáveis VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY.</div>:null}<button type="button" className="google-button" onClick={signInWithGoogle} disabled={!isSupabaseConfigured}><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>Continuar com Google</button><div className="auth-divider"><span>ou com e-mail</span></div><form onSubmit={authSubmit} className="form-stack"><label>E-mail<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="voce@email.com"/></label><label>Senha<input type="password" value={password} onChange={e=>setPassword(e.target.value)} minLength={6} required placeholder="Mínimo de 6 caracteres"/></label>{authError&&<div className="alert">{authError}</div>}<button className="primary wide" disabled={!isSupabaseConfigured}>{authMode==='login'?'Entrar na minha conta':'Criar conta'}</button></form><button className="text-button" onClick={()=>{setAuthMode(authMode==='login'?'signup':'login');setAuthError('')}}>{authMode==='login'?'Ainda não tem conta? Criar cadastro':'Já tem conta? Fazer login'}</button><div className="secure-note">Acesso privado e dados protegidos por usuário.</div></div></main>
  const displayName=(session.user.user_metadata?.full_name||session.user.user_metadata?.name||session.user.email?.split('@')[0]||'Você') as string
  const firstName=displayName.split(' ')[0]
  const userInitials=displayName.split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0]).join('').toUpperCase()
  const go=(t:Tab)=>{setTab(t);setQuery('');setShowMore(false)}
  return <div className="app-shell"><aside className="sidebar"><div className="brand"><NexusMark size={46}/><div><b>NEXUS</b><span>FINANCE</span></div></div><nav>{nav.map(n=><button key={n.id} className={tab===n.id?'nav-item active':'nav-item'} onClick={()=>go(n.id)}><n.icon size={22}/><span className="nav-label">{n.label}</span></button>)}</nav><div className="side-bottom"><button className="profile-card" onClick={()=>go('settings')}><span className="avatar">{userInitials}</span><span className="profile-text"><b>{displayName}</b><small>Minha conta</small></span><ChevronRight size={18}/></button></div></aside>
  <nav className="mobile-nav">{nav.slice(0,4).map(n=><button key={n.id} className={tab===n.id?'active':''} onClick={()=>go(n.id)}><n.icon size={22}/><span>{n.short}</span></button>)}<button className={tab==='reports'||tab==='settings'||showMore?'active':''} onClick={()=>setShowMore(true)}><MoreHorizontal size={22}/><span>Mais</span></button></nav>
  <main className="main"><header className={'topbar'+(tab==='overview'?' is-home':'')}><div className="topbar-brand"><NexusMark size={34}/><b>NEXUS</b><span>FINANCE</span></div><div className="topbar-title"><div className="eyebrow">Painel Financeiro</div><h2>{title}</h2></div><div className="top-actions"><button className="date-pill" onClick={()=>setShowAlerts(true)} aria-label="Ver vencimentos"><CalendarDays size={18}/><span>{new Date().toLocaleDateString('pt-BR',{day:'numeric',month:'short',year:'numeric'})}</span><ChevronDown size={16}/></button><button className="icon-button" onClick={()=>{setGlobalQuery('');setShowSearch(true)}} aria-label="Buscar"><Search size={20}/></button><button className="icon-button bell" onClick={()=>setShowAlerts(true)} aria-label="Vencimentos"><Bell size={20}/>{alertCount>0&&<span className="badge">{alertCount}</span>}</button></div></header>
  {notice&&<div className="toast" onClick={()=>setNotice('')}>{notice}<X size={15}/></div>}
  {tab==='overview'&&(()=>{const ym=today().slice(0,7);const monthIn=payments.filter(x=>x.payment_date.slice(0,7)===ym).reduce((a,x)=>a+Number(x.amount),0)+(financeReady?financeTotals(incomes,expenses,ym).income:0);const monthOut=expenses.filter(e=>e.expense_date.slice(0,7)===ym).reduce((a,e)=>a+Number(e.amount),0)
    const loansRows=receivables.slice(0,5).map(r=>{const b=balanceOf(r);const t=loanTerms(r);const d=nextDue(r);return {id:r.id,name:personNameOf(r.person_id),title:r.title,due:b.outstanding===0?'—':b.overdue>0?'Vencido':d?dateBR(d):'Sem data',value:Number(r.principal),extra:t.enabled||b.lateFee>0?Math.round((b.interest+b.lateFee)*100)/100:null,late:b.overdue>0,paid:b.outstanding===0}})
    const limit=addDaysIso(today(),7)
    const pend=[...lateLoans.map(r=>{const b=balanceOf(r);const t=loanTerms(r);return {id:r.id,name:personNameOf(r.person_id),title:r.title,reason:installmentCount(r)?'Parcela em atraso':t.enabled&&t.mode!=='fixed'?'Juros em atraso':'Valor em atraso',amount:Math.round((b.overdue+b.lateFeeOutstanding)*100)/100,late:true}}),
      ...activeLoans.filter(r=>{const b=balanceOf(r);const d=nextDue(r);return b.outstanding>0&&b.overdue<=0&&!!d&&d<=limit}).map(r=>{const b=balanceOf(r);const t=loanTerms(r);const d=nextDue(r)!;const inst=usesCalc(r)?installments.find(i=>i.receivable_id===r.id&&i.due_date===d):undefined;const amt=inst?Number(inst.amount_due):t.enabled&&t.mode!=='fixed'?Math.round(b.principalOutstanding*Number(t.rate))/100:b.outstanding;return {id:r.id,name:personNameOf(r.person_id),title:r.title,reason:d===today()?'Vence hoje':`Vence ${dateBR(d)}`,amount:amt,late:false}})]
    return <Overview firstName={firstName} money={money} toReceive={totalOpen} received={totalReceived} expenses={totalExpenses} peopleCount={people.length} monthIn={monthIn} monthOut={monthOut} loans={loansRows} pendings={pend} onNewPerson={()=>openPerson()} onNewLoan={openLoan} onNewExpense={()=>openExpense()} onRegisterPayment={()=>{const open=activeLoans.filter(r=>balanceOf(r).outstanding>0);if(open.length===1)openPayment(open[0]);else if(open.length===0)setNotice('Nenhum empréstimo com saldo pendente.');else setShowPayPicker(true)}} onOpenLoan={id=>setDetailId(id)} onSeeLoans={()=>go('receivables')} onSeePendings={()=>setShowAlerts(true)}/>})()}
  {tab==='people'&&<section className="panel page-panel"><div className="panel-head"><div><h3>Pessoas</h3><p>Contatos relacionados aos seus registros</p></div><button className="primary" onClick={()=>openPerson()}><Plus size={17}/> Nova pessoa</button></div><div className="search"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar pessoa..."/></div><div className="people-grid">{filteredPeople.map(p=><div className="person-card" key={p.id}><div className="avatar large">{p.full_name[0]?.toUpperCase()}</div><div className="person-info"><b>{p.full_name}</b><small>{p.phone||'Sem telefone'}</small><small>{receivables.filter(r=>r.person_id===p.id).length} registro(s){(()=>{const o=activeLoans.filter(r=>r.person_id===p.id).reduce((a,r)=>a+balanceOf(r).outstanding,0);return o>0?' · deve '+money(o):''})()}</small></div><div className="row-actions"><button className="icon-mini" aria-label={'Editar '+p.full_name} onClick={()=>openPerson(p)}><Pencil size={14}/></button><button className="icon-mini danger" aria-label={'Excluir '+p.full_name} onClick={()=>deletePerson(p)}><Trash2 size={14}/></button></div></div>)}{filteredPeople.length===0&&<Empty text={query?'Nenhuma pessoa encontrada.':'Nenhuma pessoa cadastrada ainda.'}/>}</div></section>}
  {tab==='receivables'&&<section className="panel page-panel"><div className="panel-head"><div><h3>Empréstimos</h3><p>Quanto cada pessoa pegou, juros e quanto falta receber</p></div><button className="primary" onClick={openLoan}><Plus size={17}/> Novo registro</button></div><div className="filter-row"><div className="search"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar por pessoa ou descrição..."/></div><div className="chips">{([['all','Todos'],['pending','Pendentes'],['late','Atrasados'],['paid','Quitados']] as const).map(([id,label])=><button key={id} className={loanFilter===id?'chip active':'chip'} onClick={()=>setLoanFilter(id)}>{label}</button>)}</div></div><LoanTable rows={filteredLoans} people={people} balanceOf={balanceOf} installmentCount={installmentCount} dueOf={nextDue} onPay={openPayment} onOpen={r=>setDetailId(r.id)}/></section>}
  {tab==='expenses'&&<Finance supabase={supabase!} userId={session.user.id} ready={financeReady} incomes={incomes} expenses={expenses} businesses={businesses} today={today()} period={financePeriod} periodOptions={lastMonths(12,today())} onPeriod={setFinancePeriod} view={financeView} onView={setFinanceView} money={money} dateBR={dateBR} monthLabel={monthLabel} reload={loadData} notify={setNotice} onNewExpense={()=>openExpense()} onEditExpense={e=>openExpense(e as Expense)} onDeleteExpense={e=>deleteExpense(e as Expense)}/>}
  {tab==='reports'&&<section className="page-panel reports"><div className="panel report-head"><div><h3>Relatórios</h3><p>Resumo do período e exportação para planilha (CSV)</p></div><select className="period" value={period} onChange={e=>setPeriod(e.target.value)} aria-label="Período"><option value="all">Todo o período</option>{lastMonths(12,today()).map(m=><option key={m} value={m}>{monthLabel(m)}</option>)}</select></div>
  <section className="stats-grid"><Stat icon={ArrowDownLeft} label="Recebido" value={money(periodReceived)} tone="green" detail="Pagamentos no período"/><Stat icon={ArrowUpRight} label="Despesas" value={money(periodExpenseTotal)} tone="orange" detail={periodExpenses.length+' lançamento(s)'}/><Stat icon={TrendingUp} label="Resultado" value={money(periodReceived-periodExpenseTotal)} tone={periodReceived-periodExpenseTotal>=0?'blue':'orange'} detail="Recebido menos despesas"/><Stat icon={CircleDollarSign} label="Emprestado" value={money(periodLent)} tone="purple" detail="Novos registros no período"/></section>
  <section className="content-grid"><div className="panel"><div className="panel-head"><div><h3>Saldo por pessoa</h3><p>Situação atual de cada contato</p></div></div><div className="table-wrap"><table><thead><tr><th>Pessoa</th><th>Emprestado</th><th>Recebido</th><th>Pendente</th></tr></thead><tbody>{byPerson.map(x=><tr key={x.p.id}><td><b>{x.p.full_name}</b>{x.late&&<span className="status late inline">Atrasado</span>}</td><td>{money(x.lent)}</td><td className="amount positive">{money(x.received)}</td><td className="amount">{money(x.open)}</td></tr>)}</tbody></table>{byPerson.length===0&&<Empty text="Nenhum valor emprestado ainda."/>}</div></div>
  <div className="panel"><h3 className="side-title">Despesas por categoria</h3>{byCategory.length===0?<Empty text="Sem despesas no período."/>:<div className="bars">{byCategory.map(x=><div className="bar-row" key={x.c}><div className="bar-top"><span>{x.c}</span><b>{money(x.v)}</b></div><div className="bar"><span style={{width:(x.v/maxCategory*100)+'%'}}/></div></div>)}</div>}<h3 className="side-title spaced">Exportar para planilha</h3><div className="export-list"><button onClick={exportLoans}><Download size={15}/> Todos os registros</button><button onClick={exportPayments}><Download size={15}/> Recebimentos do período</button><button onClick={exportExpenses}><Download size={15}/> Despesas do período</button></div></div></section></section>}
  {tab==='settings'&&<section className="panel page-panel"><div className="panel-head"><div><h3>Configurações</h3><p>Preferências e segurança da conta</p></div><button className="secondary-button" onClick={()=>supabase?.auth.signOut()}><LogOut size={16}/> Sair da conta</button></div><div className="setting-row"><div className="setting-icon"><Settings/></div><div><b>Conta conectada</b><small>{session.user.email}</small></div><span className="status-ok"><Check size={14}/> Protegida</span></div><div className="setting-row"><div className="setting-icon"><Activity/></div><div><b>Banco de dados</b><small>Supabase PostgreSQL com políticas de acesso por usuário</small></div><span className="status-ok">Conectado</span></div><div className="settings-section"><div className="section-title"><BadgePercent size={17}/><div><b>Sugestão para novos empréstimos</b><small>Em cada empréstimo você escolhe se terá juros, parcelas e cobrança por atraso. Aqui fica só o que vem pré-selecionado. Alterar não modifica empréstimos já cadastrados.</small></div></div>{settingsReady?<><PlanChoice value={settingsToPlan(settingsDraft)} onChange={p=>setSettingsDraft(planToSettings(p))} idPrefix="settings"/><button className="primary" onClick={()=>saveSettings(settingsDraft)}><Check size={16}/> Salvar sugestão</button></>:<div className="alert">As configurações de juros ainda não estão disponíveis no banco. Execute a migração <b>supabase/migrations/20261130120000_interest_settings.sql</b> no SQL Editor do Supabase.</div>}</div><div className="setting-row"><div className="setting-icon"><FileText/></div><div><b>Regras financeiras</b><small>As taxas são registradas por operação. Confira os termos aplicáveis antes de utilizá-las.</small></div></div><button className="danger-button" onClick={()=>supabase?.auth.signOut()}><LogOut size={17}/> Encerrar sessão</button></section>}
  <footer>© 2026 NEXUS WORKS DIGITAL <span>Organização financeira simplificada.</span></footer></main>
  {showPayPicker&&<Modal title="Registrar pagamento" onClose={()=>setShowPayPicker(false)}><p className="modal-intro">De qual empréstimo é o pagamento?</p><div className="pick-list">{[...lateLoans,...activeLoans.filter(r=>balanceOf(r).outstanding>0&&balanceOf(r).overdue<=0)].map(r=>{const b=balanceOf(r);return <button key={r.id} onClick={()=>{setShowPayPicker(false);openPayment(r)}}><span className="ov-avatar">{personNameOf(r.person_id).split(' ').slice(0,2).map(w=>w[0]).join('').toUpperCase()}</span><span className="pick-main"><b>{personNameOf(r.person_id)}</b><small>{r.title}</small></span><span className="pick-side"><b className={b.overdue>0?'neg':''}>{money(b.outstanding)}</b><small>{b.overdue>0?'em atraso':'falta receber'}</small></span><ChevronRight size={16}/></button>})}</div></Modal>}
  {showMore&&<div className="sheet-backdrop" onClick={()=>setShowMore(false)}><div className="sheet" onClick={e=>e.stopPropagation()}><div className="sheet-handle"/><button onClick={()=>go('reports')}><BarChart3 size={20}/> Relatórios</button><button onClick={()=>go('settings')}><Settings size={20}/> Configurações</button><button onClick={()=>{setShowMore(false);setShowAlerts(true)}}><Bell size={20}/> Vencimentos</button><button className="danger" onClick={()=>supabase?.auth.signOut()}><LogOut size={20}/> Sair da conta</button></div></div>}
  {showSearch&&(()=>{const q=globalQuery.trim().toLowerCase();const ps=q?people.filter(p=>p.full_name.toLowerCase().includes(q)).slice(0,5):[];const ls=q?receivables.filter(r=>`${r.title} ${personNameOf(r.person_id)}`.toLowerCase().includes(q)).slice(0,6):[];return <Modal title="Buscar" onClose={()=>setShowSearch(false)}><div className="search"><Search size={17}/><input autoFocus value={globalQuery} onChange={e=>setGlobalQuery(e.target.value)} placeholder="Pessoa ou empréstimo..."/></div><div className="pick-list">{ps.map(p=><button key={p.id} onClick={()=>{setShowSearch(false);setTab('people');setQuery(p.full_name)}}><span className="ov-avatar">{p.full_name.split(' ').slice(0,2).map(w=>w[0]).join('').toUpperCase()}</span><span className="pick-main"><b>{p.full_name}</b><small>Pessoa</small></span><ChevronRight size={16}/></button>)}{ls.map(r=><button key={r.id} onClick={()=>{setShowSearch(false);setDetailId(r.id)}}><span className="ov-avatar"><Layers size={15}/></span><span className="pick-main"><b>{r.title}</b><small>{personNameOf(r.person_id)} · falta {money(balanceOf(r).outstanding)}</small></span><ChevronRight size={16}/></button>)}{q&&!ps.length&&!ls.length&&<Empty text="Nada encontrado."/>}</div></Modal>})()}
  <button className="voice-fab" onClick={()=>setShowAssistant(true)} aria-label="Assistente de voz"><Mic size={22}/><span>Falar</span></button>
  {showAssistant&&<Modal title="Assessor NEXUS" onClose={()=>setShowAssistant(false)}><Assistant people={people} openLoans={activeLoans.filter(r=>balanceOf(r).outstanding>0).map(r=>({id:r.id,person_id:r.person_id,title:r.title,outstanding:balanceOf(r).outstanding}))} categories={CATEGORIES} incomeCategories={INCOME_CATEGORIES} businesses={financeReady?businesses:[]} onCreateIncome={createIncome} onCreateBusiness={createBusiness} today={today()} basePlan={settingsToPlan(settings)} money={money} ask={import.meta.env.VITE_ASSISTANT_AI==='on'?askAssistant:undefined} answer={voiceAnswer} onReport={voiceReport} onNavigate={t=>{if(t==='finance'||t==='incomes'||t==='businesses'||t==='expenses'){setFinanceView(t==='incomes'?'entradas':t==='businesses'?'empresas':t==='expenses'?'saidas':'resumo');setTab('expenses')}else setTab(t);setShowAssistant(false)}} onCreatePerson={createPerson} onCreateLoan={createLoan} onCreatePayment={createPayment} onCreateExpense={createExpense}/></Modal>}
  {detail&&(()=>{const b=balanceOf(detail);const t=loanTerms(detail);const lf=describeLateFee(loanLateFee(detail));const pays=payments.filter(p=>p.receivable_id===detail.id);const insts=usesCalc(detail)?installments.filter(i=>i.receivable_id===detail.id):[];const st=b.outstanding<=0?'paid':b.overdue>0?'late':b.paid>0?'partial':'open';return <Modal title={detail.title} onClose={()=>setDetailId(null)}><div className="detail-head"><b>{personNameOf(detail.person_id)}</b><span className={'status '+st}>{statusLabel(b)}{b.overdue>0&&b.daysLate?` há ${b.daysLate} dia(s)`:''}</span></div><div className="detail-grid"><div><span>Emprestado</span><b>{money(Number(detail.principal))}</b></div><div><span>Recebido</span><b className="positive">{money(b.paid)}</b></div>{(t.enabled||b.lateFee>0)&&<><div><span>Juros gerados</span><b>{money(b.interest)}</b></div><div><span>Atraso gerado</span><b className={b.lateFee>0?'late':''}>{money(b.lateFee)}</b></div></>}<div><span>Data do empréstimo</span><b>{dateBR(detail.start_date)}</b></div><div><span>Vencimento</span><b>{insts.length?insts.length+' parcelas':dateBR(detail.due_date)}</b></div><div className="full"><span>Falta receber</span><b className="big">{money(b.outstanding)}</b><small>{describeTerms(t,Number(detail.monthly_interest_rate))}{lf?' · '+lf:''}</small></div></div>
  {insts.length>0&&<><h4 className="detail-title">Parcelas</h4><div className="pay-list">{insts.map(i=><div key={i.id} className="pay-row"><div><b>{i.installment_number}ª · {money(Number(i.amount_due))}</b><small>vence {dateBR(i.due_date)}</small></div>{i.due_date<today()&&b.overdue>0?<span className="status late">Vencida</span>:null}</div>)}</div></>}
  <h4 className="detail-title">Recebimentos</h4>{pays.length===0?<Empty text="Nenhum recebimento lançado."/>:<div className="pay-list">{pays.map(p=><div key={p.id} className="pay-row"><div><b>{money(Number(p.amount))}</b><small>{dateBR(p.payment_date)}{p.notes?' · '+p.notes:''}</small></div><button className="icon-mini danger" aria-label="Excluir recebimento" onClick={()=>deletePayment(p)}><Trash2 size={14}/></button></div>)}</div>}
  <div className="detail-actions">{b.outstanding>0&&<button className="primary" onClick={()=>openPayment(detail)}><Plus size={15}/> Receber</button>}<button className="secondary-button" onClick={()=>setLoanEdit({id:detail.id,person_id:detail.person_id,title:detail.title,due_date:detail.due_date||'',hasInstallments:insts.length>0})}><Pencil size={15}/> Editar</button><button className="secondary-button danger" onClick={()=>deleteLoan(detail)}><Trash2 size={15}/> Excluir</button></div></Modal>})()}
  {showAlerts&&<Modal title="Vencimentos" onClose={()=>setShowAlerts(false)}>{alertCount===0?<Empty text="Nada atrasado ou vencendo nos próximos 7 dias. Você está em dia!"/>:<div className="pay-list">{[...lateLoans,...dueSoon].map(r=>{const b=balanceOf(r);const late=b.overdue>0;return <button key={r.id} className="pay-row clickable" onClick={()=>{setShowAlerts(false);setDetailId(r.id)}}><div><b>{personNameOf(r.person_id)} · {money(late?b.overdue:b.outstanding)}</b><small>{r.title} · {late?`atrasado${b.daysLate?` há ${b.daysLate} dia(s)`:''}`:'vence em '+dateBR(nextDue(r))}</small></div><span className={'status '+(late?'late':'open')}>{late?'Atrasado':'Em breve'}</span></button>})}</div>}</Modal>}
  {loanEdit&&<Modal title="Editar registro" onClose={()=>setLoanEdit(null)}><form onSubmit={saveLoanEdit} className="form-stack"><label>Pessoa<select value={loanEdit.person_id} onChange={e=>setLoanEdit({...loanEdit,person_id:e.target.value})} required>{people.map(p=><option value={p.id} key={p.id}>{p.full_name}</option>)}</select></label><label>Descrição<input value={loanEdit.title} onChange={e=>setLoanEdit({...loanEdit,title:e.target.value})} required/></label>{!loanEdit.hasInstallments&&<label>Vencimento<input type="date" value={loanEdit.due_date} onChange={e=>setLoanEdit({...loanEdit,due_date:e.target.value})}/></label>}<small className="hint">Valor, juros e parcelas ficam como foram combinados. Para mudar essas condições, exclua o registro e cadastre de novo.</small><button className="primary wide" disabled={busy}>Salvar alterações</button></form></Modal>}
  {showPerson&&<Modal title={editPersonId?'Editar pessoa':'Cadastrar pessoa'} onClose={()=>{setShowPerson(false);setEditPersonId(null)}}><form onSubmit={addPerson} className="form-stack"><label>Nome completo<input value={personName} onChange={e=>setPersonName(e.target.value)} required placeholder="Nome da pessoa"/></label><label>Telefone (opcional)<input value={personPhone} onChange={e=>setPersonPhone(e.target.value)} placeholder="(00) 00000-0000" inputMode="tel"/></label><button className="primary wide">{editPersonId?'Salvar alterações':'Salvar pessoa'}</button></form></Modal>}
  {showLoan&&<Modal title="Registrar valor emprestado" onClose={()=>setShowLoan(false)}><form onSubmit={addLoan} className="form-stack"><label>Pessoa<select value={loanPerson} onChange={e=>setLoanPerson(e.target.value)} required><option value="">Selecione uma pessoa</option>{people.map(p=><option value={p.id} key={p.id}>{p.full_name}</option>)}</select>{people.length===0&&<small>Cadastre uma pessoa antes de continuar.</small>}</label><label>Descrição<input value={loanTitle} onChange={e=>setLoanTitle(e.target.value)} required placeholder="Ex.: Empréstimo pessoal"/></label><label>Valor emprestado (R$)<input type="number" min="0.01" step="0.01" value={loanAmount} onChange={e=>setLoanAmount(e.target.value)} required placeholder="0,00"/></label><label>Data do empréstimo<input type="date" value={loanStart} onChange={e=>setLoanStart(e.target.value)} required/></label><PlanChoice value={loanPlan} onChange={setLoanPlan} amount={Number(loanAmount)} idPrefix="loan" withInstallments/><label>{loanPlan.installments?'Vencimento da 1ª parcela':planOf(loanPlan.terms)==='interest_only'?'Data para devolver o valor (opcional)':'Data de vencimento (opcional)'}<input type="date" value={loanDue} onChange={e=>setLoanDue(e.target.value)}/>{planOf(loanPlan.terms)==='interest_only'&&<small>Os juros vencem todo mês no mesmo dia do empréstimo.</small>}{loanPlan.installments?<small>Se ficar em branco, a 1ª parcela vence 1 mês após o empréstimo.</small>:null}</label><button className="primary wide" disabled={people.length===0}>Salvar registro</button></form></Modal>}
  {showExpense&&<Modal title={editExpenseId?'Editar saída':'Registrar saída'} onClose={()=>{setShowExpense(false);setEditExpenseId(null)}}><form onSubmit={addExpense} className="form-stack"><label>Descrição<input value={expenseName} onChange={e=>setExpenseName(e.target.value)} required placeholder="Ex.: Conta de energia"/></label><label>Valor (R$)<input type="number" min="0.01" step="0.01" value={expenseAmount} onChange={e=>setExpenseAmount(e.target.value)} required placeholder="0,00"/></label><label>Data<input type="date" value={expenseDate} onChange={e=>setExpenseDate(e.target.value)} required/></label><label>Categoria<select value={expenseCategory} onChange={e=>setExpenseCategory(e.target.value)}>{CATEGORIES.map(c=><option key={c}>{c}</option>)}</select></label>{financeReady&&<label>De quem é o gasto<select value={expenseBusiness} onChange={e=>setExpenseBusiness(e.target.value)}><option value="">Pessoal</option>{businesses.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}<button className="primary wide" disabled={busy}>{editExpenseId?'Salvar alterações':'Salvar saída'}</button></form></Modal>}
  {showPayment&&<Modal title="Registrar recebimento" onClose={()=>setShowPayment(null)}><div className="payment-summary"><span>Saldo pendente</span><b>{money(outstanding(showPayment))}</b></div>{(()=>{const b=balanceOf(showPayment);const t=loanTerms(showPayment);const lf=describeLateFee(loanLateFee(showPayment));return <div className="loan-breakdown"><div><span>Condição</span><b className={t.enabled?'on':''}>{describeTerms(t,Number(showPayment.monthly_interest_rate))}{installmentCount(showPayment)?` · ${installmentCount(showPayment)}x`:''}</b></div>{lf&&<div><span>Atraso</span><b>{lf}</b></div>}<div><span>Valor emprestado em aberto</span><b>{money(b.principalOutstanding)}</b></div>{t.enabled&&<div><span>Juros em aberto</span><b>{money(b.interestOutstanding)}</b></div>}{b.lateFee>0&&<div><span>Atraso em aberto</span><b className="late">{money(b.lateFeeOutstanding)}</b></div>}{b.overdue>0&&<div><span>Vencido{b.daysLate?` há ${b.daysLate} dia(s)`:''}</span><b className="late">{money(b.overdue)}</b></div>}<div><span>Já recebido</span><b>{money(b.paid)}</b></div><small className="breakdown-note">O pagamento quita primeiro o atraso, depois os juros e por último o valor emprestado.</small></div>})()}<form onSubmit={addPayment} className="form-stack"><label>Valor recebido (R$)<input type="number" min="0.01" max={outstanding(showPayment)} step="0.01" inputMode="decimal" value={paymentAmount} onChange={e=>setPaymentAmount(e.target.value)} required placeholder="0,00"/></label><button type="button" className="text-button left" onClick={()=>setPaymentAmount(String(outstanding(showPayment)))}>Quitar tudo ({money(outstanding(showPayment))})</button><label>Data do recebimento<input type="date" value={paymentDate} max={today()} onChange={e=>setPaymentDate(e.target.value)} required/></label><label>Observação (opcional)<input value={paymentNotes} onChange={e=>setPaymentNotes(e.target.value)} placeholder="Ex.: Pix, dinheiro..."/></label><button className="primary wide">Confirmar recebimento</button></form></Modal>}
  </div>
}
function Stat({icon:Icon,label,value,tone,detail}:any){return <div className="stat-card"><div className={'stat-icon '+tone}><Icon size={19}/></div><span>{label}</span><strong>{value}</strong><small>{detail}</small></div>}
function LoanTable({rows,people,balanceOf,installmentCount,dueOf,onPay,onOpen}:{rows:Receivable[];people:Person[];balanceOf:(r:Receivable)=>LoanBalance;installmentCount:(r:Receivable)=>number;dueOf:(r:Receivable)=>string|undefined;onPay:(r:Receivable)=>void;onOpen:(r:Receivable)=>void}){
 const nameOf=(r:Receivable)=>people.find(p=>p.id===r.person_id)?.full_name||'Pessoa'
 const statusOf=(b:LoanBalance)=>({cls:b.outstanding===0?'paid':b.overdue>0?'late':b.paid>0?'partial':'open',label:b.outstanding===0?'Quitado':b.overdue>0?'Atrasado'+(b.daysLate?` ${b.daysLate}d`:''):b.paid>0?'Parcial':'Em aberto'})
 const dueCell=(r:Receivable,b:LoanBalance)=>b.outstanding===0?'—':b.overdue>0?<span className="late">Vencido</span>:dueOf(r)?dateBR(dueOf(r)):'Sem data'
 const terms=(r:Receivable)=>{const t=loanTerms(r);return <small className="subline"><span className={'interest-tag '+(t.enabled?'on':'off')}>{describeTerms(t,Number(r.monthly_interest_rate))}{installmentCount(r)?` · ${installmentCount(r)}x`:''}</span>{loanLateFee(r).enabled&&<span className="interest-tag off"> · {describeLateFee(loanLateFee(r))}</span>}</small>}
 return <><div className="table-wrap loan-table"><table><thead><tr><th>Pessoa</th><th>Descrição</th><th>Próx. vencimento</th><th>Emprestado</th><th>Juros/atraso</th><th>Recebido</th><th>Pendente</th><th>Status</th><th></th></tr></thead><tbody>{rows.map(r=>{const b=balanceOf(r);const t=loanTerms(r);const st=statusOf(b);return <tr key={r.id} className="clickable" onClick={()=>onOpen(r)}><td><b>{nameOf(r)}</b></td><td>{r.title}{terms(r)}</td><td>{dueCell(r,b)}</td><td>{money(Number(r.principal))}</td><td className="amount">{t.enabled||b.lateFee>0?money(b.interest+b.lateFee):'—'}{b.lateFee>0&&<small className="subline late">{money(b.lateFee)} de atraso</small>}</td><td className="amount positive">{money(b.paid)}</td><td className="amount">{money(b.outstanding)}</td><td><span className={'status '+st.cls}>{st.label}</span></td><td>{b.outstanding>0&&<button className="small-action" onClick={e=>{e.stopPropagation();onPay(r)}}>Receber</button>}</td></tr>})}</tbody></table>{rows.length===0&&<Empty text="Nenhum registro encontrado."/>}</div>
 <div className="loan-cards">{rows.map(r=>{const b=balanceOf(r);const st=statusOf(b);return <div key={r.id} className="loan-card" role="button" tabIndex={0} onClick={()=>onOpen(r)}><div className="loan-card-top"><div><b>{nameOf(r)}</b><span>{r.title}</span></div><span className={'status '+st.cls}>{st.label}</span></div>{terms(r)}<div className="loan-card-nums"><div><span>Pendente</span><b>{money(b.outstanding)}</b></div><div><span>Recebido</span><b className="positive">{money(b.paid)}</b></div><div><span>Próx. venc.</span><b>{dueCell(r,b)}</b></div></div>{b.outstanding>0&&<button className="small-action wide" onClick={e=>{e.stopPropagation();onPay(r)}}>Receber</button>}</div>})}{rows.length===0&&<Empty text="Nenhum registro encontrado."/>}</div></>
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
