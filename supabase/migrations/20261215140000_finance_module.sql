-- NEXUS FINANCE | Finanças do dia a dia (independente dos empréstimos)
--
-- Cria:
--   businesses  empresas / fontes de renda do usuário (loja, MEI, freela...)
--   incomes     entradas de dinheiro (salário, vendas, serviços, comissões...)
-- Acrescenta:
--   expenses.business_id  despesa ligada a uma empresa (null = pessoal)
--
-- Segurança: RLS em tudo; cada usuário só vê e altera as próprias linhas, e só pode
-- ligar uma entrada/despesa a uma empresa que seja dele.
-- Não altera nem apaga dados existentes: despesas antigas ficam como "pessoal".
-- Pode ser executada mais de uma vez.

-- 1) Empresas -------------------------------------------------------------------
create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  kind text not null default 'empresa' check (kind in ('empresa', 'mei', 'autonomo', 'outro')),
  document text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists businesses_user_idx on public.businesses (user_id);
alter table public.businesses enable row level security;
drop policy if exists businesses_owner_all on public.businesses;
create policy businesses_owner_all on public.businesses
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Uma empresa pertence ao usuário logado? (usada nas políticas abaixo)
create or replace function public.owns_business(b uuid)
returns boolean language sql stable security invoker set search_path = public as $$
  select b is null or exists (select 1 from public.businesses x where x.id = b and x.user_id = (select auth.uid()))
$$;

-- 2) Entradas -------------------------------------------------------------------
create table if not exists public.incomes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  business_id uuid references public.businesses (id) on delete set null,
  description text not null check (length(trim(description)) > 0),
  amount numeric(14,2) not null check (amount > 0),
  category text not null default 'Outros',
  income_date date not null default current_date,
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists incomes_user_date_idx on public.incomes (user_id, income_date desc);
alter table public.incomes enable row level security;
drop policy if exists incomes_owner_all on public.incomes;
create policy incomes_owner_all on public.incomes
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and public.owns_business(business_id));

-- 3) Despesas ligadas a empresa -------------------------------------------------
alter table public.expenses
  add column if not exists business_id uuid references public.businesses (id) on delete set null;
create index if not exists expenses_business_idx on public.expenses (business_id);
-- Política adicional (restritiva): a empresa da despesa precisa ser do próprio usuário.
-- A política existente expenses_owner_all continua valendo; esta só soma a checagem.
drop policy if exists expenses_business_owned_ins on public.expenses;
create policy expenses_business_owned_ins on public.expenses
  as restrictive for insert to authenticated
  with check (public.owns_business(business_id));
drop policy if exists expenses_business_owned_upd on public.expenses;
create policy expenses_business_owned_upd on public.expenses
  as restrictive for update to authenticated
  using (true)
  with check (public.owns_business(business_id));
