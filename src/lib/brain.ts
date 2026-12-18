// "IA fake" do NEXUS FINANCE: entende pedidos em português sem usar nenhuma IA paga.
// Roda inteiro no aparelho, sem internet. Recebe o texto (falado ou digitado) e devolve
// a mesma ação que a tela de confirmação do assistente já sabe mostrar.
// Regras simples e previsíveis: números (em algarismos ou por extenso), datas relativas,
// nomes das pessoas cadastradas (com apelido / sem acento / pequenos erros), sinônimos.
import type { AssistantAction, LoanTipo, Pending, QueryTipo, Screen, VoiceBusiness, VoiceExpense, VoiceIncome, VoiceLoan, VoicePayment } from './assistant'
import type { LateFeeType } from './interest'

export type BrainCtx = {
  today: string // AAAA-MM-DD
  people: { id: string; full_name: string }[]
  openLoans: { id: string; person_id: string; title: string; outstanding: number }[]
  businesses?: { id: string; name: string }[]
}

// ---------------------------------------------------------------- texto
export const norm = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/r\$\s*/g, ' r$ ').replace(/[“”"!?¿¡;]/g, ' ').replace(/\s+/g, ' ').trim()
const has = (t: string, re: RegExp) => re.test(t)
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

// ---------------------------------------------------------------- números
const UNITS: Record<string, number> = {
  zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9,
  dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17,
  dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70,
  oitenta: 80, noventa: 90, cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300, quatrocentos: 400,
  quinhentos: 500, seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900,
}
const NUMBERISH = new Set([...Object.keys(UNITS), 'mil', 'reais', 'real', 'por', 'conto', 'contos'])

/** Troca números por extenso por algarismos: "dois mil e quinhentos" -> "2500", "5 mil" -> "5000". */
export function wordsToDigits(t: string): string {
  const tok = t.split(' ')
  const out: string[] = []
  for (let i = 0; i < tok.length; i++) {
    const w = tok[i]
    const isUm = w === 'um' || w === 'uma'
    if ((w in UNITS && !isUm) || w === 'mil' || (isUm && NUMBERISH.has(tok[i + 1] || ''))) {
      let total = 0, cur = 0, j = i, used = false
      while (j < tok.length) {
        const x = tok[j]
        if (x in UNITS) { cur += UNITS[x]; used = true; j++ }
        else if (x === 'mil') { if (!used && out.length && /^\d+(?:[.,]\d+)?$/.test(out[out.length - 1])) { total += toNumber(out.pop()!) * 1000 } else total += (cur || 1) * 1000; cur = 0; used = true; j++ }
        else if (x === 'e' && used && j + 1 < tok.length && (tok[j + 1] in UNITS)) j++
        else break
      }
      out.push(String(total + cur)); i = j - 1
    } else out.push(w)
  }
  return out.join(' ')
    .replace(/(\d+(?:[.,]\d+)?)\s*mil\b/g, (_, n) => String(Math.round(toNumber(n) * 1000)))
    .replace(/\b(\d+)\s+e\s+meio\b/g, (_, n) => String(Number(n) + 0.5))
}
export function toNumber(raw: string): number {
  let s = raw.trim()
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.')
  else if (/^\d+,\d+$/.test(s)) s = s.replace(',', '.')
  else if (/^\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '')
  return Number(s)
}
type Num = { value: number; index: number; end: number; kind: 'money' | 'percent' | 'days' | 'parcelas' | 'perday' | 'perday_percent' | 'plain' }
function numbers(t: string): Num[] {
  const out: Num[] = []
  const re = /\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d+)?/g
  let m: RegExpExecArray | null
  while ((m = re.exec(t))) {
    const after = t.slice(m.index + m[0].length, m.index + m[0].length + 32)
    const before = t.slice(Math.max(0, m.index - 12), m.index)
    if (/^[a-wyz]/.test(after)) continue // "13o", "2a" (ordinais)
    let kind: Num['kind'] = 'plain'
    const pct = /^\s*(%|por ?cento|porcento)/.test(after)
    if (pct && /^\s*(%|por ?cento|porcento)\s*(de juros\s*)?(ao|por|a) dia/.test(after)) kind = 'perday_percent'
    else if (pct) kind = 'percent'
    else if (/^\s*(reais|real|contos?|pila)?\s*(por|ao|a) dia/.test(after)) kind = 'perday'
    else if (/^\s*dias?\b/.test(after)) kind = 'days'
    else if (/^\s*(x\b|vezes|parcelas?|prestac)/.test(after)) kind = 'parcelas'
    else if (/^\s*(reais|real|contos?|pila)\b/.test(after) || /r\$\s*$/.test(before)) kind = 'money'
    out.push({ value: toNumber(m[0]), index: m.index, end: m.index + m[0].length, kind })
  }
  return out
}
const firstMoney = (ns: Num[]) => (ns.find(n => n.kind === 'money') || ns.find(n => n.kind === 'plain'))
/** Valor principal: o marcado como dinheiro ("450 reais", "R$ 450") vale mais que um número solto. */
const mainAmount = (ns: Num[]) => (ns.find(n => n.kind === 'money') || ns[0])?.value || 0

// ---------------------------------------------------------------- datas
const MONTHS = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const WEEKDAYS: Record<string, number> = { domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6 }
const iso = (d: Date) => d.toISOString().slice(0, 10)
const fromIso = (s: string) => new Date(s + 'T12:00:00Z')
const addDays = (s: string, n: number) => { const d = fromIso(s); d.setUTCDate(d.getUTCDate() + n); return iso(d) }
function ymd(y: number, m: number, d: number) {
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return `${y}-${String(m).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`
}
type FoundDate = { iso: string; index: number; end: number }
/** Datas do texto. dir: 'past' = acontecimento (mais recente ≤ hoje); 'future' = vencimento (próximo ≥ hoje). */
function findDates(t: string, today: string, dirAt: (index: number) => 'past' | 'future'): FoundDate[] {
  const out: FoundDate[] = []
  const [ty, tm] = today.split('-').map(Number)
  const push = (index: number, end: number, f: (dir: 'past' | 'future') => string) => out.push({ iso: f(dirAt(index)), index, end })
  let m: RegExpExecArray | null
  const reSlash = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g
  while ((m = reSlash.exec(t))) {
    const d = +m[1], mo = +m[2]
    let y = m[3] ? +m[3] : ty
    if (y < 100) y += 2000
    const idx = m.index
    push(idx, idx + m[0].length, dir => {
      let v = ymd(y, mo, d)
      if (!m![3] && dir === 'future' && v < today) v = ymd(y + 1, mo, d)
      if (!m![3] && dir === 'past' && v > today) v = ymd(y - 1, mo, d)
      return v
    })
  }
  const reMonth = new RegExp(`\\b(?:dia\\s+)?(\\d{1,2})\\s+de\\s+(${MONTHS.join('|')})(?:\\s+de\\s+(\\d{4}))?`, 'g')
  while ((m = reMonth.exec(t))) {
    const d = +m[1], mo = MONTHS.indexOf(m[2]) + 1, yy = m[3] ? +m[3] : 0
    push(m.index, m.index + m[0].length, dir => {
      if (yy) return ymd(yy, mo, d)
      let v = ymd(ty, mo, d)
      if (dir === 'future' && v < today) v = ymd(ty + 1, mo, d)
      if (dir === 'past' && v > today) v = ymd(ty - 1, mo, d)
      return v
    })
  }
  const reDia = /\bdia\s+(\d{1,2})\b(?!\s*(\/|de\s+(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)))/g
  while ((m = reDia.exec(t))) {
    const d = +m[1]
    if (d < 1 || d > 31) continue
    push(m.index, m.index + m[0].length, dir => {
      let v = ymd(ty, tm, d)
      if (dir === 'future' && v < today) v = ymd(tm === 12 ? ty + 1 : ty, tm === 12 ? 1 : tm + 1, d)
      if (dir === 'past' && v > today) v = ymd(tm === 1 ? ty - 1 : ty, tm === 1 ? 12 : tm - 1, d)
      return v
    })
  }
  const simple: [RegExp, (dir: 'past' | 'future') => string][] = [
    [/\bdepois de amanha\b/g, () => addDays(today, 2)],
    [/\banteontem\b/g, () => addDays(today, -2)],
    [/\bontem\b/g, () => addDays(today, -1)],
    [/\bhoje\b/g, () => today],
    [/\bamanha\b/g, () => addDays(today, 1)],
    [/\b(?:daqui a|em|daqui)\s+(\d+)\s+dias\b/g, () => today], // ajustado abaixo
    [/\bsemana que vem\b/g, () => addDays(today, 7)],
    [/\bmes que vem\b/g, () => { const [y, mo, d] = today.split('-').map(Number); return ymd(mo === 12 ? y + 1 : y, mo === 12 ? 1 : mo + 1, d) }],
  ]
  for (const [re, f] of simple) {
    while ((m = re.exec(t))) {
      const mm = m
      if (re.source.includes('daqui')) push(mm.index, mm.index + mm[0].length, () => addDays(today, Number(mm[1])))
      else push(mm.index, mm.index + mm[0].length, f)
    }
  }
  const reWd = /\b(?:na |no |nessa |nesta |proxima |proximo |ultima |ultimo |passada )?(domingo|segunda|terca|quarta|quinta|sexta|sabado)(?:-feira| feira)?(?: passada| que vem)?\b/g
  while ((m = reWd.exec(t))) {
    const target = WEEKDAYS[m[1]]
    const txt = m[0]
    push(m.index, m.index + txt.length, dir => {
      const cur = fromIso(today).getUTCDay()
      const forcePast = /passad|ultim/.test(txt), forceFuture = /que vem|proxim/.test(txt)
      if ((dir === 'past' && !forceFuture) || forcePast) { let diff = (cur - target + 7) % 7; if (diff === 0 && forcePast) diff = 7; return addDays(today, -diff) }
      let diff = (target - cur + 7) % 7; if (diff === 0) diff = 7; return addDays(today, diff)
    })
  }
  return out.sort((a, b) => a.index - b.index)
}
const DUE_WORDS = /\b(vence|vencimento|venc|pagar|paga|pagamento|ate|devolv\w*|primeira parcela|primeira|1a parcela|prazo|acert\w*|cobrar)\b[^,]{0,22}$/
/** Mês citado ("mês passado", "novembro", "11/2026") -> AAAA-MM; "all" para o período todo. */
export function findMonth(t: string, today: string): string | null {
  const [y, m] = today.split('-').map(Number)
  if (/\b(todo o? periodo|desde o inicio|no total|total geral|geral|tudo ate hoje)\b/.test(t)) return 'all'
  if (/\bmes passado|ultimo mes\b/.test(t)) return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
  const mm = new RegExp(`\\b(${MONTHS.join('|')})(?:\\s+(?:de\\s+)?(\\d{4}))?`).exec(t)
  if (mm) {
    const mo = MONTHS.indexOf(mm[1]) + 1
    const yy = mm[2] ? +mm[2] : (mo > m ? y - 1 : y)
    return `${yy}-${String(mo).padStart(2, '0')}`
  }
  const slash = /\b(\d{1,2})\/(\d{4})\b/.exec(t)
  if (slash) return `${slash[2]}-${slash[1].padStart(2, '0')}`
  if (/\b(esse|este|nesse|neste|desse|deste) mes\b|\bmes atual\b|\bdo mes\b|\bno mes\b/.test(t)) return `${y}-${String(m).padStart(2, '0')}`
  return null
}

// ---------------------------------------------------------------- pessoas
function lev(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return d[a.length][b.length]
}
const NOT_NAMES = new Set(['mes', 'dia', 'dias', 'hoje', 'ontem', 'reais', 'real', 'juros', 'pix', 'mil', 'cento', 'por', 'pra', 'para', 'pro', 'que', 'com', 'sem', 'ele', 'ela', 'eles', 'elas', 'meu', 'minha', 'esse', 'essa', 'isso', 'aqui', 'tudo', 'nada', 'anota', 'anote', 'favor', 'mais', 'menos', 'vezes', 'parcelas', 'parcela', 'conta', 'contas', 'quanto', 'quem', 'deve', 'pagou', 'semana', 'sexta', 'segunda', 'terca', 'quarta', 'quinta', 'sabado', 'domingo', 'janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro', 'dinheiro', 'emprestimo', 'emprestei', 'despesa', 'gasolina', 'mercado'])
/** Pessoa cadastrada citada no texto: nome completo, primeiro nome, sobrenome ou com 1 letra de diferença. */
export function matchPerson<P extends { id: string; full_name: string }>(t: string, people: P[]): P | null {
  const words = t.split(/[^a-z0-9]+/).filter(Boolean)
  let best: { p: P; score: number } | null = null
  const consider = (p: P, score: number) => { if (!best || score > best.score) best = { p, score } }
  for (const p of people) {
    const n = norm(p.full_name)
    const parts = n.split(' ').filter(w => w.length > 1 && !['de', 'da', 'do', 'dos', 'das'].includes(w))
    if (n.length > 2 && new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '')}\\b`).test(t)) { consider(p, 100 + n.length); continue }
    const first = parts[0] || ''
    if (first && words.includes(first)) {
      const same = people.filter(q => norm(q.full_name).split(' ')[0] === first)
      const second = parts[1]
      if (second && words.includes(second)) consider(p, 90)
      else if (same.length === 1) consider(p, 60)
      continue
    }
    const last = parts[parts.length - 1]
    if (parts.length > 1 && last && last.length > 3 && words.includes(last) && people.filter(q => norm(q.full_name).endsWith(' ' + last)).length === 1) { consider(p, 40); continue }
    if (first.length >= 4) for (const w of words) if (w.length >= 4 && !NOT_NAMES.has(w) && lev(w, first) === 1 && people.filter(q => lev(norm(q.full_name).split(' ')[0], w) <= 1).length === 1) consider(p, 20)
  }
  const b = best as { p: P; score: number } | null
  return b ? b.p : null
}
const RELATION = /^(minha|meu|seu|sua|irma|irmao|primo|prima|tio|tia|amigo|amiga|vizinho|vizinha|cunhado|cunhada|sogro|sogra|filho|filha|mae|pai|colega|chefe|patrao|patroa|namorado|namorada|esposa|marido|compadre|comadre|avo|sobrinho|sobrinha|genro|nora|cliente|parceiro|parceira|dona|seu|sr|sra)$/
const STOP_AFTER_NAME = /^(reais|real|r\$|mil|com|de|do|da|por|no|na|nos|nas|ontem|hoje|amanha|dia|parcelad|em|que|sem|e|a|o|juros|ao|vence|pra|para|pro|semana|mes|anota|anote|ai|valor|ele|ela|eles|elas|vai|vou|pagar|paga|devolver|devolve|ate|todo|toda|mensal|fixo|esta|ta|me|tem|no|na|como|contato|contatos|lista|agenda|telefone|numero|fone|cel|celular|\d)/
/** Nome escrito depois de "pro/pra/para/ao/do/da/de" (para pessoa nova). Devolve com acentos do texto original. */
export function nameAfter(t: string, original: string, preps: string): string {
  const re = new RegExp(`\\b(?:${preps})\\s+([a-z]+(?:\\s+[a-z]+){0,5})`, 'g')
  let m: RegExpExecArray | null
  while ((m = re.exec(t))) {
    const words: string[] = []
    let bad = false
    const parts = m[1].split(' ')
    while (parts.length > 1 && RELATION.test(parts[0])) parts.shift()
    for (const w of parts) {
      if (words.length && STOP_AFTER_NAME.test(w) && !/^(da|de|do|dos|das)$/.test(w)) break
      if (!words.length && (NOT_NAMES.has(w) || STOP_AFTER_NAME.test(w) || RELATION.test(w) || w.length < 2)) { bad = true; break }
      if (/^(e|que|com|por)$/.test(w)) break
      words.push(w)
    }
    while (words.length && /^(da|de|do|dos|das)$/.test(words[words.length - 1])) words.pop()
    if (!bad && words.length) return restoreCase(words.join(' '), original)
    re.lastIndex = m.index + 1
  }
  return ''
}
function restoreCase(normName: string, original: string) {
  if (!normName) return ''
  const origWords = original.split(/\s+/)
  const target = normName.split(' ')
  for (let i = 0; i + target.length <= origWords.length; i++) {
    const slice = origWords.slice(i, i + target.length)
    if (slice.map(w => norm(w).replace(/[^a-z]/g, '')).join(' ') === normName)
      return slice.map(w => w.replace(/[^\p{L}-]/gu, '')).map(w => /^(da|de|do|dos|das)$/i.test(w) ? w.toLowerCase() : cap(w.toLowerCase())).join(' ')
  }
  return normName.split(' ').map(w => /^(da|de|do|dos|das)$/.test(w) ? w : cap(w)).join(' ')
}

/** Devolve acentos palavra por palavra a partir do texto original ("tenis" -> "tênis"). */
function restoreWords(phrase: string, original: string) {
  const map = new Map<string, string>()
  for (const w of original.split(/\s+/)) { const clean = w.replace(/[^\p{L}\d-]/gu, ''); if (clean) map.set(norm(clean), clean.toLowerCase()) }
  return phrase.split(' ').map(w => map.get(w) || w).join(' ')
}

// ---------------------------------------------------------------- categorias
const CATEGORY_WORDS: [string, RegExp][] = [
  ['Transporte', /\b(gasolina|combustivel|etanol|alcool|diesel|uber|99|taxi|onibus|metro|passagem|estacionamento|pedagio|oficina|mecanico|pneu|carro|moto|ipva|lavagem|lava jato|troca de oleo)\b/],
  ['Alimentação', /\b(mercado|supermercado|feira|comida|almoco|janta|jantar|lanche|padaria|pao|restaurante|ifood|pizza|acougue|carne|cafe|hortifruti|delivery)\b/],
  ['Contas', /\b(luz|energia|agua|internet|telefone|celular|gas|boleto|fatura|cartao|conta de|tv|net|plano de celular)\b/],
  ['Moradia', /\b(aluguel|condominio|iptu|reforma|casa|apartamento|moveis|movel|material de construcao|pedreiro)\b/],
  ['Saúde', /\b(farmacia|remedio|medico|consulta|exame|plano de saude|dentista|hospital|academia|vacina)\b/],
  ['Lazer', /\b(cinema|bar|festa|viagem|show|netflix|spotify|streaming|jogo|praia|passeio|cerveja|presente|roupa|roupas|shopping)\b/],
]
export const categoryOf = (t: string) => (CATEGORY_WORDS.find(([, re]) => re.test(t)) || ['Outros'])[0]

const INCOME_CATEGORY_WORDS: [string, RegExp][] = [
  ['Salário', /\b(salario|holerite|contracheque|pro ?labore|13o|decimo terceiro|ferias|plr|bonus|adiantamento salarial|vale)\b/],
  ['Comissão', /\b(comissao|comissoes)\b/],
  ['Vendas', /\b(venda|vendas|vendi|vendemos|vendeu|faturei|faturou|faturamos|faturamento|nota fiscal|loja|produto|produtos|mercadoria)\b/],
  ['Serviços', /\b(servico|servicos|cliente|clientes|freela|freelance|bico|trabalho|obra|conserto|diaria|job|projeto|consultoria|corrida|corridas|frete)\b/],
  ['Aluguel', /\b(aluguel|alugueis|aluguei)\b/],
  ['Investimentos', /\b(rendimento|rendimentos|rendeu|dividendo|dividendos|investimento|investimentos|poupanca|cdb|tesouro|acoes)\b/],
  ['Reembolso', /\b(reembolso|estorno|ressarcimento)\b/],
]
export const incomeCategoryOf = (t: string) => (INCOME_CATEGORY_WORDS.find(([, re]) => re.test(t)) || ['Outros'])[0]
const STRONG_INCOME = /\b(salario|holerite|contracheque|pro ?labore|13o|decimo terceiro|ferias|plr|bonus|comissao|comissoes|venda|vendas|vendi|vendemos|vendeu|faturei|faturou|faturamos|faturamento|servico|servicos|cliente|clientes|freela|freelance|bico|aluguel|rendimento|rendeu|dividendos?|reembolso|estorno|ganhei|lucrei|lucro|entrou na conta|caiu na conta|caiu o|caiu meu|frete|diaria|corridas?)\b/
const INCOME_VERB = /\b(recebi|ganhei|entrou|caiu|faturei|faturou|faturamos|vendi|vendeu|vendemos|lucrei|rendeu|me pagaram|pagaram|recebemos)\b/

const GENERIC_BIZ = new Set(['empresa', 'loja', 'negocio', 'firma', 'mei', 'servicos', 'comercio', 'de', 'da', 'do', 'e'])
/** Empresa cadastrada citada no texto (nome completo ou uma palavra própria do nome). */
export function matchBusiness<B extends { id: string; name: string }>(t: string, list: B[] = []): B | null {
  const words = t.split(/[^a-z0-9]+/).filter(Boolean)
  for (const b of list) { const n = norm(b.name); if (n.length > 2 && t.includes(n)) return b }
  const hits = list.filter(b => norm(b.name).split(' ').some(w => w.length > 2 && !GENERIC_BIZ.has(w) && words.includes(w)))
  if (hits.length === 1) return hits[0]
  // "a loja", "minha empresa" quando só existe uma com essa palavra / só uma empresa
  const generic = words.find(w => ['loja', 'empresa', 'firma', 'negocio', 'mei'].includes(w))
  if (generic) {
    const g = list.filter(b => norm(b.name).split(' ').includes(generic))
    if (g.length === 1) return g[0]
    if (list.length === 1 && /\b(minha|a|da|na|pra|para a)\s+(empresa|firma|loja|negocio)\b/.test(t)) return list[0]
  }
  return null
}

// ---------------------------------------------------------------- intenções
const RE = {
  cancel: /^(cancela|cancelar|esquece|deixa (pra la|quieto)|nao|para|parar|desisto|nada)\b/,
  hello: /^(oi|ola|opa|e ai|eai|bom dia|boa tarde|boa noite|hey|salve)\b/,
  thanks: /\b(obrigad[oa]|valeu|vlw|brigad[oa]|show de bola|perfeito|top|beleza|blz)\b/,
  help: /\b(ajuda|socorro|o que (voce|vc) (faz|sabe)|como (funciona|usar|uso)|quais comandos|comandos|me ajuda|o que posso)\b/,
  who: /\b(quem e voce|seu nome|voce e uma ia|voce e robo|quem e vc)\b/,
  loan: /\bemprestimo (de|no valor de)\s+(r\$\s*)?\d|\b(emprestei|emprestar|emprestamos|empresto|emprestado|novo emprestimo|registr\w* (um )?emprestimo|anota (um )?emprestimo|fiz um emprestimo)\b|\b(passei|dei|adiantei|arrumei)\s+(r\$\s*)?\d[^,]*?\b(pro|pra|para)\b/,
  owes: /\b(me deve|ta me devendo|esta me devendo|ficou me devendo|ficou devendo)\b/,
  borrowed: /\b(peguei emprestado|me emprestou|pedi emprestado|estou devendo|to devendo|eu devo)\b/,
  payment: /\b(me pagou|pagou|me devolveu|devolveu|quitou|acertou|me deu|depositou|transferiu|mandou|fez (um )?pix|recebi|recebimento|abateu|liquidou|zerou)\b/,
  expense: /\b(gastei|gasto|gastou|gastamos|paguei|comprei|comprou|compramos|despesa|despesas de|conta de|saiu|torrei)\b/,
  company: /\b(cadastr\w*|adicion\w*|nova|novo|criar?|crie|abri|abrir|registr\w*)\s+(a |uma |minha |meu |o |um )?(empresa|firma|negocio|mei|cnpj)\b|\bminha (empresa|firma|loja) (se chama|chama|e a)\b|\b(cadastr\w*|adicion\w*|nova)\s+(a |uma |minha )?loja\b/,
  person: /\b(cadastr(a|ar|e)|adicion(a|ar|e)|novo contato|nova pessoa|salva o contato|salvar contato|inclui|incluir)\b/,
  question: /^(quanto|quantos|quantas|quem|qual|quais|como|cade|me (mostra|diz|fala|da|de|passa)|mostra|tem alguem|alguem|ver|resumo|listar|lista|sabe)\b|\b(quanto|quantos|quem|resumo|balanco)\b/,
  nav: /\b(quero ver|ver|lista|listar|mostra|mostrar)\s+(as |os |a |o |minhas |meus )?(pessoas|contatos|clientes|emprestimos|valores|configurac|financas|entradas|saidas|empresas|despesas|gastos)|\b(abr(e|ir|a)|vai (pra|para)|ir (pra|para)|mostra(r)? (a )?(tela|aba|pagina)|tela de|aba de|pagina de|me leva)\b/,
  report: /\b(relatorio|relatorios|extrato|planilha)\b/,
}
const SCREENS: [Screen, RegExp][] = [
  ['people', /\b(pessoas|contatos|clientes)\b/],
  ['receivables', /\b(valores|emprestimos|emprestados|a receber)\b/],
  ['incomes', /\b(entradas|ganhos|receitas)\b/],
  ['businesses', /\b(empresas|negocios)\b/],
  ['expenses', /\b(despesas|gastos|saidas)\b/],
  ['finance', /\b(financas|financeiro|meu dinheiro)\b/],
  ['reports', /\b(relatorios?|extrato)\b/],
  ['settings', /\b(configurac\w*|ajustes|preferencias)\b/],
  ['overview', /\b(inicio|visao geral|painel|home|tela inicial)\b/],
]
const SUGGEST = ['Recebi meu salário de 3.500', 'Gastei 150 de gasolina', 'Quanto sobrou este mês?', 'Emprestei 500 pro João, 5% ao mês', 'A Maria me pagou 200 no Pix', 'Quem está atrasado?']
const HELP = 'Sou o assessor do NEXUS. Posso anotar o que entra (salário, vendas, serviços) e o que sai, cadastrar suas empresas, registrar empréstimos (e cadastrar a pessoa se for nova) e recebimentos, e responder quanto sobrou no mês, quanto cada empresa faturou e lucrou, quanto alguém deve, quem está atrasado, quanto você tem a receber, quanto gastou ou recebeu no mês, além de abrir relatórios e telas. É só falar do seu jeito.'

function queryOf(t: string): QueryTipo | null {
  if (/\batrasad|\bem atraso|\bvencid/.test(t)) return 'atrasados'
  if (/\b(vence|vencem|vencimentos?|vencer|a vencer|proximos? pagamentos?|quem paga (essa|esta) semana)\b/.test(t)) return 'proximos_vencimentos'
  if (/\b(maior devedor|deve mais|mais deve|devendo mais)\b/.test(t)) return 'maior_devedor'
  if (/\bquem\b.*\b(deve|devendo|falta pagar|me deve)\b|\bdevedores\b|\bquem ainda\b/.test(t)) return 'quem_deve'
  if (/\b(categorias?\b|com o que (eu )?(mais )?gast|onde (eu )?(mais )?gast|no que (eu )?(mais )?gast)/.test(t)) return 'gastos_categoria'
  if (/\bquant\w* (eu )?(ja )?(gastei|gasto|saiu)|\b(meus )?gastos\b|\bminhas despesas\b|\btotal de despesas\b/.test(t)) return 'gastos_mes'
  if (/\bquant\w* (eu )?(ja )?emprestei\b|\btotal emprestado\b/.test(t)) return 'emprestado'
  if (/\b(quanto|quantos)\b.*\b(sobrou|sobra|lucrei|lucro|saldo)\b|\b(sobrou|saldo do mes|meu saldo|no positivo|no negativo|quanto lucrei)\b/.test(t)) return 'saldo_mes'
  if (/\b(de onde (vem|veio)|tipo de entrada|maior entrada|fonte de renda|fontes de renda)\b/.test(t)) return 'ganhos_categoria'
  if (/\bquant\w* (eu )?(ja )?(ganhei|ganho|faturei|entrou)\b|\b(meus ganhos|minhas entradas|minha renda|total de entradas)\b/.test(t)) return 'ganhos_mes'
  if (/\bquant\w* (eu )?(ja )?recebi\b|\b(recebimentos|total recebido)\b/.test(t)) return 'recebido_mes'
  if (/\b(a receber|pra receber|para receber|vou receber|tenho na rua|me devem|total que me devem)\b/.test(t)) return 'total_a_receber'
  if (/\b(quantas pessoas|quantos contatos|meus contatos|minhas pessoas)\b/.test(t)) return 'pessoas'
  if (/\b(resumo|balanco|como (estao|esta|ta|tao) (as )?(minhas )?financas|como (eu )?estou|fechamento)\b/.test(t)) return 'resumo_mes'
  return null
}

// ---------------------------------------------------------------- montar ações
function buildLoan(t: string, original: string, ctx: BrainCtx): VoiceLoan & { _nomeVazio?: boolean } {
  const ns = numbers(t)
  const isDueAt = (index: number) => DUE_WORDS.test(t.slice(Math.max(0, index - 30), index)) ? 'future' as const : 'past' as const
  const dates = findDates(t, ctx.today, isDueAt)
  const inDate = (n: Num) => dates.some(d => n.index >= d.index && n.index < d.end)
  const money = ns.filter(n => !inDate(n) && (n.kind === 'money' || n.kind === 'plain'))
  const valor = mainAmount(money)
  const pct = ns.find(n => n.kind === 'percent')
  const parcelas = ns.find(n => n.kind === 'parcelas' && !inDate(n))?.value || null
  // "vai devolver 1200" depois do valor emprestado = valor fixo a mais
  const back = /\b(devolver|devolve|me pagar|pagar de volta|receber|me dar de volta|voltar)\b/.exec(t)
  const backAmount = back ? money.find(n => n.index > back.index && n.value > valor && valor > 0) : undefined
  let tipo: LoanTipo = 'sem_juros'
  let taxa: number | null = null
  if (/\bsem juros\b/.test(t)) tipo = 'sem_juros'
  else if (backAmount) { tipo = 'valor_fixo'; taxa = Math.round((backAmount.value / valor - 1) * 10000) / 100 }
  else if (pct) {
    taxa = pct.value
    tipo = /\b(a mais|fixo|uma vez|no total|de lucro|so uma vez|unico|por cima)\b/.test(t) ? 'valor_fixo' : 'juros_todo_mes'
  }
  const due = dates.find(d => isDueAt(d.index) === 'future')
  const start = dates.find(d => isDueAt(d.index) === 'past')
  const perday = ns.find(n => n.kind === 'perday' || n.kind === 'perday_percent')
  const tol = /\b(\d+)\s*dias?\s*de\s*(tolerancia|carencia)\b|\b(tolerancia|carencia)\s*de\s*(\d+)\s*dias?\b/.exec(t)
  const person = matchPerson(t, ctx.people)
  let nome = person ? person.full_name : nameAfter(t, original, 'pro|pra|para o|para a|para|ao|a|pro seu|pra sua|pro meu|pra minha')
  if (!nome) {
    const owes = /(?:^|\b(?:que|ai)\s+)(?:o\s+|a\s+)?([a-z]+(?:\s+(?!me\b|ta\b|esta\b|ficou\b)[a-z]+)?)\s+(?:me deve|ta me devendo|esta me devendo|ficou me devendo|ficou devendo)/.exec(t.replace(/^(anota|anote|registra|lanca)\s+(ai\s+)?/, ''))
    if (owes && !NOT_NAMES.has(owes[1].split(' ')[0])) nome = restoreCase(owes[1], original)
  }
  const desc = /\b(?:pra|para)\s+(comprar|pagar|reformar|consertar|arrumar|a reforma|o conserto|a viagem|a compra)\s+([a-z ]{2,30}?)(?=$|,|\.|\s(?:com|a|e|de|em|no|na|vence|ontem|hoje)\b)/.exec(t)
  return {
    pessoa_id: person?.id || null,
    pessoa_nome: nome,
    descricao: desc ? cap(`${desc[1]} ${desc[2]}`.trim()) : 'Empréstimo',
    valor,
    data_emprestimo: start?.iso || ctx.today,
    tipo,
    taxa,
    parcelas: parcelas && parcelas >= 2 ? Math.floor(parcelas) : null,
    vencimento: due?.iso || null,
    atraso_tipo: perday ? (perday.kind === 'perday_percent' ? 'daily_percent' : 'fixed_daily') as LateFeeType : null,
    atraso_valor: perday?.value || null,
    tolerancia_dias: tol ? Number(tol[1] || tol[4]) : null,
  }
}

function buildPayment(t: string, original: string, ctx: BrainCtx): VoicePayment {
  const ns = numbers(t)
  const dates = findDates(t, ctx.today, () => 'past')
  const inDate = (n: Num) => dates.some(d => n.index >= d.index && n.index < d.end)
  const money = ns.filter(n => !inDate(n) && (n.kind === 'money' || n.kind === 'plain'))
  const person = matchPerson(t, ctx.people)
  let nome = person?.full_name || ''
  if (!nome) {
    const before = /^(?:(?:o|a|seu|dona|sr|o seu|a dona)\s+)?([a-z]+(?:\s+(?!me\b|ja\b)[a-z]+)?)\s+(?:ja\s+)?(?:me\s+)?(?:pagou|devolveu|quitou|acertou|depositou|transferiu|mandou|fez)/.exec(t)
    nome = before && !NOT_NAMES.has(before[1].split(' ')[0]) ? restoreCase(before[1], original) : nameAfter(t, original, 'do|da|de')
  }
  const quitou = /\b(quitou|pagou tudo|acertou tudo|pagou o resto|terminou de pagar|liquidou|zerou|pagou o que devia|pagou toda|pagou td|tudo que devia)\b/.test(t)
  const meio = /\b(pix|dinheiro|especie|transferencia|ted|doc|cartao|boleto|deposito)\b/.exec(t)
  // escolhe o empréstimo pelo título, se a pessoa tiver mais de um
  let registro: string | null = null
  if (person) {
    const own = ctx.openLoans.filter(l => l.person_id === person.id)
    if (own.length === 1) registro = own[0].id
    else for (const l of own) {
      const words = norm(l.title).split(' ').filter(w => w.length > 3 && w !== 'emprestimo')
      if (words.some(w => t.includes(w))) { registro = l.id; break }
    }
  }
  return {
    pessoa_id: person?.id || null,
    pessoa_nome: nome,
    registro_id: registro,
    valor: mainAmount(money) || null,
    quitou_tudo: quitou,
    data: dates[0]?.iso || ctx.today,
    observacao: meio ? ({ pix: 'Pix', dinheiro: 'Dinheiro', especie: 'Dinheiro', transferencia: 'Transferência', ted: 'Transferência', doc: 'Transferência', cartao: 'Cartão', boleto: 'Boleto', deposito: 'Depósito' } as Record<string, string>)[meio[1]] : null,
  }
}

const EXPENSE_FILLER = /\b(eu|hoje|ontem|anteontem|reais|real|r\$|conto|contos|um|uma|uns|umas|o|a|os|as|com|de|do|da|no|na|em|pra|para|pro|anota|anote|ai|aqui|por favor|favor|registra|registrar|lanca|lancar|ja|so|mais|que|e)\b/g
function buildExpense(t: string, original: string, ctx: BrainCtx): VoiceExpense {
  const ns = numbers(t)
  const dates = findDates(t, ctx.today, () => 'past')
  const inDate = (n: Num) => dates.some(d => n.index >= d.index && n.index < d.end)
  const money = ns.filter(n => !inDate(n) && (n.kind === 'money' || n.kind === 'plain'))
  let rest = t
  for (const d of [...dates].reverse()) rest = rest.slice(0, d.index) + ' ' + rest.slice(d.end)
  rest = rest.replace(/\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d+)?/g, ' ')
    .replace(/\b(gastei|gasto|gastou|gastamos|paguei|comprei|comprou|compramos|despesa|despesas|saiu|torrei|nova|novo|registrar|registra|anota|anote|minha|meu|empresa)\b/g, ' ')
  // mantém "conta de luz", "plano de saúde"
  const keep = /\b(conta de [a-z]+|plano de saude|troca de oleo|material de construcao|lava jato)\b/.exec(rest)
  let desc = keep ? keep[1] : rest.replace(EXPENSE_FILLER, ' ').replace(/[,.]/g, ' ').replace(/\s+/g, ' ').trim()
  if (keep) { const extra = rest.replace(keep[1], ' ').replace(EXPENSE_FILLER, ' ').replace(/[,.]/g, ' ').replace(/\s+/g, ' ').trim(); if (extra && extra.split(' ').length <= 2) desc = `${keep[1]} ${extra}` }
  const biz = matchBusiness(t, ctx.businesses)
  if (biz) desc = desc.replace(new RegExp(norm(biz.name).split(' ').filter(w => w.length > 2).map(w => `\\b${w}\\b`).join('|') || '$^', 'g'), ' ').replace(/\b(empresa|da|do|de)\s*$/, '').replace(/\s+/g, ' ').trim() || desc
  return { descricao: cap(restoreWords(desc.split(' ').slice(0, 6).join(' '), original)), valor: mainAmount(money), categoria: categoryOf(t), data: dates[0]?.iso || ctx.today, empresa_id: biz?.id || null }
}

function buildIncome(t: string, original: string, ctx: BrainCtx): VoiceIncome {
  const ns = numbers(t)
  const dates = findDates(t, ctx.today, () => 'past')
  const inDate = (n: Num) => dates.some(d => n.index >= d.index && n.index < d.end)
  const money = ns.filter(n => !inDate(n) && (n.kind === 'money' || n.kind === 'plain'))
  const biz = matchBusiness(t, ctx.businesses)
  const categoria = incomeCategoryOf(t)
  let rest = t
  for (const d of [...dates].reverse()) rest = rest.slice(0, d.index) + ' ' + rest.slice(d.end)
  rest = rest.replace(/\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d+)?/g, ' ')
    .replace(/\b(recebi|recebemos|ganhei|entrou|caiu|faturei|faturou|faturamos|lucrei|rendeu|me pagaram|pagaram|na conta|meu|minha|nossa|nosso|registra|registrar|anota|anote|entrada|uma|um|ai)\b/g, ' ')
  if (biz) rest = rest.replace(new RegExp(norm(biz.name).split(' ').map(w => `\\b${w}\\b`).join('|'), 'g'), ' ')
  let desc = rest.replace(EXPENSE_FILLER, ' ').replace(/[,.]/g, ' ').replace(/\s+/g, ' ').trim()
  rest = rest.replace(/\b(fiz|fez|uma|venda|vendas|vendi|vendeu|vendemos|por)\b/g, ' ')
  desc = rest.replace(EXPENSE_FILLER, ' ').replace(/[,.]/g, ' ').replace(/\s+/g, ' ').trim()
  if (/\bvend(i|eu|emos|a|as)\b/.test(t)) desc = desc ? `Venda de ${desc}` : 'Venda'
  if (categoria === 'Salário') desc = /\b(13o|decimo terceiro)\b/.test(t) ? '13º salário' : /\bferias\b/.test(t) ? 'Férias' : /\bplr\b/.test(t) ? 'PLR' : /\bbonus\b/.test(t) ? 'Bônus' : 'Salário'
  if (!desc || desc.split(' ').length > 6) desc = categoria === 'Outros' ? 'Entrada' : categoria
  return { descricao: cap(restoreWords(desc, original)), valor: mainAmount(money), categoria, data: dates[0]?.iso || ctx.today, empresa_id: biz?.id || null, empresa_nome: biz?.name || null }
}

function buildBusiness(t: string, original: string): VoiceBusiness {
  const tipo: VoiceBusiness['tipo'] = /\bmei\b/.test(t) ? 'mei' : /\b(freela|freelance|autonomo|por conta|bico)\b/.test(t) ? 'autonomo' : 'empresa'
  const m = /\b(?:empresa|firma|negocio|mei|cnpj)\s+(?:chamada |que se chama |se chama |de nome |com o nome |com nome |nome )?([a-z0-9]+(?:\s+[a-z0-9]+){0,4})/.exec(t)
    || /\b(?:se chama|chamada)\s+([a-z0-9]+(?:\s+[a-z0-9]+){0,4})/.exec(t)
    || /\b(loja\s+[a-z0-9]+(?:\s+[a-z0-9]+){0,3})/.exec(t)
  const words: string[] = []
  for (const w of (m ? m[1].split(' ') : [])) { if (words.length && /^(com|e|que|tipo|no|na|cnpj|mei|ai|anota)$/.test(w)) break; if (!words.length && /^(a|o|minha|meu|nova|novo|uma|um)$/.test(w)) continue; words.push(w) }
  return { nome: restoreCase(words.join(' '), original), tipo }
}

function askFor(p: Pending): AssistantAction {
  const q: Record<string, string> = {
    'registrar_emprestimo:valor': `Qual foi o valor emprestado${p.input && 'pessoa_nome' in p.input && p.input.pessoa_nome ? ` para ${p.input.pessoa_nome}` : ''}?`,
    'registrar_emprestimo:pessoa': 'Para quem foi o empréstimo?',
    'registrar_recebimento:valor': `Quanto ${p.input && 'pessoa_nome' in p.input && p.input.pessoa_nome ? p.input.pessoa_nome : 'a pessoa'} pagou? Se pagou tudo, diga "tudo".`,
    'registrar_recebimento:pessoa': 'Quem fez esse pagamento?',
    'registrar_despesa:valor': 'Qual foi o valor da despesa?',
    'registrar_despesa:descricao': 'Com o que foi esse gasto?',
    'cadastrar_pessoa:pessoa': 'Qual é o nome da pessoa?',
    'registrar_entrada:valor': 'Qual foi o valor que entrou?',
    'cadastrar_empresa:nome': 'Qual é o nome da empresa?',
  }
  return { action: 'perguntar', input: { mensagem: q[`${p.action}:${p.falta}`] || 'Pode me dar mais detalhes?', pendente: p } }
}

/** Confere se a ação está completa; se faltar algo, pergunta. */
function complete(a: AssistantAction): AssistantAction {
  if (a.action === 'registrar_emprestimo') {
    if (!a.input.pessoa_id && !a.input.pessoa_nome) return askFor({ action: a.action, input: a.input, falta: 'pessoa' })
    if (!(a.input.valor > 0)) return askFor({ action: a.action, input: a.input, falta: 'valor' })
  }
  if (a.action === 'registrar_recebimento') {
    if (!a.input.pessoa_id && !a.input.pessoa_nome) return askFor({ action: a.action, input: a.input, falta: 'pessoa' })
    if (!a.input.quitou_tudo && !(Number(a.input.valor) > 0)) return askFor({ action: a.action, input: a.input, falta: 'valor' })
  }
  if (a.action === 'registrar_despesa') {
    if (!(a.input.valor > 0)) return askFor({ action: a.action, input: a.input, falta: 'valor' })
    if (!a.input.descricao) return askFor({ action: a.action, input: a.input, falta: 'descricao' })
  }
  if (a.action === 'cadastrar_pessoa' && !a.input.nome) return askFor({ action: a.action, input: a.input, falta: 'pessoa' })
  if (a.action === 'registrar_entrada' && !(a.input.valor > 0)) return askFor({ action: a.action, input: a.input, falta: 'valor' })
  if (a.action === 'cadastrar_empresa' && !a.input.nome) return askFor({ action: a.action, input: a.input, falta: 'nome' })
  return a
}

/** Continua um pedido incompleto com a resposta da pessoa. */
function continuePending(p: Pending, t: string, original: string, ctx: BrainCtx): AssistantAction | null {
  if (p.falta === 'valor') {
    const n = firstMoney(numbers(t))
    if (p.action === 'registrar_recebimento' && /\b(tudo|todo|total|quitou|o resto|inteiro)\b/.test(t)) return complete({ action: p.action, input: { ...(p.input as VoicePayment), quitou_tudo: true } })
    if (!n) return null
    if (p.action === 'registrar_emprestimo') return complete({ action: p.action, input: { ...(p.input as VoiceLoan), valor: n.value } })
    if (p.action === 'registrar_recebimento') return complete({ action: p.action, input: { ...(p.input as VoicePayment), valor: n.value } })
    if (p.action === 'registrar_despesa') return complete({ action: p.action, input: { ...(p.input as VoiceExpense), valor: n.value } })
    if (p.action === 'registrar_entrada') return complete({ action: p.action, input: { ...(p.input as VoiceIncome), valor: n.value } })
  }
  if (p.falta === 'pessoa') {
    const person = matchPerson(t, ctx.people)
    const raw = restoreCase(t.replace(/^(e |foi |pro |pra |para |o |a |do |da |de |com o |com a |chama |se chama |nome e |o nome e )+/, '').replace(/[^a-z ]/g, '').trim().split(' ').slice(0, 4).join(' '), original)
    const nome = person?.full_name || raw
    if (!nome) return null
    if (p.action === 'cadastrar_pessoa') return complete({ action: p.action, input: { nome, telefone: p.input.telefone || null } })
    if (p.action === 'registrar_emprestimo') return complete({ action: p.action, input: { ...(p.input as VoiceLoan), pessoa_id: person?.id || null, pessoa_nome: nome } })
    if (p.action === 'registrar_recebimento') {
      const own = person ? ctx.openLoans.filter(l => l.person_id === person.id) : []
      return complete({ action: p.action, input: { ...(p.input as VoicePayment), pessoa_id: person?.id || null, pessoa_nome: nome, registro_id: own.length === 1 ? own[0].id : null } })
    }
  }
  if (p.falta === 'nome' && p.action === 'cadastrar_empresa') {
    const nome = restoreCase(t.replace(/^(e |o nome e |se chama |chama |chamada |a |o )+/, '').replace(/[^a-z0-9 ]/g, '').trim().split(' ').slice(0, 5).join(' '), original)
    return nome ? complete({ action: p.action, input: { nome, tipo: p.input.tipo || 'empresa' } }) : null
  }
  if (p.falta === 'descricao' && p.action === 'registrar_despesa') {
    const desc = t.replace(EXPENSE_FILLER, ' ').replace(/\s+/g, ' ').trim()
    if (!desc) return null
    return complete({ action: p.action, input: { ...(p.input as VoiceExpense), descricao: cap(desc), categoria: categoryOf(t) } })
  }
  return null
}

// ---------------------------------------------------------------- entrada principal
export function think(text: string, ctx: BrainCtx, pending?: Pending | null): AssistantAction {
  const original = text.trim()
  const t = wordsToDigits(norm(original)).replace(/[.,](?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim()
  if (!t) return { action: 'conversa', input: { mensagem: 'Pode falar, estou ouvindo.', sugestoes: SUGGEST.slice(0, 3) } }

  if (pending) {
    if (RE.cancel.test(t)) return { action: 'conversa', input: { mensagem: 'Tudo bem, cancelei. Quer fazer outra coisa?', sugestoes: SUGGEST.slice(0, 3) } }
    const looksNew = RE.loan.test(t) || RE.owes.test(t) || RE.expense.test(t) || RE.question.test(t) || (RE.payment.test(t) && /\d/.test(t))
    if (!looksNew) {
      const done = continuePending(pending, t, original, ctx)
      if (done) return done
      return askFor(pending)
    }
  }

  if (RE.help.test(t)) return { action: 'conversa', input: { mensagem: HELP, sugestoes: SUGGEST } }
  if (RE.who.test(t)) return { action: 'conversa', input: { mensagem: 'Eu sou o assessor do NEXUS FINANCE. Funciono aqui dentro do app, sem internet, e anoto tudo o que você me pedir sobre seus empréstimos e gastos.', sugestoes: SUGGEST.slice(0, 3) } }
  if (RE.borrowed.test(t)) return { action: 'conversa', input: { mensagem: 'Por enquanto eu controlo o dinheiro que você empresta e o que você gasta. Para algo que você pegou emprestado, registre como despesa quando pagar.', sugestoes: ['Gastei 200 pagando o João'] } }

  // Navegação e relatórios
  if (RE.report.test(t) && !queryOf(t)) return { action: 'abrir_relatorio', input: { mes: findMonth(t, ctx.today) || ctx.today.slice(0, 7) } }
  if (RE.nav.test(t)) { const s = SCREENS.find(([, re]) => re.test(t)); if (s) return s[0] === 'reports' ? { action: 'abrir_relatorio', input: { mes: findMonth(t, ctx.today) || ctx.today.slice(0, 7) } } : { action: 'navegar', input: { tela: s[0] } } }

  // Perguntas
  const isQuestion = RE.question.test(t) || /\?$/.test(original)
  if (isQuestion) {
    const biz = matchBusiness(t, ctx.businesses)
    if (biz && /\b(fatur\w*|lucr\w*|vend\w*|gast\w*|custo\w*|resultado|ganh\w*|entrou|como (esta|vai|ta)|deu)\b/.test(t)) return { action: 'consultar', input: { tipo: 'empresa_resumo', empresa_id: biz.id, empresa_nome: biz.name, mes: findMonth(t, ctx.today) } }
    const person = matchPerson(t, ctx.people)
    if (person && /\b(deve|devendo|falta|pendente|saldo|divida|esta devendo|tem pra pagar)\b/.test(t)) return { action: 'consultar', input: { tipo: 'saldo_pessoa', pessoa_id: person.id, pessoa_nome: person.full_name } }
    if (person && /\b(pagou|devolveu|recebi|ja me deu|me deu)\b/.test(t)) return { action: 'consultar', input: { tipo: 'pago_pessoa', pessoa_id: person.id, pessoa_nome: person.full_name, mes: findMonth(t, ctx.today) } }
    const q = queryOf(t)
    if (q) return { action: 'consultar', input: { tipo: q, mes: findMonth(t, ctx.today) } }
    if (person) return { action: 'consultar', input: { tipo: 'saldo_pessoa', pessoa_id: person.id, pessoa_nome: person.full_name } }
    if (/\b(deve|devendo)\b/.test(t)) {
      const nome = nameAfter(t, original, 'o|a|que o|que a')
      if (nome) return { action: 'consultar', input: { tipo: 'saldo_pessoa', pessoa_id: null, pessoa_nome: nome } }
    }
  }

  // Ações
  if (RE.company.test(t)) return complete({ action: 'cadastrar_empresa', input: buildBusiness(t, original) })
  if (RE.person.test(t) && !RE.loan.test(t)) {
    const phone = /(\(?\d{2}\)?\s*9?\d{4}[-\s]?\d{4})/.exec(original)
    const nameText = t.replace(/(\(?\d{2}\)?\s*9?\d{4}[-\s]?\d{4})/, ' ')
    const m = /\b(?:cadastr(?:a|ar|e)|adicion(?:a|ar|e)|novo contato|nova pessoa|salva o contato|salvar contato|inclui|incluir)\s+(?:o |a |um |uma |contato |pessoa |cliente |como )*([a-z]+(?:\s+[a-z]+){0,3})/.exec(nameText)
    const words: string[] = []
    for (const w of (m ? m[1].split(' ') : [])) { if (words.length && STOP_AFTER_NAME.test(w) && !/^(da|de|do|dos|das)$/.test(w)) break; if (/^(e|com)$/.test(w)) break; words.push(w) }
    while (words.length && /^(da|de|do|dos|das)$/.test(words[words.length - 1])) words.pop()
    const nome = restoreCase(words.join(' '), original)
    return complete({ action: 'cadastrar_pessoa', input: { nome, telefone: phone ? phone[1] : null } })
  }
  const isLoanText = (RE.loan.test(t) || RE.owes.test(t)) && !/\b(me emprestou)\b/.test(t)
  if (!isLoanText && !/\b(paguei|gastei|comprei)\b/.test(t)) {
    const person = matchPerson(t, ctx.people)
    const personHasLoan = !!person && ctx.openLoans.some(l => l.person_id === person.id)
    const biz = matchBusiness(t, ctx.businesses)
    const strong = STRONG_INCOME.test(t)
    const mentionsLoan = /\bemprestimo\b/.test(t)
    if (!mentionsLoan && (strong || (biz && INCOME_VERB.test(t))) && !(personHasLoan && /\b(pagou|devolveu|quitou|acertou|depositou)\b/.test(t) && !/\b(salario|venda|vendi|servico|comissao|cliente|freela)\b/.test(t)))
      return complete({ action: 'registrar_entrada', input: buildIncome(t, original, ctx) })
    // "recebi 500" sem dizer de quê nem de quem tem empréstimo: pergunta.
    if (!mentionsLoan && /\b(recebi|entrou|caiu|recebemos)\b/.test(t) && !personHasLoan && !/\b(quitou|pagou tudo)\b/.test(t)) {
      const n = firstMoney(numbers(t))
      const v = n ? String(n.value) : ''
      return { action: 'conversa', input: { mensagem: `Esse dinheiro${n ? ` de ${n.value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}` : ''} foi uma entrada (salário, venda, serviço…) ou o pagamento de um empréstimo?`, sugestoes: [`Recebi ${v} de salário`.replace('  ', ' '), `Recebi ${v} de uma venda`.replace('  ', ' '), `Recebi ${v} de serviço`.replace('  ', ' '), `${original.replace(/[.!?]+$/, '')} de empréstimo`] } }
    }
  }
  if (isLoanText) return complete({ action: 'registrar_emprestimo', input: buildLoan(t, original, ctx) })
  if (RE.payment.test(t) && !/\b(eu paguei|paguei)\b/.test(t)) return complete({ action: 'registrar_recebimento', input: buildPayment(t, original, ctx) })
  if (RE.expense.test(t)) return complete({ action: 'registrar_despesa', input: buildExpense(t, original, ctx) })

  // Conversa
  if (RE.thanks.test(t)) return { action: 'conversa', input: { mensagem: 'Por nada! Precisando, é só chamar.' } }
  if (RE.hello.test(t)) return { action: 'conversa', input: { mensagem: 'Oi! Sou o seu assessor financeiro. O que vamos anotar hoje?', sugestoes: SUGGEST.slice(0, 4) } }

  // Último recurso: só um nome cadastrado -> saldo dele; só um valor -> pergunta o que é.
  const person = matchPerson(t, ctx.people)
  if (person) return { action: 'consultar', input: { tipo: 'saldo_pessoa', pessoa_id: person.id, pessoa_nome: person.full_name } }
  const n = firstMoney(numbers(t))
  if (n && categoryOf(t) !== 'Outros') return complete({ action: 'registrar_despesa', input: buildExpense(t, original, ctx) })
  if (!n && /^[a-z]+( [a-z]+){0,2}$/.test(t) && !NOT_NAMES.has(t.split(' ')[0]) && t.length >= 3) {
    const nome = restoreCase(t, original)
    return { action: 'conversa', input: { mensagem: `Não achei ${nome} nas suas pessoas. Quer cadastrar?`, sugestoes: [`Cadastrar ${nome}`, `Emprestei 100 pro ${nome}`] } }
  }
  if (n) return { action: 'nao_entendi', input: { mensagem: `${n.value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} de quê? Foi dinheiro que entrou, que saiu ou um empréstimo?`, sugestoes: [`Ganhei ${n.value}`, `Gastei ${n.value}`, `Emprestei ${n.value}`] } }
  return { action: 'nao_entendi', input: { mensagem: 'Ainda não sei fazer isso. Você pode me pedir, por exemplo:', sugestoes: SUGGEST } }
}
