-- NEXUS FINANCE | Assistente de voz: contador de uso diário (controle de custo da IA)
--
-- Só a Edge Function "assistente" escreve aqui (com a service role).
-- O usuário logado pode apenas ler as próprias linhas.
-- Não altera nenhuma tabela existente. Pode ser executada mais de uma vez.

create table if not exists public.assistant_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null default current_date,
  count integer not null default 0 check (count >= 0),
  primary key (user_id, day)
);

alter table public.assistant_usage enable row level security;

drop policy if exists assistant_usage_select_own on public.assistant_usage;
create policy assistant_usage_select_own on public.assistant_usage
  for select to authenticated using ((select auth.uid()) = user_id);
