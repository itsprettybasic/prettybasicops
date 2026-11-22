-- test:skip (butuh skema storage milik Supabase)
-- Database Produk lengkap: foto produk (banyak), aksesoris (+ foto & kebutuhan per pcs),
-- bahan, harga, dan isi Product Knowledge (deskripsi, size chart, catatan jahit, perawatan).

alter table products
  add column if not exists photos text[] not null default '{}',
  add column if not exists material text,
  add column if not exists description text,
  add column if not exists size_chart text,
  add column if not exists sewing_notes text,
  add column if not exists care_notes text,
  add column if not exists production_cost numeric(14,2) check (production_cost is null or production_cost >= 0),
  add column if not exists selling_price numeric(14,2) check (selling_price is null or selling_price >= 0),
  -- [{ "id": "...", "name": "Renda", "qty": 2, "unit": "pcs", "note": "...", "photos": ["products/..jpg"] }]
  add column if not exists accessories jsonb not null default '[]'::jsonb check (jsonb_typeof(accessories) = 'array');

-- Foto produk & aksesoris (private, dibaca lewat signed URL). Hanya admin.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-media', 'product-media', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "product media read" on storage.objects;
drop policy if exists "product media upload" on storage.objects;
drop policy if exists "product media delete" on storage.objects;
create policy "product media read" on storage.objects for select to authenticated
  using (bucket_id = 'product-media' and public.app_role() = 'admin');
create policy "product media upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'product-media' and public.app_role() = 'admin'
              and name ~ '^products/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$');
create policy "product media delete" on storage.objects for delete to authenticated
  using (bucket_id = 'product-media' and public.app_role() = 'admin');
