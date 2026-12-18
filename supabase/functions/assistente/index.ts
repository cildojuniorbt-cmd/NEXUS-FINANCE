// NEXUS FINANCE | Assistente de voz
// Recebe o texto falado pelo usuário e devolve UMA ação estruturada para o app confirmar.
// Esta função NÃO grava nada nos dados financeiros: quem salva é o app, depois que a
// pessoa toca em "Confirmar", usando a sessão dela (RLS do Supabase).
//
// Segredos necessários (Supabase → Edge Functions → Secrets):
//   ANTHROPIC_API_KEY        chave da API da Anthropic (obrigatório)
//   ASSISTANT_MODEL          opcional, padrão: claude-haiku-5-5
//   ASSISTANT_DAILY_LIMIT    opcional, comandos por usuário por dia, padrão: 60
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já existem em toda Edge Function.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

const CATEGORIES = ['Geral', 'Moradia', 'Alimentação', 'Transporte', 'Saúde', 'Contas', 'Lazer', 'Outros']
const ISO_DATE = { type: 'string', description: 'Data no formato AAAA-MM-DD' }
const PERSON = {
  pessoa_id: { type: ['string', 'null'], description: 'id da pessoa na lista, se ela já existir; null se for nova ou desconhecida' },
  pessoa_nome: { type: 'string', description: 'Nome da pessoa como foi dito' },
}

const TOOLS = [
  {
    name: 'registrar_emprestimo',
    description: 'O usuário emprestou dinheiro para alguém.',
    input_schema: {
      type: 'object',
      properties: {
        ...PERSON,
        descricao: { type: 'string', description: 'Descrição curta. Se não foi dita, use "Empréstimo".' },
        valor: { type: 'number', description: 'Valor emprestado em reais' },
        data_emprestimo: { ...ISO_DATE, description: 'Data em que emprestou. Padrão: hoje.' },
        tipo: {
          type: 'string',
          enum: ['sem_juros', 'juros_todo_mes', 'valor_fixo'],
          description: 'sem_juros: não cobra juros. juros_todo_mes: X% ao mês e a pessoa paga os juros todo mês. valor_fixo: X% a mais, uma vez só (ex.: emprestou 1000 e recebe 1200 = 20%). Se não mencionou juros, use sem_juros.',
        },
        taxa: { type: ['number', 'null'], description: 'Percentual (ex.: 5 para 5%). null se sem juros.' },
        parcelas: { type: ['integer', 'null'], description: 'Número de parcelas, se for parcelado' },
        vencimento: { type: ['string', 'null'], description: 'AAAA-MM-DD. Data para pagar tudo ou da 1ª parcela, se dita.' },
        atraso_tipo: { type: ['string', 'null'], enum: ['fixed_daily', 'daily_percent', null], description: 'Cobrança por dia de atraso, se mencionada: fixed_daily (R$ por dia) ou daily_percent (% por dia)' },
        atraso_valor: { type: ['number', 'null'] },
        tolerancia_dias: { type: ['integer', 'null'] },
      },
      required: ['pessoa_nome', 'valor', 'tipo'],
    },
  },
  {
    name: 'registrar_recebimento',
    description: 'Alguém pagou ao usuário um valor de um empréstimo.',
    input_schema: {
      type: 'object',
      properties: {
        ...PERSON,
        registro_id: { type: ['string', 'null'], description: 'id do empréstimo na lista, se der para saber qual; senão null' },
        valor: { type: ['number', 'null'], description: 'Valor recebido. null se disse que quitou tudo.' },
        quitou_tudo: { type: 'boolean', description: 'true se disse que pagou tudo / quitou' },
        data: { ...ISO_DATE, description: 'Data do pagamento. Padrão: hoje.' },
        observacao: { type: ['string', 'null'], description: 'Ex.: Pix, dinheiro' },
      },
      required: ['pessoa_nome', 'quitou_tudo'],
    },
  },
  {
    name: 'registrar_despesa',
    description: 'O usuário gastou dinheiro com algo.',
    input_schema: {
      type: 'object',
      properties: {
        descricao: { type: 'string' },
        valor: { type: 'number' },
        categoria: { type: 'string', enum: CATEGORIES },
        data: { ...ISO_DATE, description: 'Padrão: hoje.' },
      },
      required: ['descricao', 'valor', 'categoria'],
    },
  },
  {
    name: 'cadastrar_pessoa',
    description: 'Cadastrar um novo contato.',
    input_schema: {
      type: 'object',
      properties: { nome: { type: 'string' }, telefone: { type: ['string', 'null'] } },
      required: ['nome'],
    },
  },
  {
    name: 'consultar',
    description: 'Uma pergunta sobre os dados: quanto alguém deve, quem está atrasado, quanto há a receber, resumo de um mês.',
    input_schema: {
      type: 'object',
      properties: {
        tipo: { type: 'string', enum: ['saldo_pessoa', 'atrasados', 'total_a_receber', 'resumo_mes', 'proximos_vencimentos'] },
        ...PERSON,
        mes: { type: ['string', 'null'], description: 'AAAA-MM, para resumo_mes' },
      },
      required: ['tipo'],
    },
  },
  {
    name: 'abrir_relatorio',
    description: 'Mostrar a tela de relatórios de um mês ou de todo o período.',
    input_schema: {
      type: 'object',
      properties: { mes: { type: 'string', description: 'AAAA-MM, ou "all" para todo o período' } },
      required: ['mes'],
    },
  },
  {
    name: 'nao_entendi',
    description: 'Use quando o pedido não for sobre finanças do app ou faltar informação essencial (ex.: valor).',
    input_schema: {
      type: 'object',
      properties: { mensagem: { type: 'string', description: 'Pergunta curta em português pedindo o que faltou' } },
      required: ['mensagem'],
    },
  },
]

