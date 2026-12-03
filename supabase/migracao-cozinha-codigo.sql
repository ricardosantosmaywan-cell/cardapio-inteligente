-- Cozinha com código curto por pessoa. Correr DEPOIS de migracao-cozinha.sql. Pode correr mais de uma vez.
-- Se voltar a correr migracao-cozinha.sql, corra este ficheiro outra vez a seguir.
--
--   - O dono autoriza o aparelho da cozinha uma vez. O aparelho guarda uma chave secreta; aqui fica só o resumo dela.
--   - Cada pessoa tem um nome e um código de 4 números, sem e-mail. Aqui fica só o código cifrado (bcrypt).
--   - O código só funciona num aparelho autorizado. Ao fim de 5 erros seguidos o aparelho espera 5 minutos.
--   - Cada troca de pessoa abre um turno (quem, desde quando, até quando) e cada "Pronto" fica com o nome.
--   - Um turno esquecido aberto fecha sozinho ao fim de 16 horas.
--   - Ninguém lê estas tabelas directamente: tudo passa pelas funções abaixo.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------- tabelas
create table if not exists public.cozinha_pessoas (
  id uuid primary key default gen_random_uuid(),
  loja text not null references public.lojas(slug) on delete cascade,
  nome text not null check (char_length(nome) between 1 and 40),
  codigo_hash text not null,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create table if not exists public.cozinha_aparelhos (
  id uuid primary key default gen_random_uuid(),
  loja text not null references public.lojas(slug) on delete cascade,
  nome text not null,
  chave_hash text not null unique,
  falhas integer not null default 0,
  bloqueado_ate timestamptz,
  criado_em timestamptz not null default now(),
  usado_em timestamptz,
  revogado_em timestamptz
);
create table if not exists public.cozinha_turnos (
  id uuid primary key default gen_random_uuid(),
  loja text not null references public.lojas(slug) on delete cascade,
  pessoa_id uuid references public.cozinha_pessoas(id) on delete set null,
  nome text not null,
  aparelho_id uuid not null references public.cozinha_aparelhos(id) on delete cascade,
  inicio timestamptz not null default now(),
  fim timestamptz
);
create table if not exists public.cozinha_prontos (
  loja text not null references public.lojas(slug) on delete cascade,
  pedido_id text not null,
  turno_id uuid not null references public.cozinha_turnos(id) on delete cascade,
  em timestamptz not null default now(),
  primary key (loja, pedido_id)
);
create index if not exists cozinha_pessoas_loja on public.cozinha_pessoas (loja);
create index if not exists cozinha_turnos_loja on public.cozinha_turnos (loja, inicio desc);
create index if not exists cozinha_prontos_turno on public.cozinha_prontos (turno_id);

alter table public.cozinha_pessoas enable row level security;
alter table public.cozinha_aparelhos enable row level security;
alter table public.cozinha_turnos enable row level security;
alter table public.cozinha_prontos enable row level security;
revoke all on public.cozinha_pessoas, public.cozinha_aparelhos, public.cozinha_turnos, public.cozinha_prontos from anon, authenticated;

-- ---------------------------------------------------------------- ajudas internas
create or replace function app_private.eh_dono(s text) returns boolean
language sql stable security definer set search_path = public as $$
  select app_private.is_super_admin()
      or (app_private.loja_ativa(s) and exists (
            select 1 from public.membros m
            where m.user_id = auth.uid() and m.loja = s and m.papel = 'dono'))
$$;
revoke execute on function app_private.eh_dono(text) from public, anon;
grant execute on function app_private.eh_dono(text) to authenticated;

create or replace function app_private.ms(t timestamptz) returns bigint
language sql immutable as $$ select (extract(epoch from t) * 1000)::bigint $$;

-- Pedidos para a cozinha: só mesas abertas e pedidos ainda não entregues. Nunca preços, nomes de clientes nem celulares.
create or replace function app_private.cozinha_lista(p_slug text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb; peds jsonb; cfg jsonb;
begin
  if not app_private.loja_ativa(p_slug) then return jsonb_build_object('ok', false, 'erro', 'loja_indisponivel'); end if;
  if not app_private.tem_modulo(p_slug, 'mesa') then return jsonb_build_object('ok', false, 'erro', 'modulo_indisponivel'); end if;
  select data into v from public.app_state where id = p_slug;
  if v is null then return jsonb_build_object('ok', false, 'erro', 'loja_indisponivel'); end if;
  cfg := coalesce(v->'establishment'->'kitchen', '{}'::jsonb);

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', o->>'id',
      'mesa', coalesce(tt.t->>'name', 'Mesa'),
      'createdAt', (o->>'createdAt')::bigint,
      'kitchen', coalesce(o->>'kitchen', 'novo'),
      'prepStartedAt', o->'prepStartedAt',
      'readyAt', o->'readyAt',
      'prepBy', o->'prepBy',
      'readyBy', o->'readyBy',
      'note', coalesce(o->>'note', ''),
      'items', coalesce((select jsonb_agg(jsonb_build_object(
                   'id', i->>'id', 'name', i->>'name', 'qty', (i->>'qty')::int,
                   'cancelled', coalesce((i->>'cancelled')::boolean, false),
                   'opcoes', coalesce((select jsonb_agg(jsonb_build_object('grupo', e->>'grupo', 'opcao', e->>'opcao'))
                               from jsonb_array_elements(coalesce(i->'options', '[]'::jsonb)) e), '[]'::jsonb)))
                 from jsonb_array_elements(coalesce(o->'items', '[]'::jsonb)) i
                 where app_private.item_cozinha(v, i)), '[]'::jsonb))
    order by (o->>'createdAt')::bigint), '[]'::jsonb)
  into peds
  from jsonb_array_elements(coalesce(v->'orders', '[]'::jsonb)) o
  join lateral (select s from jsonb_array_elements(coalesce(v->'sessions', '[]'::jsonb)) s
                where s->>'id' = o->>'sessionId' limit 1) ss on true
  left join lateral (select t from jsonb_array_elements(coalesce(v->'tables', '[]'::jsonb)) t
                     where t->>'id' = ss.s->>'tableId' limit 1) tt on true
  where (ss.s->>'closedAt') is null
    and coalesce(o->>'status', '') <> 'entregue'
    and exists (select 1 from jsonb_array_elements(coalesce(o->'items', '[]'::jsonb)) i
                where not coalesce((i->>'cancelled')::boolean, false) and app_private.item_cozinha(v, i));

  return jsonb_build_object(
    'ok', true,
    'ativa', coalesce((cfg->>'enabled')::boolean, false),
    'alertaMin', coalesce((cfg->>'alertMin')::int, 15),
    'agora', app_private.agora_ms(),
    'pedidos', peds);
