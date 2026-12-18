// Assessor do NEXUS FINANCE.
// Ouve (ou recebe digitado) um pedido, entende com o "cérebro" local (src/lib/brain.ts,
// gratuito e sem internet), conversa quando falta algo, mostra um cartão editável e só
// grava depois que a pessoa toca em "Confirmar". A IA paga (Edge Function) é opcional e
// só é consultada quando o cérebro local não entende.
import { useEffect, useRef, useState } from 'react'
import { Check, Mic, MicOff, Send, Volume2, VolumeX } from 'lucide-react'
import { paymentAmount, planFromVoice, resolveLoan, resolvePerson, validDate } from './lib/assistant'
import type { AssistantAction, LoanPlanLike, Pending, Screen, VoiceQuery } from './lib/assistant'
import { think } from './lib/brain'
import { describeLateFee, describeTerms, interestPreview } from './lib/interest'

type PersonLite = { id: string; full_name: string }
type LoanLite = { id: string; person_id: string; title: string; outstanding: number }
type LoanDraft = { personId: string; newName: string; title: string; amount: string; start: string; due: string; plan: LoanPlanLike }
type PayDraft = { personId: string; loanId: string; amount: string; date: string; notes: string }
type ExpenseDraft = { description: string; amount: string; category: string; date: string; business: string }
type IncomeDraft = { description: string; amount: string; category: string; date: string; business: string }
type BusinessDraft = { name: string; kind: string }
type PersonDraft = { name: string; phone: string }
type Draft =
  | { kind: 'loan'; d: LoanDraft }
  | { kind: 'payment'; d: PayDraft }
  | { kind: 'expense'; d: ExpenseDraft }
  | { kind: 'person'; d: PersonDraft }
  | { kind: 'income'; d: IncomeDraft }
  | { kind: 'business'; d: BusinessDraft }
  | { kind: 'answer'; text: string; go?: () => void; goLabel?: string; suggestions?: string[] }
  | { kind: 'message'; text: string; suggestions?: string[] }
  | { kind: 'done'; text: string; suggestions?: string[] }

export type AssistantProps = {
  people: PersonLite[]
  openLoans: LoanLite[]
  categories: string[]
  incomeCategories: string[]
  businesses: { id: string; name: string }[]
  today: string
  basePlan: LoanPlanLike
  money: (v: number) => string
  /** IA paga opcional: só usada quando o cérebro local não entende. */
  ask?: (text: string, context: unknown) => Promise<{ data?: AssistantAction; error?: string }>
  onNavigate: (screen: Screen) => void
  answer: (q: VoiceQuery) => { text: string; go?: () => void; goLabel?: string }
  onReport: (mes: string) => void
  onCreatePerson: (name: string, phone: string) => Promise<string | null>
  onCreateLoan: (p: { personId: string; title: string; amount: number; start: string; due: string; plan: LoanPlanLike }) => Promise<boolean>
  onCreatePayment: (loanId: string, amount: number, date: string, notes: string) => Promise<boolean>
  onCreateExpense: (p: { description: string; amount: number; category: string; date: string; businessId?: string | null }) => Promise<boolean>
  onCreateIncome: (p: { description: string; amount: number; category: string; date: string; businessId?: string | null }) => Promise<boolean>
  onCreateBusiness: (name: string, kind: string) => Promise<string | null>
}

const RECENT_KEY = 'nexus-voice-recent'
function readRecent(): string[] {
  try { const v = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, 6) : [] } catch { return [] }
}
function saveRecent(text: string) {
  try {
    const list = [text, ...readRecent().filter(x => x.toLowerCase() !== text.toLowerCase())].slice(0, 6)
    localStorage.setItem(RECENT_KEY, JSON.stringify(list))
  } catch { /* sem armazenamento */ }
}

const EXAMPLES = [
  'Recebi meu salário de 3.500',
  'Quanto sobrou este mês?',
  'Emprestei 500 reais pro João, 5% ao mês',
  'A Maria me pagou 200 no Pix hoje',
  'Gastei 150 de gasolina',
  'Quanto o João ainda me deve?',
  'Quem está atrasado?',
]

function getRecognition(): any {
  const w = window as any
  const SR = w.SpeechRecognition || w.webkitSpeechRecognition
  return SR ? new SR() : null
}
function readSpeakPref() {
  try { return localStorage.getItem('nexus-voice-speak') !== 'off' } catch { return true }
}