type Ctx = {
  hoje?: string
  pessoas?: { id: string; nome: string }[]
  registros?: { id: string; pessoa_id: string; descricao: string; pendente: number }[]
}

function systemPrompt(ctx: Ctx) {
  const hoje = /^\d{4}-\d{2}-\d{2}$/.test(ctx.hoje || '') ? ctx.hoje : new Date().toISOString().slice(0, 10)
  const pessoas = (ctx.pessoas || []).slice(0, 300).map(p => `${p.id} | ${String(p.nome).slice(0, 80)}`).join('\n') || '(nenhuma)'
  const registros = (ctx.registros || []).slice(0, 300)
    .map(r => `${r.id} | pessoa ${r.pessoa_id} | ${String(r.descricao).slice(0, 80)} | pendente R$ ${Number(r.pendente).toFixed(2)}`).join('\n') || '(nenhum)'
  return `Você é o assistente do app NEXUS FINANCE, que controla empréstimos a pessoas, recebimentos e despesas.
Transforme o pedido do usuário (português do Brasil, falado) em UMA chamada de ferramenta. Nunca responda em texto livre.
Hoje é ${hoje}. Converta datas relativas ("ontem", "sexta", "dia 10") para AAAA-MM-DD; "dia 10" sem mês = próximo dia 10 a partir de hoje.
Valores: "5 mil" = 5000, "200 conto" = 200, "1.500" = 1500.
Ligue nomes às pessoas da lista mesmo com apelido ou só o primeiro nome, se não houver ambiguidade. Se não existir, pessoa_id = null.
Para recebimento, se a pessoa tiver só um empréstimo pendente, use o id dele em registro_id.
Pessoas (id | nome):
${pessoas}
Empréstimos com saldo (id | pessoa | descrição | pendente):
${registros}`
}

async function rest(path: string, init: RequestInit = {}) {
  const url = Deno.env.get('SUPABASE_URL')!
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  return fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
  })
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  // 1) Só usuários logados.
  const auth = req.headers.get('Authorization') || ''
  const supaUrl = Deno.env.get('SUPABASE_URL')!
  const userRes = await fetch(`${supaUrl}/auth/v1/user`, {
    headers: { Authorization: auth, apikey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')! },
  })
  if (!userRes.ok) return json({ error: 'unauthorized' }, 401)
  const user = await userRes.json()
  if (!user?.id) return json({ error: 'unauthorized' }, 401)

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
  if (!apiKey) return json({ error: 'not_configured' }, 503)

  let body: { text?: string; context?: Ctx }
  try { body = await req.json() } catch { return json({ error: 'bad_request' }, 400) }
  const text = String(body.text || '').trim().slice(0, 600)
  if (!text) return json({ error: 'empty' }, 400)

  // 2) Limite diário por usuário (controle de custo).
  const limit = Number(Deno.env.get('ASSISTANT_DAILY_LIMIT') || 60)
  const day = new Date().toISOString().slice(0, 10)
  const usageRes = await rest(`assistant_usage?user_id=eq.${user.id}&day=eq.${day}&select=count`)
  const usage = usageRes.ok ? await usageRes.json() : []
  const used = Number(usage?.[0]?.count || 0)
  if (used >= limit) return json({ error: 'limit', limit }, 429)
  await rest('assistant_usage?on_conflict=user_id,day', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({ user_id: user.id, day, count: used + 1 }),
  })

  // 3) Pede à IA para escolher a ação.
  const ai = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: Deno.env.get('ASSISTANT_MODEL') || 'claude-haiku-5-5',
      max_tokens: 600,
      system: systemPrompt(body.context || {}),
      tools: TOOLS,
      tool_choice: { type: 'any' },
      messages: [{ role: 'user', content: text }],
    }),
  })
  if (!ai.ok) {
    console.error('anthropic', ai.status, await ai.text())
    return json({ error: 'ai_error' }, 502)
  }
  const out = await ai.json()
  const call = (out.content || []).find((c: { type: string }) => c.type === 'tool_use')
  if (!call) return json({ action: 'nao_entendi', input: { mensagem: 'Não entendi. Pode repetir de outro jeito?' } })
  return json({ action: call.name, input: call.input, remaining: Math.max(0, limit - used - 1) })
})
