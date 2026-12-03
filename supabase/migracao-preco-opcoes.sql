-- Passo 1.5: o preço com opções e extras é calculado no servidor.
-- Correr DEPOIS de migracao-fotos.sql. Pode correr mais de uma vez.
--
-- O ecrã do cliente só envia O QUE escolheu (ids das opções), nunca preços. O servidor confere o mínimo e o máximo de
-- cada grupo, soma os extras ao preço do produto e guarda no pedido o que foi escolhido, com o preço de cada coisa.
-- É a mesma regra de `precoLinha` em src/lib/opcoes.ts (as mensagens são as mesmas de propósito).

-- ---------------------------------------------------------------- preço de uma linha
create or replace function app_private.preco_linha(p jsonb, e jsonb)
returns jsonb language plpgsql immutable as $$
declare
  grupos jsonb := coalesce(p->'optionGroups', '[]'::jsonb);
  g jsonb; o jsonb; ids jsonb; k text; sel text;
  n int; mn int; mx int; preco int; extras int := 0; escolhidas jsonb := '[]'::jsonb;
begin
  e := coalesce(e, '{}'::jsonb);
  if jsonb_typeof(e) <> 'object' then return jsonb_build_object('ok', false, 'erro', 'Escolhas inválidas.'); end if;
  if (select count(*) from jsonb_object_keys(e)) > 40 then return jsonb_build_object('ok', false, 'erro', 'Escolhas inválidas.'); end if;

  -- grupos que não existem neste produto (só contam se trouxerem alguma escolha)
  for k in select jsonb_object_keys(e) loop
    if jsonb_typeof(e->k) <> 'array' then return jsonb_build_object('ok', false, 'erro', 'Escolhas inválidas.'); end if;
    if jsonb_array_length(e->k) > 40 then return jsonb_build_object('ok', false, 'erro', 'Escolhas inválidas.'); end if;
    if jsonb_array_length(e->k) > 0 and not exists (select 1 from jsonb_array_elements(grupos) x where x->>'id' = k) then
      return jsonb_build_object('ok', false, 'erro', 'Opção que não existe neste produto.');
    end if;
  end loop;

  for g in select * from jsonb_array_elements(grupos) loop
    ids := coalesce(e->(g->>'id'), '[]'::jsonb);
    n := jsonb_array_length(ids);
    if (select count(distinct v) from jsonb_array_elements_text(ids) v) <> n then
      return jsonb_build_object('ok', false, 'erro', (g->>'name') || ': a mesma opção foi escolhida mais de uma vez.');
    end if;
    mn := coalesce((g->>'min')::int, 0);
    mx := coalesce((g->>'max')::int, jsonb_array_length(g->'options'));
    if n < mn then
      return jsonb_build_object('ok', false, 'erro', (g->>'name') || case when mn = 1 then ': escolha uma opção.' else ': escolha pelo menos ' || mn || '.' end);
    end if;
    if n > mx then
      return jsonb_build_object('ok', false, 'erro', (g->>'name') || case when mx = 1 then ': escolha só uma opção.' else ': escolha no máximo ' || mx || '.' end);
    end if;
    for sel in select jsonb_array_elements_text(ids) loop
      select x into o from jsonb_array_elements(g->'options') x where x->>'id' = sel limit 1;
      if o is null then return jsonb_build_object('ok', false, 'erro', (g->>'name') || ': opção que não existe.'); end if;
      preco := greatest(coalesce((o->>'price')::int, 0), 0);
      extras := extras + preco;
      escolhidas := escolhidas || jsonb_build_array(jsonb_build_object('grupo', g->>'name', 'opcao', o->>'name', 'preco', preco));
      o := null;
    end loop;
  end loop;
  return jsonb_build_object('ok', true, 'total', (p->>'price')::int + extras, 'extras', extras, 'escolhidas', escolhidas);
