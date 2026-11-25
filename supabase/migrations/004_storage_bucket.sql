-- Phase 2: Supabase Storage bucket for product & business images.
-- Apply AFTER 003_payments_rpc.sql.

insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do nothing;

drop policy if exists "Public read product images" on storage.objects;
create policy "Public read product images"
  on storage.objects for select
  using (bucket_id = 'product-images');

drop policy if exists "Active staff upload product images" on storage.objects;
create policy "Active staff upload product images"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'product-images' and public.is_active_staff());

drop policy if exists "Active staff update product images" on storage.objects;
create policy "Active staff update product images"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'product-images' and public.is_active_staff());

drop policy if exists "Active staff delete product images" on storage.objects;
create policy "Active staff delete product images"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'product-images' and public.is_active_staff());

