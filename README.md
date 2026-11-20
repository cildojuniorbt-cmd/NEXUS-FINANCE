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