end $$;
revoke execute on function app_private.preco_linha(jsonb, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------- enviar pedido (agora aceita escolhas)
create or replace function public.enviar_pedido(p_slug text, p_token text, p_guest_id text, p_secret text, p_linhas jsonb, p_nota text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r record; tz text; itens jsonb := '[]'::jsonb; l jsonb; lid text; qtd int; it jsonb; o jsonb; nped int; nlin int := 0; pr jsonb;
begin
  select * into r from app_private.validar_convidado(p_slug, p_token, p_guest_id, p_secret, true);
  if r.erro is not null then return jsonb_build_object('ok', false, 'erro', r.erro); end if;
  if r.g->>'status' <> 'aprovado' then return jsonb_build_object('ok', false, 'erro', 'nao_aprovado'); end if;
  if r.s->'closedAt' is not null and r.s->>'closedAt' is not null then return jsonb_build_object('ok', false, 'erro', 'mesa_encerrada'); end if;
  if jsonb_typeof(p_linhas) <> 'array' then return jsonb_build_object('ok', false, 'erro', 'pedido_invalido'); end if;
  tz := app_private.fuso_loja(r.v);

  for l in select * from jsonb_array_elements(p_linhas) loop
    nlin := nlin + 1;
    if nlin > 40 then return jsonb_build_object('ok', false, 'erro', 'pedido_invalido'); end if;
    lid := l->>'id';
    begin qtd := (l->>'qty')::int; exception when others then qtd := 0; end;
    if lid is null or qtd is null or qtd < 1 or qtd > 99 then return jsonb_build_object('ok', false, 'erro', 'pedido_invalido'); end if;
    if left(lid, 6) = 'offer:' then
      select x into it from jsonb_array_elements(coalesce(r.v->'offers', '[]'::jsonb)) x where x->>'id' = substr(lid, 7) limit 1;
      if it is null or not app_private.oferta_ativa(it, tz) then return jsonb_build_object('ok', false, 'erro', 'item_indisponivel'); end if;
      -- uma oferta não tem opções
      if l ? 'escolhas' and l->'escolhas' not in ('{}'::jsonb, 'null'::jsonb) then return jsonb_build_object('ok', false, 'erro', 'opcoes_invalidas', 'detalhe', 'Esta oferta não tem opções.'); end if;
      itens := itens || jsonb_build_array(jsonb_build_object('id', app_private.novo_id('i'), 'productId', lid,
                 'name', it->>'title', 'price', (it->>'price')::int, 'qty', qtd, 'cancelled', false));
    else
      select x into it from jsonb_array_elements(coalesce(r.v->'products', '[]'::jsonb)) x where x->>'id' = lid limit 1;
      if it is null or coalesce((it->>'available')::boolean, false) is not true then return jsonb_build_object('ok', false, 'erro', 'item_indisponivel'); end if;
      pr := app_private.preco_linha(it, case when jsonb_typeof(l->'escolhas') = 'null' then null else l->'escolhas' end);
      if pr->>'ok' <> 'true' then return jsonb_build_object('ok', false, 'erro', 'opcoes_invalidas', 'detalhe', pr->>'erro'); end if;
      itens := itens || jsonb_build_array(
                 jsonb_build_object('id', app_private.novo_id('i'), 'productId', it->>'id',
                   'name', it->>'name', 'price', (pr->>'total')::int, 'qty', qtd, 'cancelled', false)
                 || case when jsonb_array_length(pr->'escolhidas') > 0 then jsonb_build_object('options', pr->'escolhidas') else '{}'::jsonb end);
    end if;
  end loop;
  if jsonb_array_length(itens) = 0 then return jsonb_build_object('ok', false, 'erro', 'pedido_invalido'); end if;

  select count(*) into nped from jsonb_array_elements(coalesce(r.v->'orders', '[]'::jsonb)) x where x->>'sessionId' = r.s->>'id';
  if nped >= 200 then return jsonb_build_object('ok', false, 'erro', 'limite_pedidos'); end if;

  o := jsonb_build_object('id', app_private.novo_id('or'), 'sessionId', r.s->>'id', 'guestId', r.g->>'id', 'author', r.g->>'name',
         'createdAt', app_private.agora_ms(), 'status', 'enviado', 'note', left(btrim(coalesce(p_nota, '')), 200), 'items', itens);
  perform app_private.gravar(p_slug, jsonb_set(r.v, '{orders}', coalesce(r.v->'orders', '[]'::jsonb) || jsonb_build_array(o)));
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- estado da mesa (agora devolve as opções de cada item)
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
