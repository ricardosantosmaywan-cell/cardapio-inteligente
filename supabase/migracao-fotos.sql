-- Passo 1.2: fotos dos produtos e das ofertas no armazenamento de imagens (Supabase Storage).
-- Correr DEPOIS de migracao-assinaturas.sql. Pode correr mais de uma vez.
--
-- Antes: a foto ia dentro do JSON da loja (data URL) e viajava no cardápio público, relido pelos clientes.
-- Agora: a foto fica num ficheiro em `fotos/<endereço-da-loja>/<nome>.jpg` e o JSON só guarda o endereço dela.
--
-- Quem pode o quê:
--   - Ler: qualquer pessoa, pelo endereço público da foto (o cardápio é público). Não há listagem pública.
--   - Enviar, trocar e apagar: o DONO da própria loja (loja ativa) e o administrador. Nunca o garçom, que não altera o cardápio.
--   - Cada loja só escreve na sua pasta: o primeiro nível do caminho é o endereço da loja.
--   - Só imagens (JPEG, PNG, WebP) de até 2 MB. A app reduz cada foto para cerca de 100 KB antes de enviar.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true, file_size_limit = 2097152, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- Quem pode alterar as fotos de uma loja: o administrador, ou o dono da loja enquanto ela está ativa.
create or replace function app_private.pode_editar_fotos(s text)
returns boolean language sql stable security definer set search_path = public as $$
  select app_private.is_super_admin()
      or exists (
        select 1 from public.membros m join public.lojas l on l.slug = m.loja
        where m.user_id = auth.uid() and m.loja = s and m.papel = 'dono' and l.ativo
      );
$$;

-- Políticas do esquema `storage`. As de leitura existem para o dono poder apagar e trocar (o Postgres exige
-- ver a linha); a leitura pública das fotos é feita pelo endereço público do bucket, sem política.
drop policy if exists "fotos ler equipa" on storage.objects;
create policy "fotos ler equipa" on storage.objects for select
  using (bucket_id = 'fotos' and app_private.pode_editar_fotos((storage.foldername(name))[1]));

drop policy if exists "fotos enviar dono" on storage.objects;
create policy "fotos enviar dono" on storage.objects for insert
  with check (bucket_id = 'fotos' and app_private.pode_editar_fotos((storage.foldername(name))[1]));

drop policy if exists "fotos trocar dono" on storage.objects;
create policy "fotos trocar dono" on storage.objects for update
  using (bucket_id = 'fotos' and app_private.pode_editar_fotos((storage.foldername(name))[1]))
  with check (bucket_id = 'fotos' and app_private.pode_editar_fotos((storage.foldername(name))[1]));

drop policy if exists "fotos apagar dono" on storage.objects;
create policy "fotos apagar dono" on storage.objects for delete
  using (bucket_id = 'fotos' and app_private.pode_editar_fotos((storage.foldername(name))[1]));
