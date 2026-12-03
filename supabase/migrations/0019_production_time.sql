-- Waktu Produksi per produk: 'long' (default) atau 'short' (baju yang cepat diproduksi).
-- Min/Max Stock & lead time PPIC dihitung dari parameter sesuai waktu produksi produknya.
alter table products
  add column if not exists production_time text not null default 'long'
    check (production_time in ('long', 'short'));

alter table ppic_parameters
  add column if not exists short_min_cover_days int not null default 7,
  add column if not exists short_max_cover_days int not null default 14,
  add column if not exists short_lead_time_days int not null default 7;
