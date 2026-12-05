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
