-- Bucket public `brand-assets` pour le logo et le favicon de marque ---------
-- Lecture publique (les interfaces doivent afficher la marque à tous les
-- visiteurs), écriture réservée aux administrateurs SORAHNEX
-- (ugc_private.has_role(auth.uid(), 'admin'), même contrôle que les RPC admin).
insert into storage.buckets (id, name, public)
values ('brand-assets', 'brand-assets', true)
on conflict (id) do update set public = true;

drop policy if exists brand_assets_select_public on storage.objects;
create policy brand_assets_select_public on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'brand-assets');

drop policy if exists brand_assets_insert_admin on storage.objects;
create policy brand_assets_insert_admin on storage.objects
  for insert to authenticated
  with check (bucket_id = 'brand-assets' and ugc_private.has_role(auth.uid(), 'admin'));

drop policy if exists brand_assets_update_admin on storage.objects;
create policy brand_assets_update_admin on storage.objects
  for update to authenticated
  using (bucket_id = 'brand-assets' and ugc_private.has_role(auth.uid(), 'admin'))
  with check (bucket_id = 'brand-assets' and ugc_private.has_role(auth.uid(), 'admin'));

drop policy if exists brand_assets_delete_admin on storage.objects;
create policy brand_assets_delete_admin on storage.objects
  for delete to authenticated
  using (bucket_id = 'brand-assets' and ugc_private.has_role(auth.uid(), 'admin'));
