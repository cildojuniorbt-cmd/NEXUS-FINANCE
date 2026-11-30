-- NEXUS FINANCE | Juros, parcelas e cobrança por atraso — opcionais e configuráveis
--
-- O que esta migração faz:
--   1. Cria a tabela user_settings (uma linha por usuário) com RLS.
--   2. Adiciona colunas de juros em receivables.
--
-- O que esta migração NÃO faz:
--   - Não executa UPDATE/DELETE em nenhum dado existente.
--   - Não altera monthly_interest_rate, principal, payments ou status.
--   - Empréstimos já cadastrados recebem interest_enabled = false e
--     late_fee_enabled = false (valores padrão das novas colunas). Ou seja:
--     continuam exatamente como hoje — saldo = principal menos pagamentos — e a
--     taxa antiga permanece apenas como informação.
--
-- Pode ser executada mais de uma vez (idempotente).

-- 1) Preferências do usuário -------------------------------------------------
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  use_interest boolean not null default false,
  default_interest_rate numeric(9,4) not null default 0
    check (default_interest_rate >= 0 and default_interest_rate <= 1000),
  default_interest_mode text not null default 'simple'
    check (default_interest_mode in ('simple', 'compound', 'fixed')),
  default_interest_period text not null default 'monthly'
    check (default_interest_period in ('monthly', 'daily')),
  default_interest_base text not null default 'balance'
    check (default_interest_base in ('original', 'balance')),
  default_late_fee_enabled boolean not null default false,
  default_late_fee_type text not null default 'fixed_day'
    check (default_late_fee_type in ('fixed_day', 'percent_day')),
  default_late_fee_value numeric(12,4) not null default 0 check (default_late_fee_value >= 0),
  default_late_grace_days integer not null default 0 check (default_late_grace_days between 0 and 365),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Caso a tabela já exista de uma versão anterior desta migração:
alter table public.user_settings
  add column if not exists default_late_fee_enabled boolean not null default false,
  add column if not exists default_late_fee_type text not null default 'fixed_day',
  add column if not exists default_late_fee_value numeric(12,4) not null default 0,
  add column if not exists default_late_grace_days integer not null default 0;

alter table public.user_settings enable row level security;

drop policy if exists "user_settings_select_own" on public.user_settings;
create policy "user_settings_select_own" on public.user_settings
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "user_settings_insert_own" on public.user_settings;
create policy "user_settings_insert_own" on public.user_settings
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "user_settings_update_own" on public.user_settings;
create policy "user_settings_update_own" on public.user_settings
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 2) Juros por empréstimo ----------------------------------------------------
alter table public.receivables
  add column if not exists interest_enabled boolean not null default false,
  add column if not exists interest_mode text,
  add column if not exists interest_period text,
  add column if not exists interest_base text,
  add column if not exists installments integer,
  add column if not exists late_fee_enabled boolean not null default false,
  add column if not exists late_fee_type text,
  add column if not exists late_fee_value numeric(12,4),
  add column if not exists late_grace_days integer not null default 0;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'receivables_interest_mode_check') then
    alter table public.receivables add constraint receivables_interest_mode_check
      check (interest_mode is null or interest_mode in ('simple', 'compound', 'fixed'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'receivables_interest_period_check') then
    alter table public.receivables add constraint receivables_interest_period_check
      check (interest_period is null or interest_period in ('monthly', 'daily'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'receivables_interest_base_check') then
    alter table public.receivables add constraint receivables_interest_base_check
      check (interest_base is null or interest_base in ('original', 'balance'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'receivables_installments_check') then
    alter table public.receivables add constraint receivables_installments_check
      check (installments is null or installments between 1 and 360);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'receivables_late_fee_check') then
    alter table public.receivables add constraint receivables_late_fee_check
      check (
        (late_fee_type is null or late_fee_type in ('fixed_day', 'percent_day'))
        and (late_fee_value is null or late_fee_value >= 0)
        and late_grace_days between 0 and 365
        and (not late_fee_enabled or (late_fee_type is not null and late_fee_value is not null))
      );
  end if;
  -- Empréstimo com juros precisa ter modalidade definida.
  if not exists (select 1 from pg_constraint where conname = 'receivables_interest_enabled_mode_check') then
    alter table public.receivables add constraint receivables_interest_enabled_mode_check
      check (not interest_enabled or interest_mode is not null);
  end if;
end $$;

comment on column public.receivables.interest_enabled is
  'true = saldo calculado com juros pelo app. false = sem juros calculados (monthly_interest_rate, se houver, é apenas informativa).';
comment on column public.receivables.installments is
  'Número de parcelas mensais (null = sem parcelas). A 1ª vence em due_date (ou 1 mês após start_date).';
comment on column public.receivables.late_fee_enabled is
  'true = cobra por dia de atraso (late_fee_type/late_fee_value) após late_grace_days de tolerância.';