export default function Assistant(props: AssistantProps) {
  const { people, openLoans, today, money } = props
  const [phase, setPhase] = useState<'idle' | 'listening' | 'thinking' | 'result'>('idle')
  const [heard, setHeard] = useState('')
  const [typed, setTyped] = useState('')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [saving, setSaving] = useState(false)
  const [speakOn, setSpeakOn] = useState(readSpeakPref)
  const [micError, setMicError] = useState('')
  const [pending, setPending] = useState<Pending | null>(null)
  const [recent, setRecent] = useState<string[]>(readRecent)
  const lastText = useRef('')
  const recRef = useRef<any>(null)
  const supported = typeof window !== 'undefined' && !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition)

  function speak(text: string) {
    if (!speakOn || typeof window === 'undefined' || !('speechSynthesis' in window)) return
    try {
      window.speechSynthesis.cancel()
      const u = new SpeechSynthesisUtterance(text)
      u.lang = 'pt-BR'
      window.speechSynthesis.speak(u)
    } catch { /* sem voz disponível */ }
  }
  function toggleSpeak() {
    const next = !speakOn
    setSpeakOn(next)
    try { localStorage.setItem('nexus-voice-speak', next ? 'on' : 'off') } catch { /* ignora */ }
    if (!next) try { window.speechSynthesis.cancel() } catch { /* ignora */ }
  }

  function listen() {
    setMicError('')
    const rec = getRecognition()
    if (!rec) { setMicError('Este navegador não reconhece voz. Use o Chrome ou digite o pedido abaixo.'); return }
    try { window.speechSynthesis?.cancel() } catch { /* ignora */ }
    recRef.current = rec
    rec.lang = 'pt-BR'
    rec.interimResults = true
    rec.continuous = false
    let finalText = ''
    rec.onresult = (e: any) => {
      let interim = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript
        if (e.results[i].isFinal) finalText += t
        else interim += t
      }
      setHeard((finalText + ' ' + interim).trim())
    }
    rec.onerror = (e: any) => {
      setPhase('idle')
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') setMicError('O microfone foi bloqueado. Libere o acesso no cadeado ao lado do endereço do site.')
      else if (e.error === 'no-speech') setMicError('Não ouvi nada. Toque no microfone e fale de novo.')
      else if (e.error !== 'aborted') setMicError('Não consegui ouvir agora. Tente de novo ou digite o pedido.')
    }
    rec.onend = () => {
      recRef.current = null
      const text = finalText.trim()
      if (text) send(text)
      else setPhase(p => (p === 'listening' ? 'idle' : p))
    }
    setHeard('')
    setDraft(null)
    setPhase('listening')
    try { rec.start() } catch { setPhase('idle') }
  }
  function stop() { try { recRef.current?.stop() } catch { /* ignora */ } }

  useEffect(() => {
    if (supported) listen()
    return () => { try { recRef.current?.abort() } catch { /* ignora */ } try { window.speechSynthesis?.cancel() } catch { /* ignora */ } }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function send(text: string) {
    setHeard(text)
    lastText.current = text
    setPhase('thinking')
    setDraft(null)
    let action = think(text, { today, people, openLoans, businesses: props.businesses }, pending)
    if (action.action === 'nao_entendi' && props.ask) {
      const context = {
        hoje: today,
        pessoas: people.map(p => ({ id: p.id, nome: p.full_name })),
        registros: openLoans.map(l => ({ id: l.id, pessoa_id: l.person_id, descricao: l.title, pendente: l.outstanding })),
      }
      const res = await props.ask(text, context)
      if (res.data && res.data.action !== 'nao_entendi') action = res.data
    }
    setPending(action.action === 'perguntar' ? action.input.pendente : null)
    applyAction(action)
    setPhase('result')
  }
  function remember() { saveRecent(lastText.current); setRecent(readRecent()) }

  function applyAction(a: AssistantAction) {
    switch (a.action) {
      case 'registrar_emprestimo': {
        const v = a.input
        const person = resolvePerson(people, v.pessoa_id, v.pessoa_nome)
        const d: LoanDraft = {
          personId: person ? person.id : 'new',
          newName: person ? '' : (v.pessoa_nome || '').trim(),
          title: (v.descricao || 'Empréstimo').trim(),
          amount: v.valor > 0 ? String(v.valor) : '',
          start: validDate(v.data_emprestimo, today),
          due: validDate(v.vencimento, ''),
          plan: planFromVoice(v, props.basePlan),
        }
        setDraft({ kind: 'loan', d })
        speak(`Confere: empréstimo de ${money(Number(d.amount) || 0)} para ${person?.full_name || d.newName}. Toque em confirmar.`)
        break
      }
      case 'registrar_recebimento': {
        const v = a.input
        const person = resolvePerson(people, v.pessoa_id, v.pessoa_nome)
        const { loan } = resolveLoan(openLoans, person?.id || null, v.registro_id)
        const amount = loan ? paymentAmount(v, loan.outstanding) : Number(v.valor) || 0
        const d: PayDraft = { personId: person?.id || '', loanId: loan?.id || '', amount: amount > 0 ? String(amount) : '', date: validDate(v.data, today), notes: (v.observacao || '').trim() }
        setDraft({ kind: 'payment', d })
        if (!person) speak(`Não achei ${v.pessoa_nome} na sua lista. Escolha a pessoa.`)
        else speak(`Confere: recebimento de ${money(amount)} de ${person.full_name}. Toque em confirmar.`)
        break
      }
      case 'registrar_despesa': {
        const v = a.input
        const category = props.categories.includes(v.categoria) ? v.categoria : 'Geral'
        setDraft({ kind: 'expense', d: { description: (v.descricao || '').trim(), amount: v.valor > 0 ? String(v.valor) : '', category, date: validDate(v.data, today), business: v.empresa_id && props.businesses.some(b => b.id === v.empresa_id) ? v.empresa_id : '' } })
        speak(`Confere: despesa de ${money(Number(v.valor) || 0)}, ${v.descricao}. Toque em confirmar.`)
        break
      }
      case 'registrar_entrada': {
        const v = a.input
        const category = props.incomeCategories.includes(v.categoria) ? v.categoria : 'Outros'
        setDraft({ kind: 'income', d: { description: (v.descricao || '').trim(), amount: v.valor > 0 ? String(v.valor) : '', category, date: validDate(v.data, today), business: v.empresa_id && props.businesses.some(b => b.id === v.empresa_id) ? v.empresa_id : '' } })
        speak(`Confere: entrada de ${money(Number(v.valor) || 0)}, ${v.descricao}. Toque em confirmar.`)
        break
      }
      case 'cadastrar_empresa':
        setDraft({ kind: 'business', d: { name: (a.input.nome || '').trim(), kind: a.input.tipo || 'empresa' } })
        speak(`Confere: cadastrar a empresa ${a.input.nome}.`)
        break
      case 'cadastrar_pessoa':
        setDraft({ kind: 'person', d: { name: (a.input.nome || '').trim(), phone: (a.input.telefone || '').trim() } })
        speak(`Confere: cadastrar ${a.input.nome}.`)
        break
      case 'consultar': {
        const r = props.answer(a.input)
        setDraft({ kind: 'answer', ...r })
        speak(r.text)
        remember()
        break
      }
      case 'abrir_relatorio':
        remember()
        props.onReport(a.input.mes)
        break
      case 'navegar':
        remember()
        props.onNavigate(a.input.tela)
        break
      case 'conversa':
      case 'perguntar':
        setDraft({ kind: 'answer', text: a.input.mensagem, suggestions: a.input.sugestoes })
        speak(a.input.mensagem)
        break
      default:
        setDraft({ kind: 'message', text: a.input.mensagem || 'Não entendi. Pode repetir de outro jeito?', suggestions: a.input.sugestoes })
        speak(a.input.mensagem || 'Não entendi. Pode repetir?')
    }
  }

  async function confirm() {
    if (!draft) return
    setSaving(true)
    let ok = false
    try {
      if (draft.kind === 'loan') {
        const d = draft.d
        let personId = d.personId
        if (personId === 'new') {
          if (!d.newName.trim()) return
          const id = await props.onCreatePerson(d.newName.trim(), '')
          if (!id) return
          personId = id
          setDraft({ kind: 'loan', d: { ...d, personId: id, newName: '' } })
        }
        ok = await props.onCreateLoan({ personId, title: d.title.trim() || 'Empréstimo', amount: Number(d.amount), start: d.start || today, due: d.due, plan: d.plan })
      } else if (draft.kind === 'payment') {
        ok = await props.onCreatePayment(draft.d.loanId, Number(draft.d.amount), draft.d.date || today, draft.d.notes)
      } else if (draft.kind === 'expense') {
        ok = await props.onCreateExpense({ description: draft.d.description.trim(), amount: Number(draft.d.amount), category: draft.d.category, date: draft.d.date || today, businessId: draft.d.business || null })
      } else if (draft.kind === 'income') {
        ok = await props.onCreateIncome({ description: draft.d.description.trim(), amount: Number(draft.d.amount), category: draft.d.category, date: draft.d.date || today, businessId: draft.d.business || null })
      } else if (draft.kind === 'business') {
        ok = !!(await props.onCreateBusiness(draft.d.name.trim(), draft.d.kind))
      } else if (draft.kind === 'person') {
        ok = !!(await props.onCreatePerson(draft.d.name.trim(), draft.d.phone.trim()))
      }
    } finally { setSaving(false) }
    if (ok) { remember(); setDraft({ kind: 'done', text: 'Pronto, anotado.', suggestions: ['Quanto tenho a receber?', 'Quem está atrasado?'] }); speak('Pronto, anotado.') }
  }

  const loanOptions = (personId: string) => openLoans.filter(l => l.person_id === personId)
  const canConfirm = (() => {
    if (!draft || saving) return false
    if (draft.kind === 'loan') return Number(draft.d.amount) > 0 && (draft.d.personId !== 'new' || !!draft.d.newName.trim())
    if (draft.kind === 'payment') { const l = openLoans.find(x => x.id === draft.d.loanId); return !!l && Number(draft.d.amount) > 0 && Number(draft.d.amount) <= l.outstanding + 0.004 && draft.d.date <= today }
    if (draft.kind === 'expense') return Number(draft.d.amount) > 0 && !!draft.d.description.trim()
    if (draft.kind === 'person') return !!draft.d.name.trim()
    if (draft.kind === 'income') return Number(draft.d.amount) > 0 && !!draft.d.description.trim()
    if (draft.kind === 'business') return !!draft.d.name.trim()
    return false
  })()

  const setLoan = (patch: Partial<LoanDraft>) => draft?.kind === 'loan' && setDraft({ kind: 'loan', d: { ...draft.d, ...patch } })
  const setPay = (patch: Partial<PayDraft>) => draft?.kind === 'payment' && setDraft({ kind: 'payment', d: { ...draft.d, ...patch } })
  const setExp = (patch: Partial<ExpenseDraft>) => draft?.kind === 'expense' && setDraft({ kind: 'expense', d: { ...draft.d, ...patch } })
  const setPer = (patch: Partial<PersonDraft>) => draft?.kind === 'person' && setDraft({ kind: 'person', d: { ...draft.d, ...patch } })
  const setInc = (patch: Partial<IncomeDraft>) => draft?.kind === 'income' && setDraft({ kind: 'income', d: { ...draft.d, ...patch } })
  const setBiz = (patch: Partial<BusinessDraft>) => draft?.kind === 'business' && setDraft({ kind: 'business', d: { ...draft.d, ...patch } })
  const bizSelect = (value: string, onChange: (v: string) => void, label: string) => props.businesses.length > 0 && <label>{label}<select value={value} onChange={e => onChange(e.target.value)}><option value="">Pessoal</option>{props.businesses.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>

  return <div className="assistant">
    <div className="assistant-top">
      <button
        type="button"
        className={'mic-button' + (phase === 'listening' ? ' on' : '')}
        onClick={phase === 'listening' ? stop : listen}
        disabled={phase === 'thinking' || saving}
        aria-label={phase === 'listening' ? 'Parar de ouvir' : 'Falar'}
      >{phase === 'listening' ? <MicOff size={30} /> : <Mic size={30} />}</button>
      <div className="assistant-status">
        <b>{phase === 'listening' ? 'Estou ouvindo…' : phase === 'thinking' ? 'Entendendo o pedido…' : pending ? 'Toque no microfone e responda' : 'Toque no microfone e fale'}</b>
        <span>{heard ? `“${heard}”` : supported ? 'Ex.: “' + EXAMPLES[0] + '”' : 'Seu navegador não tem reconhecimento de voz. Digite abaixo.'}</span>
      </div>
      <button type="button" className="icon-mini" onClick={toggleSpeak} aria-label={speakOn ? 'Desligar respostas em voz alta' : 'Ligar respostas em voz alta'} title={speakOn ? 'Respostas em voz alta: ligado' : 'Respostas em voz alta: desligado'}>{speakOn ? <Volume2 size={15} /> : <VolumeX size={15} />}</button>
    </div>
    {micError && <div className="alert">{micError}</div>}

    {draft?.kind === 'loan' && (() => {
      const d = draft.d
      const preview = interestPreview(d.plan.terms, Number(d.amount), d.plan.installments)
      const late = describeLateFee(d.plan.lateFee)
      return <div className="voice-card form-stack">
        <div className="voice-card-title">Novo empréstimo</div>
        <label>Pessoa<select value={d.personId} onChange={e => setLoan({ personId: e.target.value })}>
          {d.newName && <option value="new">Nova pessoa: {d.newName}</option>}
          {!d.newName && d.personId === 'new' && <option value="new">Escolha…</option>}
          {people.map(p => <option key={p.id} value={p.id}>{p.full_name}</option>)}
        </select>{d.personId === 'new' && d.newName && <small>{d.newName} ainda não está cadastrada e será criada ao confirmar.</small>}</label>
        <label>Descrição<input value={d.title} onChange={e => setLoan({ title: e.target.value })} /></label>
        <div className="two-cols">
          <label>Valor (R$)<input type="number" min="0.01" step="0.01" value={d.amount} onChange={e => setLoan({ amount: e.target.value })} /></label>
          <label>Data<input type="date" value={d.start} onChange={e => setLoan({ start: e.target.value })} /></label>
        </div>
        <div className="voice-terms">
          <b>{describeTerms(d.plan.terms)}{d.plan.installments ? ` · ${d.plan.installments}x` : ''}</b>
          {preview && <span>{preview}</span>}
          {late && <span>{late}</span>}
          {d.due && <span>{d.plan.installments ? '1ª parcela' : 'Vencimento'}: {new Date(d.due + 'T12:00:00').toLocaleDateString('pt-BR')}</span>}
        </div>
      </div>
    })()}

    {draft?.kind === 'payment' && (() => {
      const d = draft.d
      const opts = d.personId ? loanOptions(d.personId) : []
      const loan = openLoans.find(l => l.id === d.loanId)
      return <div className="voice-card form-stack">
        <div className="voice-card-title">Recebimento</div>
        <label>Pessoa<select value={d.personId} onChange={e => { const ls = loanOptions(e.target.value); setPay({ personId: e.target.value, loanId: ls.length === 1 ? ls[0].id : '' }) }}>
          <option value="">Escolha…</option>
          {people.filter(p => loanOptions(p.id).length > 0 || p.id === d.personId).map(p => <option key={p.id} value={p.id}>{p.full_name}</option>)}
        </select></label>
        {d.personId && <label>Empréstimo<select value={d.loanId} onChange={e => setPay({ loanId: e.target.value })}>
          {opts.length !== 1 && <option value="">{opts.length ? 'Escolha qual…' : 'Nenhum empréstimo pendente'}</option>}
          {opts.map(l => <option key={l.id} value={l.id}>{l.title} · falta {money(l.outstanding)}</option>)}
        </select></label>}
        <div className="two-cols">
          <label>Valor (R$)<input type="number" min="0.01" step="0.01" value={d.amount} onChange={e => setPay({ amount: e.target.value })} /></label>
          <label>Data<input type="date" value={d.date} max={today} onChange={e => setPay({ date: e.target.value })} /></label>
        </div>
        {loan && Number(d.amount) > loan.outstanding + 0.004 && <small className="late">O valor passa do saldo pendente ({money(loan.outstanding)}).</small>}
        <label>Observação<input value={d.notes} placeholder="Ex.: Pix" onChange={e => setPay({ notes: e.target.value })} /></label>
      </div>
    })()}

    {draft?.kind === 'expense' && <div className="voice-card form-stack">
      <div className="voice-card-title">Despesa</div>
      <label>Descrição<input value={draft.d.description} onChange={e => setExp({ description: e.target.value })} /></label>
      <div className="two-cols">
        <label>Valor (R$)<input type="number" min="0.01" step="0.01" value={draft.d.amount} onChange={e => setExp({ amount: e.target.value })} /></label>
        <label>Data<input type="date" value={draft.d.date} onChange={e => setExp({ date: e.target.value })} /></label>
      </div>
      <label>Categoria<select value={draft.d.category} onChange={e => setExp({ category: e.target.value })}>{props.categories.map(c => <option key={c}>{c}</option>)}</select></label>
      {bizSelect(draft.d.business, v => setExp({ business: v }), 'De quem é o gasto')}
    </div>}

    {draft?.kind === 'income' && <div className="voice-card form-stack income-card">
      <div className="voice-card-title">Entrada de dinheiro</div>
      <label>Descrição<input value={draft.d.description} onChange={e => setInc({ description: e.target.value })} /></label>
      <div className="two-cols">
        <label>Valor (R$)<input type="number" min="0.01" step="0.01" value={draft.d.amount} onChange={e => setInc({ amount: e.target.value })} /></label>
        <label>Data<input type="date" value={draft.d.date} onChange={e => setInc({ date: e.target.value })} /></label>
      </div>
      <label>Tipo de entrada<select value={draft.d.category} onChange={e => setInc({ category: e.target.value })}>{props.incomeCategories.map(c => <option key={c}>{c}</option>)}</select></label>
      {bizSelect(draft.d.business, v => setInc({ business: v }), 'De onde veio')}
    </div>}

    {draft?.kind === 'business' && <div className="voice-card form-stack">
      <div className="voice-card-title">Nova empresa</div>
      <label>Nome<input value={draft.d.name} onChange={e => setBiz({ name: e.target.value })} /></label>
      <label>Tipo<select value={draft.d.kind} onChange={e => setBiz({ kind: e.target.value })}><option value="empresa">Empresa</option><option value="mei">MEI</option><option value="autonomo">Autônomo / freelancer</option><option value="outro">Outro</option></select></label>
    </div>}

    {draft?.kind === 'person' && <div className="voice-card form-stack">
      <div className="voice-card-title">Nova pessoa</div>
      <label>Nome<input value={draft.d.name} onChange={e => setPer({ name: e.target.value })} /></label>
      <label>Telefone (opcional)<input value={draft.d.phone} inputMode="tel" onChange={e => setPer({ phone: e.target.value })} /></label>
    </div>}

    {draft?.kind === 'answer' && <div className="voice-answer"><p>{draft.text}</p>{draft.go && <button type="button" className="text-button" onClick={draft.go}>{draft.goLabel || 'Ver'}</button>}</div>}
    {draft?.kind === 'message' && <div className="voice-answer muted-answer"><p>{draft.text}</p></div>}
    {draft?.kind === 'done' && <div className="voice-answer success"><Check size={18} /><p>{draft.text}</p></div>}
    {draft && 'suggestions' in draft && draft.suggestions && draft.suggestions.length > 0 && <div className="voice-chips">{draft.suggestions.map(x => <button type="button" key={x} onClick={() => send(x)}>{x}</button>)}</div>}

    {draft && ['loan', 'payment', 'expense', 'person', 'income', 'business'].includes(draft.kind) && <div className="voice-actions">
      <button type="button" className="primary wide" disabled={!canConfirm} onClick={confirm}><Check size={16} /> {saving ? 'Salvando…' : 'Confirmar'}</button>
      <button type="button" className="secondary-button" onClick={() => { setDraft(null); setHeard(''); setPending(null); setPhase('idle') }}>Cancelar</button>
    </div>}

    <form className="voice-type" onSubmit={e => { e.preventDefault(); if (typed.trim()) { const t = typed.trim(); setTyped(''); send(t) } }}>
      <input value={typed} onChange={e => setTyped(e.target.value)}  placeholder={pending ? 'Ou digite a resposta…' : 'Ou digite o pedido…'} disabled={phase === 'thinking'} />
      <button type="submit" className="icon-button" aria-label="Enviar" disabled={!typed.trim() || phase === 'thinking'}><Send size={16} /></button>
    </form>
    {!draft && phase === 'idle' && recent.length > 0 && <div className="voice-examples"><span>Seus últimos pedidos:</span><div className="voice-chips">{recent.map(x => <button type="button" key={x} onClick={() => send(x)}>{x}</button>)}</div></div>}
    {!draft && phase === 'idle' && <div className="voice-examples"><span>Você pode dizer:</span>{EXAMPLES.map(x => <button type="button" key={x} onClick={() => send(x)}>“{x}”</button>)}</div>}
    <small className="voice-note">Nada é salvo sem você tocar em Confirmar.</small>
  </div>
}
