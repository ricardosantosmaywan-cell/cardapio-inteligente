-- Tela da cozinha, junta com os planos, as fotos e o preço no servidor.
-- Correr DEPOIS de migracao-preco-opcoes.sql. Pode correr mais de uma vez.
-- Substitui os antigos cozinha.sql, cozinha-v2.sql e fotos-storage.sql: serve tanto para um projeto novo como
-- para um que já os tinha aplicado. Se voltar a correr uma migração anterior, corra este ficheiro a seguir.
--
--   - Papel `cozinha` em membros. A cozinha NÃO lê nem altera app_state (celulares, nomes e preços):
--     app_private.eh_equipa aceita só dono e garçom.
--   - A cozinha vê e muda os pedidos só por cozinha_pedidos e cozinha_marcar. Só com o módulo "mesa".
--   - Categorias ou produtos fora da cozinha (skipKitchen, ex.: bebidas, salgados já prontos) não aparecem.
--   - O cliente à mesa vê o estado do pedido na cozinha.
--
-- Configuração por loja (no estado, gravada pelo dono): establishment.kitchen = { enabled, alertMin }.
-- Estado de cada pedido: orders[].kitchen ('novo' quando falta), prepStartedAt, readyAt (ms).

-- ---------------------------------------------------------------- papel cozinha
alter table public.membros drop constraint if exists membros_papel_check;
alter table public.membros add constraint membros_papel_check check (papel in ('dono', 'garcom', 'cozinha'));

-- app_state só para dono e garçom
create or replace function app_private.eh_equipa(s text) returns boolean
language sql stable security definer set search_path = public as $$
  select app_private.is_super_admin()
      or (app_private.loja_ativa(s) and exists (
            select 1 from public.membros m
            where m.user_id = auth.uid() and m.loja = s and m.papel in ('dono', 'garcom')))
$$;

-- quem pode usar a tela da cozinha: cozinha, garçom, dono ou administrador
create or replace function app_private.eh_cozinha(s text) returns boolean
language sql stable security definer set search_path = public as $$
  select app_private.is_super_admin()
      or (app_private.loja_ativa(s) and exists (
            select 1 from public.membros m
            where m.user_id = auth.uid() and m.loja = s and m.papel in ('dono', 'garcom', 'cozinha')))
$$;
revoke execute on function app_private.eh_cozinha(text) from public, anon, authenticated;

-- ---------------------------------------------------------------- contas da cozinha: só com o módulo "mesa"
create or replace function app_private.membros_limites()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  lim integer;
  tem boolean;
  n integer;
begin
  if new.papel not in ('garcom', 'cozinha') then return new; end if;
  select 'mesa' = any (modulos), limite_garcons into tem, lim from public.lojas where slug = new.loja;
  if not coalesce(tem, false) then
    raise exception 'Esta loja não tem o módulo Mesa no plano contratado, por isso não tem garçons nem cozinha.' using errcode = 'P0001';
  end if;
  if new.papel = 'garcom' then
    select count(*) into n from public.membros where loja = new.loja and papel = 'garcom';
    if n >= lim then
      raise exception 'Limite de garçons da loja atingido (%). Peça ao administrador para liberar mais garçons.', lim using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
revoke execute on function app_private.membros_limites() from public, anon, authenticated;

-- ---------------------------------------------------------------- item passa pela cozinha?
-- Ofertas e produtos que já não existem passam. Manda o skipKitchen do produto (ex.: coxinha já pronta);
-- se o produto não o tiver, manda o da categoria (ex.: bebidas).
create or replace function app_private.item_cozinha(v jsonb, i jsonb) returns boolean
language sql stable as $$
  select case when left(coalesce(i->>'productId', ''), 6) = 'offer:' then true else coalesce((
    select not coalesce((p->>'skipKitchen')::boolean, (c->>'skipKitchen')::boolean, false)
    from jsonb_array_elements(coalesce(v->'products', '[]'::jsonb)) p
    left join jsonb_array_elements(coalesce(v->'categories', '[]'::jsonb)) c on c->>'id' = p->>'categoryId'
    where p->>'id' = i->>'productId' limit 1), true) end
