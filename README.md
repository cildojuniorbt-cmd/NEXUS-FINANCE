# NEXUS FINANCE

Gerenciador financeiro pessoal para organizar valores emprestados, pessoas, juros configurados, pagamentos parciais, recebimentos e despesas.

## Stack
- React + TypeScript + Vite
- Supabase Auth + PostgreSQL com Row Level Security
- PWA responsiva (preparação inicial)

## Configuração
1. Copie `.env.example` para `.env.local`.
2. Preencha a URL do projeto Supabase e a chave publishable.
3. Execute `npm install` e `npm run dev`.

Nunca coloque chaves `service_role` ou secret no navegador. A chave publishable é usada junto com autenticação e políticas RLS.

## Estado
Primeira estrutura do frontend. Recursos financeiros dependem de autenticação e usam as tabelas já criadas no projeto Supabase NEXUS-FINANCE. Firebase não substitui o banco financeiro; integrações de notificações podem ser adicionadas posteriormente.
## Recursos do painel
- Pessoas, valores emprestados, recebimentos e despesas com **cadastro, edição e exclusão**.
- **Detalhes de cada registro**: saldo, juros, atraso, parcelas e lista de recebimentos (com exclusão).
- Recebimento com **data, observação** e botão "Quitar tudo".
- **Filtros** (pendentes, atrasados, quitados), **alertas de vencimento** no sino e aviso de atraso na visão geral.
- **Relatórios** por mês: recebido, despesas, resultado, saldo por pessoa, despesas por categoria e **exportação CSV** (abre no Excel).
- **PWA**: pode ser instalado na tela inicial do celular (`public/manifest.webmanifest` e `public/sw.js`). O service worker guarda só os arquivos do app, nunca os dados do Supabase.

## Testes
`npm test` roda os testes de cálculo (`tests/`).

## Assistente de voz

Botão **Falar** (canto inferior direito): a pessoa fala ou digita o pedido, o app mostra um cartão editável e só grava ao tocar em **Confirmar**.

Entende: registrar empréstimo (cadastra a pessoa se for nova), recebimento, despesa e pessoa; consultar quanto alguém deve, quem está atrasado, total a receber, próximos vencimentos e resumo do mês; abrir relatório.

- Fala → texto: reconhecimento de voz do navegador (Chrome/Edge/Android; no iPhone pode variar). Sem suporte, dá para digitar.
- Texto → ação: Edge Function `supabase/functions/assistente` chama a API da Anthropic com *tool use*. A função **não grava dados**; quem grava é o app, com a sessão do usuário (RLS).
- Consultas são respondidas pelo app com os números calculados localmente (a IA só identifica a pergunta).

### Ativar

1. Rodar `supabase/migrations/20261215120000_assistant_usage.sql` no SQL Editor (contador de uso diário).
2. Supabase → **Edge Functions** → **Deploy a new function** → **Via Editor**, nome `assistente`, colar `supabase/functions/assistente/index.ts` e publicar.
3. Supabase → **Edge Functions → Secrets**: `ANTHROPIC_API_KEY` (obrigatório). Opcionais: `ASSISTANT_MODEL` (padrão `claude-haiku-5-5`) e `ASSISTANT_DAILY_LIMIT` (padrão 60 comandos por usuário por dia).

Sem a chave, o botão aparece e o app avisa que o assistente ainda não foi ativado.