end $$;
revoke execute on function app_private.cozinha_lista(text) from public, anon, authenticated;

-- Muda o estado de um pedido. `p_quem` e `p_turno` vêm do turno aberto no aparelho (nulos com login por e-mail).
create or replace function app_private.cozinha_mudar(p_slug text, p_pedido text, p_estado text, p_quem text, p_turno uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb; o jsonb; agora bigint; antes text;
begin
  if not app_private.loja_ativa(p_slug) then return jsonb_build_object('ok', false, 'erro', 'loja_indisponivel'); end if;
  if not app_private.tem_modulo(p_slug, 'mesa') then return jsonb_build_object('ok', false, 'erro', 'modulo_indisponivel'); end if;
  if p_estado is null or p_estado not in ('novo', 'preparo', 'pronto') then
    return jsonb_build_object('ok', false, 'erro', 'estado_invalido');
  end if;
  select data into v from public.app_state where id = p_slug for update;
  if v is null then return jsonb_build_object('ok', false, 'erro', 'loja_indisponivel'); end if;
  if coalesce((v->'establishment'->'kitchen'->>'enabled')::boolean, false) is not true then
    return jsonb_build_object('ok', false, 'erro', 'cozinha_desligada');
  end if;
  select x into o from jsonb_array_elements(coalesce(v->'orders', '[]'::jsonb)) x where x->>'id' = p_pedido limit 1;
  if o is null then return jsonb_build_object('ok', false, 'erro', 'pedido_nao_encontrado'); end if;
  if o->>'status' = 'entregue' then return jsonb_build_object('ok', false, 'erro', 'pedido_entregue'); end if;

  antes := coalesce(o->>'kitchen', 'novo');
  if antes = p_estado then return jsonb_build_object('ok', true); end if;
  agora := app_private.agora_ms();
  o := o || jsonb_build_object('kitchen', p_estado);
  if p_estado = 'novo' then
    o := o - 'prepStartedAt' - 'readyAt' - 'prepBy' - 'readyBy';
  elsif p_estado = 'preparo' then
    o := (o - 'readyAt' - 'readyBy') || jsonb_build_object('prepStartedAt', coalesce(o->'prepStartedAt', to_jsonb(agora)));
    if antes = 'novo' and p_quem is not null then o := o || jsonb_build_object('prepBy', p_quem); end if;
  else
    o := (o - 'readyBy') || jsonb_build_object('prepStartedAt', coalesce(o->'prepStartedAt', to_jsonb(agora)), 'readyAt', agora);
    if p_quem is not null then o := o || jsonb_build_object('readyBy', p_quem); end if;
  end if;

  v := jsonb_set(v, '{orders}', (select jsonb_agg(case when x->>'id' = p_pedido then o else x end)
                                   from jsonb_array_elements(v->'orders') x));
  perform app_private.gravar(p_slug, v);

  delete from public.cozinha_prontos where loja = p_slug and pedido_id = p_pedido;
  if p_estado = 'pronto' and p_turno is not null then
    insert into public.cozinha_prontos (loja, pedido_id, turno_id) values (p_slug, p_pedido, p_turno);
  end if;
  return jsonb_build_object('ok', true);
end $$;
revoke execute on function app_private.cozinha_mudar(text, text, text, text, uuid) from public, anon, authenticated;

-- O aparelho desta chave, trancado até ao fim da transação (impede tentar vários códigos ao mesmo tempo).
create or replace function app_private.cozinha_aparelho(p_slug text, p_chave text)
returns public.cozinha_aparelhos language plpgsql security definer set search_path = public as $$
declare a public.cozinha_aparelhos;
begin
  select * into a from public.cozinha_aparelhos
    where loja = p_slug and revogado_em is null
      and chave_hash = encode(sha256(convert_to(coalesce(p_chave, ''), 'UTF8')), 'hex')
    for update;
  if a.id is not null then
    -- turnos esquecidos fecham sozinhos
    update public.cozinha_turnos set fim = inicio + interval '16 hours'
      where aparelho_id = a.id and fim is null and inicio < now() - interval '16 hours';
    update public.cozinha_aparelhos set usado_em = now() where id = a.id and (usado_em is null or usado_em < now() - interval '1 minute');
  end if;
  return a;
end $$;
revoke execute on function app_private.cozinha_aparelho(text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------- login por e-mail (continua a funcionar)
create or replace function public.cozinha_pedidos(p_slug text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not app_private.eh_cozinha(p_slug) then
    return jsonb_build_object('ok', false, 'erro', 'sem_acesso');
  end if;
  return app_private.cozinha_lista(p_slug);
end $$;
create or replace function public.cozinha_marcar(p_slug text, p_pedido text, p_estado text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not app_private.eh_cozinha(p_slug) then
    return jsonb_build_object('ok', false, 'erro', 'sem_acesso');
  end if;
  return app_private.cozinha_mudar(p_slug, p_pedido, p_estado, null, null);
end $$;

-- ---------------------------------------------------------------- aparelho autorizado (sem login: vale a chave)
create or replace function public.cozinha_turno(p_slug text, p_chave text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a public.cozinha_aparelhos; t public.cozinha_turnos;
begin
  a := app_private.cozinha_aparelho(p_slug, p_chave);
  if a.id is null then return jsonb_build_object('ok', false, 'erro', 'aparelho_invalido'); end if;
  select * into t from public.cozinha_turnos where aparelho_id = a.id and fim is null order by inicio desc limit 1;
  return jsonb_build_object('ok', true,
    'pessoa', case when t.id is null then null else jsonb_build_object('nome', t.nome, 'desde', app_private.ms(t.inicio)) end,
    'espera', greatest(0, ceil(extract(epoch from (coalesce(a.bloqueado_ate, now()) - now())))::int));
end $$;

create or replace function public.cozinha_entrar(p_slug text, p_chave text, p_codigo text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare a public.cozinha_aparelhos; p public.cozinha_pessoas; n integer;
begin
  a := app_private.cozinha_aparelho(p_slug, p_chave);
  if a.id is null then return jsonb_build_object('ok', false, 'erro', 'aparelho_invalido'); end if;
  if not app_private.loja_ativa(p_slug) then return jsonb_build_object('ok', false, 'erro', 'loja_indisponivel'); end if;
  if not app_private.tem_modulo(p_slug, 'mesa') then return jsonb_build_object('ok', false, 'erro', 'modulo_indisponivel'); end if;
  if a.bloqueado_ate is not null and a.bloqueado_ate > now() then
    return jsonb_build_object('ok', false, 'erro', 'bloqueado', 'espera', ceil(extract(epoch from (a.bloqueado_ate - now())))::int);
  end if;

  if p_codigo ~ '^[0-9]{4}$' then
    select * into p from public.cozinha_pessoas x
      where x.loja = p_slug and x.ativo and x.codigo_hash = crypt(p_codigo, x.codigo_hash) limit 1;
  end if;
  if p.id is null then
    n := a.falhas + 1;
    if n >= 5 then
      update public.cozinha_aparelhos set falhas = 0, bloqueado_ate = now() + interval '5 minutes' where id = a.id;
      return jsonb_build_object('ok', false, 'erro', 'bloqueado', 'espera', 300);
    end if;
    update public.cozinha_aparelhos set falhas = n where id = a.id;
    return jsonb_build_object('ok', false, 'erro', 'codigo_errado', 'restam', 5 - n);
  end if;

  update public.cozinha_aparelhos set falhas = 0, bloqueado_ate = null where id = a.id;
  update public.cozinha_turnos set fim = now() where aparelho_id = a.id and fim is null;
  insert into public.cozinha_turnos (loja, pessoa_id, nome, aparelho_id) values (p_slug, p.id, p.nome, a.id);
  return jsonb_build_object('ok', true, 'nome', p.nome);
end $$;

create or replace function public.cozinha_sair(p_slug text, p_chave text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a public.cozinha_aparelhos;
begin
  a := app_private.cozinha_aparelho(p_slug, p_chave);
  if a.id is null then return jsonb_build_object('ok', false, 'erro', 'aparelho_invalido'); end if;
  update public.cozinha_turnos set fim = now() where aparelho_id = a.id and fim is null;
  return jsonb_build_object('ok', true);
end $$;

-- Só há pedidos com alguém de turno.
create or replace function public.cozinha_pedidos_aparelho(p_slug text, p_chave text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a public.cozinha_aparelhos;
begin
  a := app_private.cozinha_aparelho(p_slug, p_chave);
  if a.id is null then return jsonb_build_object('ok', false, 'erro', 'aparelho_invalido'); end if;
  if not exists (select 1 from public.cozinha_turnos where aparelho_id = a.id and fim is null) then
    return jsonb_build_object('ok', false, 'erro', 'sem_turno');
  end if;
  return app_private.cozinha_lista(p_slug);
end $$;

create or replace function public.cozinha_marcar_aparelho(p_slug text, p_chave text, p_pedido text, p_estado text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a public.cozinha_aparelhos; t public.cozinha_turnos;
begin
  a := app_private.cozinha_aparelho(p_slug, p_chave);
  if a.id is null then return jsonb_build_object('ok', false, 'erro', 'aparelho_invalido'); end if;
  select * into t from public.cozinha_turnos where aparelho_id = a.id and fim is null order by inicio desc limit 1;
  if t.id is null then return jsonb_build_object('ok', false, 'erro', 'sem_turno'); end if;
  return app_private.cozinha_mudar(p_slug, p_pedido, p_estado, t.nome, t.id);
end $$;

-- ---------------------------------------------------------------- gestão pelo dono
create or replace function public.cozinha_gestao(p_slug text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not app_private.eh_dono(p_slug) then return jsonb_build_object('ok', false, 'erro', 'sem_acesso'); end if;
  update public.cozinha_turnos set fim = inicio + interval '16 hours'
    where loja = p_slug and fim is null and inicio < now() - interval '16 hours';
  return jsonb_build_object('ok', true,
    'pessoas', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'ativo', ativo) order by lower(nome))
                           from public.cozinha_pessoas where loja = p_slug), '[]'::jsonb),
    'aparelhos', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nome', a.nome, 'criadoEm', app_private.ms(a.criado_em),
                             'usadoEm', app_private.ms(a.usado_em),
                             'pessoa', (select t.nome from public.cozinha_turnos t where t.aparelho_id = a.id and t.fim is null limit 1))
                             order by a.criado_em)
                           from public.cozinha_aparelhos a where a.loja = p_slug and a.revogado_em is null), '[]'::jsonb),
    'turnos', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'nome', u.nome, 'aparelho', u.aparelho,
                             'inicio', app_private.ms(u.inicio), 'fim', app_private.ms(u.fim), 'prontos', u.prontos) order by u.inicio desc)
                          from (select t.id, t.nome, a.nome as aparelho, t.inicio, t.fim,
                                       (select count(*) from public.cozinha_prontos r where r.turno_id = t.id) as prontos
                                  from public.cozinha_turnos t join public.cozinha_aparelhos a on a.id = t.aparelho_id
                                 where t.loja = p_slug order by t.inicio desc limit 50) u), '[]'::jsonb));