$$;
revoke execute on function app_private.item_cozinha(jsonb, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------- pedidos para a cozinha
-- Só mesas abertas e pedidos ainda não entregues. Devolve mesa, hora, itens (nome, quantidade e escolhas),
-- observação e estado. Nunca preços, nomes nem celulares.
create or replace function public.cozinha_pedidos(p_slug text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb; peds jsonb; cfg jsonb;
begin
  if auth.uid() is null or not app_private.eh_cozinha(p_slug) then
    return jsonb_build_object('ok', false, 'erro', 'sem_acesso');
  end if;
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
      'note', coalesce(o->>'note', ''),
      'items', coalesce((select jsonb_agg(jsonb_build_object(
                   'id', i->>'id', 'name', i->>'name', 'qty', (i->>'qty')::int,
                   'cancelled', coalesce((i->>'cancelled')::boolean, false),
                   -- as escolhas do cliente (ponto da carne, extras, retirar), sem preços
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
revoke execute on function public.cozinha_pedidos(text) from public, anon;
grant execute on function public.cozinha_pedidos(text) to authenticated;

-- Muda o estado de um pedido na cozinha: novo, preparo ou pronto.
create or replace function public.cozinha_marcar(p_slug text, p_pedido text, p_estado text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb; o jsonb; agora bigint;
begin
  if auth.uid() is null or not app_private.eh_cozinha(p_slug) then
    return jsonb_build_object('ok', false, 'erro', 'sem_acesso');
  end if;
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

  agora := app_private.agora_ms();
  o := o || jsonb_build_object('kitchen', p_estado);
  if p_estado = 'novo' then
    o := o - 'prepStartedAt' - 'readyAt';
  elsif p_estado = 'preparo' then
    o := (o - 'readyAt') || jsonb_build_object('prepStartedAt', coalesce(o->'prepStartedAt', to_jsonb(agora)));
  else
    o := o || jsonb_build_object('prepStartedAt', coalesce(o->'prepStartedAt', to_jsonb(agora)), 'readyAt', agora);
  end if;

  v := jsonb_set(v, '{orders}', (select jsonb_agg(case when x->>'id' = p_pedido then o else x end)
                                   from jsonb_array_elements(v->'orders') x));
  perform app_private.gravar(p_slug, v);
  return jsonb_build_object('ok', true);
end $$;
revoke execute on function public.cozinha_marcar(text, text, text) from public, anon;
grant execute on function public.cozinha_marcar(text, text, text) to authenticated;

-- ---------------------------------------------------------------- estado da mesa
-- Junta tudo o que o cliente vê: módulo contratado, opções de cada item e estado na cozinha.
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
        'kitchen', o->'kitchen', 'readyAt', o->'readyAt',
        'items', coalesce((select jsonb_agg(jsonb_build_object('id', i->>'id', 'productId', i->>'productId', 'name', i->>'name',
                    'price', (i->>'price')::int, 'qty', (i->>'qty')::int,
                    'cancelled', coalesce((i->>'cancelled')::boolean, false), 'delivered', i->'delivered', 'options', i->'options'))
                  from jsonb_array_elements(o->'items') i), '[]'::jsonb))
      order by (o->>'createdAt')::bigint desc), '[]'::jsonb)
      into ords from jsonb_array_elements(coalesce(r.v->'orders', '[]'::jsonb)) o where o->>'sessionId' = r.s->>'id';
    select coalesce(jsonb_agg(jsonb_build_object('id', x->>'id', 'name', x->>'name')), '[]'::jsonb)
      into pend from jsonb_array_elements(coalesce(r.v->'guests', '[]'::jsonb)) x
      where x->>'sessionId' = r.s->>'id' and x->>'status' = 'pendente';
  end if;
  return jsonb_build_object('ok', true, 'mesa', mesa, 'convidado', conv, 'sessao', sess, 'pedidos', ords, 'pendentes', pend);
end $$;
revoke execute on function public.estado_mesa(text, text, text, text) from public;
grant execute on function public.estado_mesa(text, text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------- fotos: ficam só as regras de migracao-fotos.sql
drop policy if exists "fotos dono ve" on storage.objects;
drop policy if exists "fotos dono envia" on storage.objects;
drop policy if exists "fotos dono substitui" on storage.objects;
drop policy if exists "fotos dono apaga" on storage.objects;
