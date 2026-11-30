-- NEXUS FINANCE | Juros, parcelas e cobrança por atraso — opcionais e configuráveis
--
-- Feita sobre o banco que já existe no projeto. Aproveita:
--   receivables.monthly_interest_rate, late_interest_mode ('none' | 'daily_percent' | 'fixed_daily'),
--   late_interest_rate, late_fee_fixed_daily; a tabela installments (parcelas);
--   user_settings.default_monthly_interest_rate, default_late_interest_mode,
--   default_late_interest_rate, default_late_fee_fixed_daily.
--
-- Acrescenta só o que falta:
--   receivables: calc_version, interest_enabled, interest_mode, interest_period,
--                interest_base, late_grace_days
--   user_settings: default_interest_enabled, default_interest_mode,
--                  default_interest_period, default_interest_base, default_late_grace_days
--
-- O que esta migração NÃO faz:
--   - Não executa UPDATE/DELETE em nenhum dado existente.
--   - Não cria nem altera políticas RLS: as políticas *_owner_all existentes
--     já cobrem as novas colunas (cada usuário só acessa as próprias linhas).
--   - Registros já existentes recebem calc_version = 0, e o app os trata exatamente
--     como antes (saldo = principal − pagamentos), sem aplicar juros nem atraso,
--     mesmo que tenham taxas preenchidas. Só registros criados pelo app novo
--     (calc_version = 1) usam o cálculo.
--
-- Pode ser executada mais de uma vez (idempotente).

-- 1) Empréstimos --------------------------------------------------------------
alter table public.receivables
  add column if not exists calc_version smallint not null default 0,
  add column if not exists interest_enabled boolean not null default false,
  add column if not exists interest_mode text,
  add column if not exists interest_period text,
  add column if not exists interest_base text,
  add column if not exists late_grace_days integer not null default 0;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'receivables_calc_version_check') then
    alter table public.receivables add constraint receivables_calc_version_check
      check (calc_version in (0, 1));
  end if;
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
  if not exists (select 1 from pg_constraint where conname = 'receivables_interest_enabled_mode_check') then
    alter table public.receivables add constraint receivables_interest_enabled_mode_check
      check (not interest_enabled or interest_mode is not null);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'receivables_late_grace_days_check') then
    alter table public.receivables add constraint receivables_late_grace_days_check
      check (late_grace_days between 0 and 365);
  end if;
end $$;

comment on column public.receivables.calc_version is
  '0 = registro anterior ao cálculo (saldo = principal − pagamentos). 1 = juros/atraso calculados pelo app conforme as colunas do registro.';
comment on column public.receivables.late_grace_days is
  'Dias de tolerância antes de começar a cobrança por atraso.';

-- 2) Sugestões do usuário -----------------------------------------------------
alter table public.user_settings
  add column if not exists default_interest_enabled boolean not null default false,
  add column if not exists default_interest_mode text not null default 'simple',
  add column if not exists default_interest_period text not null default 'monthly',
  add column if not exists default_interest_base text not null default 'balance',
  add column if not exists default_late_grace_days integer not null default 0;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'user_settings_default_interest_mode_check') then
    alter table public.user_settings add constraint user_settings_default_interest_mode_check
      check (default_interest_mode in ('simple', 'compound', 'fixed'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'user_settings_default_interest_period_check') then
    alter table public.user_settings add constraint user_settings_default_interest_period_check
      check (default_interest_period in ('monthly', 'daily'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'user_settings_default_interest_base_check') then
    alter table public.user_settings add constraint user_settings_default_interest_base_check
      check (default_interest_base in ('original', 'balance'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'user_settings_default_late_grace_days_check') then
    alter table public.user_settings add constraint user_settings_default_late_grace_days_check
      check (default_late_grace_days between 0 and 365);
  end if;
end $$;