end $$;

-- Cria (p_id nulo) ou altera uma pessoa. Ao alterar, um código nulo mantém o atual.
create or replace function public.cozinha_pessoa_gravar(p_slug text, p_id uuid, p_nome text, p_codigo text, p_ativo boolean)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_nome text; v_id uuid;
begin
  if auth.uid() is null or not app_private.eh_dono(p_slug) then return jsonb_build_object('ok', false, 'erro', 'sem_acesso'); end if;
  if not app_private.tem_modulo(p_slug, 'mesa') then return jsonb_build_object('ok', false, 'erro', 'modulo_indisponivel'); end if;
  v_nome := btrim(coalesce(p_nome, ''));
  if char_length(v_nome) not between 1 and 40 then return jsonb_build_object('ok', false, 'erro', 'nome_invalido'); end if;
  if (p_id is null or p_codigo is not null) and coalesce(p_codigo, '') !~ '^[0-9]{4}$' then
    return jsonb_build_object('ok', false, 'erro', 'codigo_invalido');
  end if;
  perform pg_advisory_xact_lock(hashtext('cozinha:' || p_slug));
  if p_id is not null and not exists (select 1 from public.cozinha_pessoas where id = p_id and loja = p_slug) then
    return jsonb_build_object('ok', false, 'erro', 'pessoa_nao_encontrada');
  end if;
  if p_codigo is not null and exists (select 1 from public.cozinha_pessoas x
       where x.loja = p_slug and x.id is distinct from p_id and x.codigo_hash = crypt(p_codigo, x.codigo_hash)) then
    return jsonb_build_object('ok', false, 'erro', 'codigo_repetido');
  end if;
  if p_id is null then
    if (select count(*) from public.cozinha_pessoas where loja = p_slug) >= 30 then return jsonb_build_object('ok', false, 'erro', 'limite_pessoas'); end if;
    insert into public.cozinha_pessoas (loja, nome, codigo_hash, ativo)
      values (p_slug, v_nome, crypt(p_codigo, gen_salt('bf', 8)), coalesce(p_ativo, true)) returning id into v_id;
  else
    update public.cozinha_pessoas set nome = v_nome, ativo = coalesce(p_ativo, ativo),
      codigo_hash = case when p_codigo is null then codigo_hash else crypt(p_codigo, gen_salt('bf', 8)) end
      where id = p_id returning id into v_id;
    -- desativar tira a pessoa da cozinha; um código novo obriga a entrar outra vez
    if p_ativo is false or p_codigo is not null then
      update public.cozinha_turnos set fim = now() where pessoa_id = p_id and fim is null;
    end if;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

