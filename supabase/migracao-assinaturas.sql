-- Passo 1.8: datas da assinatura, contacto, notas internas e histórico, para a lista de lojas do /admin.
-- Correr DEPOIS de migracao-planos.sql. Pode correr mais de uma vez.
--
-- Até haver cobrança automática (Stripe, Fase 5) estes campos são preenchidos à mão no /admin.
-- Depois passam a vir do Stripe, e estes campos ficam como cópia do que ele informa.
-- Tudo isto é só do administrador da plataforma: o dono da loja nunca lê estas tabelas.

alter table public.lojas add column if not exists assinatura_inicio date;          -- dia em que assinou
alter table public.lojas add column if not exists assinatura_dia integer;          -- dia do mês em que vence (1 a 31)
alter table public.lojas add column if not exists assinatura_vence date;           -- próximo vencimento
alter table public.lojas add column if not exists assinatura_valor integer;        -- valor da mensalidade, em centavos, na moeda da loja
alter table public.lojas add column if not exists assinatura_ciclo text not null default 'mensal';
alter table public.lojas add column if not exists contacto_nome text;
alter table public.lojas add column if not exists contacto_telefone text;

do $$ begin
  alter table public.lojas add constraint lojas_assinatura_dia_chk check (assinatura_dia is null or assinatura_dia between 1 and 31);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.lojas add constraint lojas_assinatura_valor_chk check (assinatura_valor is null or assinatura_valor between 0 and 100000000);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.lojas add constraint lojas_assinatura_ciclo_chk check (assinatura_ciclo in ('mensal', 'anual'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.lojas add constraint lojas_contacto_chk check (length(coalesce(contacto_nome, '')) <= 120 and length(coalesce(contacto_telefone, '')) <= 40);
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------- privacidade das colunas novas
-- A tabela `lojas` é de leitura pública (o cardápio precisa do nome, do estado e do plano). As colunas da
-- assinatura e do contacto NÃO podem ser lidas por visitantes nem por donos: só o servidor (chave de serviço) as lê.
-- Por isso o acesso passa a ser por coluna. Colunas novas ficam privadas por omissão.
revoke select on public.lojas from anon, authenticated;
grant select (slug, nome, moeda, limite_mesas, limite_garcons, ativo, criado_em, plano, modulos, pais)
  on public.lojas to anon, authenticated;

-- ---------------------------------------------------------------- notas internas (só o administrador)
create table if not exists public.lojas_notas (
  id        uuid primary key default gen_random_uuid(),
  loja      text not null references public.lojas (slug) on delete cascade,
  texto     text not null check (length(btrim(texto)) between 1 and 2000),
  autor     text,
  criado_em timestamptz not null default now()
);
create index if not exists lojas_notas_loja_idx on public.lojas_notas (loja, criado_em desc);

-- ---------------------------------------------------------------- histórico: quem mudou o quê (só o administrador)
create table if not exists public.lojas_historico (
  id        uuid primary key default gen_random_uuid(),
  loja      text not null references public.lojas (slug) on delete cascade,
  evento    text not null check (length(evento) between 1 and 60),
  detalhe   jsonb not null default '{}'::jsonb,
  autor     text,
  criado_em timestamptz not null default now()
);
create index if not exists lojas_historico_loja_idx on public.lojas_historico (loja, criado_em desc);

alter table public.lojas_notas enable row level security;
alter table public.lojas_historico enable row level security;

-- Só o super admin lê. A escrita é feita pelo servidor (chave de serviço), que ignora o RLS.
drop policy if exists "notas leitura admin" on public.lojas_notas;
create policy "notas leitura admin" on public.lojas_notas for select using (app_private.is_super_admin());
drop policy if exists "historico leitura admin" on public.lojas_historico;
create policy "historico leitura admin" on public.lojas_historico for select using (app_private.is_super_admin());

-- O histórico não se altera nem se apaga (a não ser que a loja seja apagada).
create or replace function app_private.historico_imutavel() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' or (tg_op = 'DELETE' and exists (select 1 from public.lojas where slug = old.loja)) then
    raise exception 'O histórico de uma loja não se altera nem se apaga.' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;
revoke execute on function app_private.historico_imutavel() from public, anon, authenticated;

drop trigger if exists lojas_historico_imutavel on public.lojas_historico;
create trigger lojas_historico_imutavel before update or delete on public.lojas_historico
  for each row execute function app_private.historico_imutavel();
