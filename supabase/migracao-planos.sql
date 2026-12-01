-- Passo 1.1: plano e módulos por loja, e limite de garçons.
-- Correr DEPOIS de schema-multiloja.sql. Pode correr mais de uma vez.
--
-- Lojas que já existem ficam com plano 'mesa' e módulo {mesa}: nada muda para elas.
-- O que cada loja pode usar vem de lojas.modulos; o plano é só o nome comercial.
-- Quem decide o plano e os limites é o administrador (chave de serviço / super admin).

alter table public.lojas add column if not exists plano text not null default 'mesa';
alter table public.lojas add column if not exists modulos text[] not null default array['mesa'];
alter table public.lojas add column if not exists limite_garcons integer not null default 2;
alter table public.lojas add column if not exists pais text not null default 'BR';

do $$ begin
  alter table public.lojas add constraint lojas_plano_chk check (plano in ('whatsapp', 'delivery', 'mesa', 'completo'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.lojas add constraint lojas_modulos_chk check (modulos <@ array['whatsapp', 'delivery', 'mesa']::text[]);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.lojas add constraint lojas_garcons_chk check (limite_garcons between 0 and 200);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.lojas add constraint lojas_pais_chk check (pais in ('PT', 'BR'));
exception when duplicate_object then null; end $$;

-- lojas já existentes em euro ficam em Portugal
update public.lojas set pais = 'PT' where moeda = 'EUR' and pais = 'BR';

-- ---------------------------------------------------------------- módulo contratado
create or replace function app_private.tem_modulo(s text, m text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.lojas where slug = s and ativo and m = any (modulos));
$$;

-- ---------------------------------------------------------------- funções do cliente à mesa: só com o módulo "mesa"
create or replace function app_private.validar_convidado(
  p_slug text, p_token text, p_guest text, p_secret text, p_bloquear boolean,
  out erro text, out v jsonb, out t jsonb, out g jsonb, out s jsonb)
language plpgsql security definer set search_path = public as $$
begin
  if p_bloquear then
    select data into v from public.app_state where id = p_slug for update;
  else
    select data into v from public.app_state where id = p_slug;
  end if;
  if v is null or not app_private.loja_ativa(p_slug) then erro := 'loja_indisponivel'; return; end if;
  if not app_private.tem_modulo(p_slug, 'mesa') then erro := 'modulo_indisponivel'; return; end if;
  t := app_private.achar_mesa(v, p_token);
  if t is null then erro := 'qr_invalido'; return; end if;
  g := app_private.achar_convidado(v, p_guest, p_secret);
  if g is null then erro := 'convidado_invalido'; return; end if;
  s := app_private.sessao_de(v, g->>'sessionId');
  if s is null or s->>'tableId' <> t->>'id' then erro := 'convidado_invalido'; return; end if;
end $$;
revoke execute on function app_private.validar_convidado(text, text, text, text, boolean) from public, anon, authenticated;

create or replace function public.entrar_mesa(p_slug text, p_token text, p_nome text, p_telefone text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v jsonb; t jsonb; s jsonb; g jsonb; agora bigint; segredo text; nome text; tel text; n int;
begin
  nome := left(btrim(coalesce(p_nome, '')), 40);
  tel := nullif(left(btrim(coalesce(p_telefone, '')), 20), '');
  if nome = '' then return jsonb_build_object('ok', false, 'erro', 'nome_obrigatorio'); end if;
  select data into v from public.app_state where id = p_slug for update;
  if v is null or not app_private.loja_ativa(p_slug) then return jsonb_build_object('ok', false, 'erro', 'loja_indisponivel'); end if;
  if not app_private.tem_modulo(p_slug, 'mesa') then return jsonb_build_object('ok', false, 'erro', 'modulo_indisponivel'); end if;
  t := app_private.achar_mesa(v, p_token);
  if t is null then return jsonb_build_object('ok', false, 'erro', 'qr_invalido'); end if;
  agora := app_private.agora_ms();
  select x into s from jsonb_array_elements(coalesce(v->'sessions', '[]'::jsonb)) x
    where x->>'tableId' = t->>'id' and (x->>'closedAt') is null limit 1;
  if s is null then
    s := jsonb_build_object('id', app_private.novo_id('s'), 'tableId', t->>'id', 'openedAt', agora);
    v := jsonb_set(v, '{sessions}', coalesce(v->'sessions', '[]'::jsonb) || jsonb_build_array(s));
    v := jsonb_set(v, '{tables}', (select jsonb_agg(case when x->>'id' = t->>'id' then x - 'billRequestedAt' - 'calledAt' else x end)
                                     from jsonb_array_elements(v->'tables') x));
  end if;
  select count(*) into n from jsonb_array_elements(coalesce(v->'guests', '[]'::jsonb)) x where x->>'sessionId' = s->>'id';
  if n >= 30 then return jsonb_build_object('ok', false, 'erro', 'mesa_cheia'); end if;
  segredo := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  g := jsonb_build_object('id', app_private.novo_id('g'), 'sessionId', s->>'id', 'name', nome, 'status', 'pendente', 'secret', segredo);
  if tel is not null then g := g || jsonb_build_object('phone', tel); end if;
  v := jsonb_set(v, '{guests}', coalesce(v->'guests', '[]'::jsonb) || jsonb_build_array(g));
  perform app_private.gravar(p_slug, v);
  return jsonb_build_object('ok', true, 'guestId', g->>'id', 'secret', segredo);
end $$;

create or replace function public.estado_mesa(p_slug text, p_token text, p_guest_id text default null, p_secret text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r record; mesa jsonb; ords jsonb; pend jsonb; conv jsonb; sess jsonb; v jsonb; t jsonb;
begin
  select data into v from public.app_state where id = p_slug;
  if v is null or not app_private.loja_ativa(p_slug) then return jsonb_build_object('ok', false, 'erro', 'loja_indisponivel'); end if;
  if not app_private.tem_modulo(p_slug, 'mesa') then return jsonb_build_object('ok', false, 'erro', 'modulo_indisponivel'); end if;
  t := app_private.achar_mesa(v, p_token);
  if t is null then return jsonb_build_object('ok', false, 'erro', 'qr_invalido'); end if;
  mesa := jsonb_build_object('id', t->>'id', 'name', t->>'name');
  if p_guest_id is null then return jsonb_build_object('ok', true, 'mesa', mesa, 'convidado', null); end if;

  select * into r from app_private.validar_convidado(p_slug, p_token, p_guest_id, p_secret, false);
  if r.erro is not null then return jsonb_build_object('ok', true, 'mesa', mesa, 'convidado', null, 'invalido', true); end if;

  conv := jsonb_build_object('id', r.g->>'id', 'name', r.g->>'name', 'status', r.g->>'status');
  sess := jsonb_build_object('id', r.s->>'id', 'closedAt', r.s->'closedAt');
  ords := '[]'::jsonb; pend := '[]'::jsonb;
  if r.g->>'status' = 'aprovado' then
    mesa := mesa || jsonb_build_object('billRequestedAt', r.t->'billRequestedAt', 'calledAt', r.t->'calledAt');
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', o->>'id', 'sessionId', o->>'sessionId', 'guestId', null, 'author', o->>'author',
        'createdAt', (o->>'createdAt')::bigint, 'status', o->>'status', 'note', coalesce(o->>'note', ''),
        'items', coalesce((select jsonb_agg(jsonb_build_object('id', i->>'id', 'productId', i->>'productId', 'name', i->>'name',
                    'price', (i->>'price')::int, 'qty', (i->>'qty')::int,
                    'cancelled', coalesce((i->>'cancelled')::boolean, false), 'delivered', i->'delivered'))
                  from jsonb_array_elements(o->'items') i), '[]'::jsonb))
      order by (o->>'createdAt')::bigint desc), '[]'::jsonb)
      into ords from jsonb_array_elements(coalesce(r.v->'orders', '[]'::jsonb)) o where o->>'sessionId' = r.s->>'id';
    select coalesce(jsonb_agg(jsonb_build_object('id', x->>'id', 'name', x->>'name')), '[]'::jsonb)
      into pend from jsonb_array_elements(coalesce(r.v->'guests', '[]'::jsonb)) x
      where x->>'sessionId' = r.s->>'id' and x->>'status' = 'pendente';
  end if;
  return jsonb_build_object('ok', true, 'mesa', mesa, 'convidado', conv, 'sessao', sess, 'pedidos', ords, 'pendentes', pend);
end $$;

-- ---------------------------------------------------------------- mesas: só com o módulo "mesa", até ao limite
create or replace function app_private.app_state_limite_mesas()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  novas integer := 0;
  antigas integer := 0;
  lim integer;
begin
  if jsonb_typeof(new.data->'tables') = 'array' then novas := jsonb_array_length(new.data->'tables'); end if;
  if jsonb_typeof(old.data->'tables') = 'array' then antigas := jsonb_array_length(old.data->'tables'); end if;
  if novas > antigas then
    if not exists (select 1 from public.lojas where slug = new.id and 'mesa' = any (modulos)) then
      raise exception 'Esta loja não tem o módulo Mesa no plano contratado.' using errcode = 'P0001';
    end if;
    select limite_mesas into lim from public.lojas where slug = new.id;
    if lim is not null and novas > lim then
      raise exception 'Limite de mesas da loja atingido (%). Peça ao administrador para liberar mais mesas.', lim using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
revoke execute on function app_private.app_state_limite_mesas() from public, anon, authenticated;

-- ---------------------------------------------------------------- garçons: só com o módulo "mesa", até ao limite
create or replace function app_private.membros_limites()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  lim integer;
  tem boolean;
  n integer;
begin
  if new.papel <> 'garcom' then return new; end if;
  select 'mesa' = any (modulos), limite_garcons into tem, lim from public.lojas where slug = new.loja;
  if not coalesce(tem, false) then
    raise exception 'Esta loja não tem o módulo Mesa no plano contratado, por isso não tem garçons.' using errcode = 'P0001';
  end if;
  select count(*) into n from public.membros where loja = new.loja and papel = 'garcom';
  if n >= lim then
    raise exception 'Limite de garçons da loja atingido (%). Peça ao administrador para liberar mais garçons.', lim using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function app_private.membros_limites() from public, anon, authenticated;

drop trigger if exists membros_limites on public.membros;
create trigger membros_limites before insert on public.membros
  for each row execute function app_private.membros_limites();