create or replace function public.cozinha_pessoa_apagar(p_slug text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not app_private.eh_dono(p_slug) then return jsonb_build_object('ok', false, 'erro', 'sem_acesso'); end if;
  update public.cozinha_turnos set fim = now() where loja = p_slug and pessoa_id = p_id and fim is null;
  delete from public.cozinha_pessoas where id = p_id and loja = p_slug;
  return jsonb_build_object('ok', true);
end $$;

-- Devolve a chave do aparelho uma única vez; aqui fica só o resumo dela.
create or replace function public.cozinha_aparelho_autorizar(p_slug text, p_nome text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare chave text;
begin
  if auth.uid() is null or not app_private.eh_dono(p_slug) then return jsonb_build_object('ok', false, 'erro', 'sem_acesso'); end if;
  if not app_private.tem_modulo(p_slug, 'mesa') then return jsonb_build_object('ok', false, 'erro', 'modulo_indisponivel'); end if;
  perform pg_advisory_xact_lock(hashtext('cozinha:' || p_slug));
  if (select count(*) from public.cozinha_aparelhos where loja = p_slug and revogado_em is null) >= 5 then
    return jsonb_build_object('ok', false, 'erro', 'limite_aparelhos');
  end if;
  chave := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.cozinha_aparelhos (loja, nome, chave_hash)
    values (p_slug, coalesce(nullif(left(btrim(coalesce(p_nome, '')), 40), ''), 'Aparelho da cozinha'),
            encode(sha256(convert_to(chave, 'UTF8')), 'hex'));
  return jsonb_build_object('ok', true, 'chave', chave);
end $$;

create or replace function public.cozinha_aparelho_revogar(p_slug text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not app_private.eh_dono(p_slug) then return jsonb_build_object('ok', false, 'erro', 'sem_acesso'); end if;
  update public.cozinha_aparelhos set revogado_em = now() where id = p_id and loja = p_slug and revogado_em is null;
  update public.cozinha_turnos set fim = now() where loja = p_slug and aparelho_id = p_id and fim is null;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- quem pode chamar o quê
revoke execute on function public.cozinha_pedidos(text), public.cozinha_marcar(text, text, text) from public, anon;
grant execute on function public.cozinha_pedidos(text), public.cozinha_marcar(text, text, text) to authenticated;

revoke execute on function public.cozinha_turno(text, text), public.cozinha_entrar(text, text, text), public.cozinha_sair(text, text),
  public.cozinha_pedidos_aparelho(text, text), public.cozinha_marcar_aparelho(text, text, text, text) from public;
grant execute on function public.cozinha_turno(text, text), public.cozinha_entrar(text, text, text), public.cozinha_sair(text, text),
  public.cozinha_pedidos_aparelho(text, text), public.cozinha_marcar_aparelho(text, text, text, text) to anon, authenticated;

revoke execute on function public.cozinha_gestao(text), public.cozinha_pessoa_gravar(text, uuid, text, text, boolean),
  public.cozinha_pessoa_apagar(text, uuid), public.cozinha_aparelho_autorizar(text, text), public.cozinha_aparelho_revogar(text, uuid) from public, anon;
grant execute on function public.cozinha_gestao(text), public.cozinha_pessoa_gravar(text, uuid, text, text, boolean),
  public.cozinha_pessoa_apagar(text, uuid), public.cozinha_aparelho_autorizar(text, text), public.cozinha_aparelho_revogar(text, uuid) to authenticated;
