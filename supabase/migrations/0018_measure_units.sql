-- Satuan bisa ditambah sendiri: daftar satuan kain (kg, yard, meter, roll, ...) dan aksesoris (pcs, pasang, ...).
-- Satuan disimpan huruf kecil; unik per jenis tanpa beda huruf besar/kecil.
-- Batasan lama (hanya kg/yard, atau kg/yard/meter/roll) diganti jadi "tidak kosong, maks 20 huruf".

create table measure_units (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('kain', 'aksesoris')),
  name text not null check (name = lower(trim(name)) and length(name) between 1 and 20),
  sort int not null default 100,
  created_by_name text default current_user_name(),
  created_at timestamptz not null default now(),
  unique (kind, name)
);

insert into measure_units (kind, name, sort) values
  ('kain', 'kg', 1), ('kain', 'yard', 2), ('kain', 'meter', 3), ('kain', 'roll', 4),
  ('aksesoris', 'pcs', 1), ('aksesoris', 'pasang', 2), ('aksesoris', 'set', 3), ('aksesoris', 'lembar', 4),
  ('aksesoris', 'cm', 5), ('aksesoris', 'meter', 6), ('aksesoris', 'yard', 7);

alter table measure_units enable row level security;
create policy "admin select" on measure_units for select to authenticated using (app_role() = 'admin');
create policy "admin insert" on measure_units for insert to authenticated with check (app_role() = 'admin');
create policy "admin delete" on measure_units for delete to authenticated using (app_role() = 'admin');

alter table products drop constraint products_fabric_unit_check;
alter table products add constraint products_fabric_unit_check
  check (fabric_unit is null or length(trim(fabric_unit)) between 1 and 20);

alter table fabric_calculation_lines drop constraint fabric_calculation_lines_fabric_unit_check;
alter table fabric_calculation_lines add constraint fabric_calculation_lines_fabric_unit_check
  check (fabric_unit is null or length(trim(fabric_unit)) between 1 and 20);

alter table fabric_shipment_lines drop constraint fabric_shipment_lines_unit_check;
alter table fabric_shipment_lines add constraint fabric_shipment_lines_unit_check
  check (length(trim(unit)) between 1 and 20);

-- Simpan pengiriman kain: satuan bebas (dari daftar satuan), tidak lagi dibatasi kg/yard/meter/roll
create or replace function save_fabric_shipment(
  p_id uuid, p_sj_no text, p_ship_date date, p_vendor_id uuid, p_po_id uuid,
  p_driver_name text, p_vehicle_no text, p_note text, p_lines jsonb
) returns uuid language plpgsql security invoker as $$
declare v_id uuid := p_id;
begin
  if p_lines is null or jsonb_array_length(p_lines) = 0 then raise exception 'Minimal 1 baris kain'; end if;
  if exists (select 1 from jsonb_array_elements(p_lines) x
             where coalesce(trim(x->>'fabric_type'), '') = '' or coalesce(trim(x->>'color'), '') = '') then
    raise exception 'Jenis kain dan warna wajib diisi';
  end if;
  if exists (select 1 from jsonb_array_elements(p_lines) x
             where coalesce((coalesce(x->>'qty', x->>'qty_kg'))::numeric, 0) <= 0) then
    raise exception 'Qty harus lebih dari 0';
  end if;
  if exists (select 1 from jsonb_array_elements(p_lines) x
             where length(trim(coalesce(x->>'unit', 'kg'))) not between 1 and 20) then
    raise exception 'Satuan wajib diisi (maks 20 huruf)';
  end if;

  if v_id is null then
    insert into fabric_shipments (sj_no, ship_date, vendor_id, po_id, driver_name, vehicle_no, note)
    values (upper(trim(p_sj_no)), p_ship_date, p_vendor_id, p_po_id,
            nullif(trim(p_driver_name), ''), nullif(upper(trim(p_vehicle_no)), ''), nullif(trim(p_note), ''))
    returning id into v_id;
  else
    update fabric_shipments set
      sj_no = upper(trim(p_sj_no)), ship_date = p_ship_date, vendor_id = p_vendor_id, po_id = p_po_id,
      driver_name = nullif(trim(p_driver_name), ''), vehicle_no = nullif(upper(trim(p_vehicle_no)), ''),
      note = nullif(trim(p_note), ''), updated_at = now(), updated_by_name = current_user_name()
    where id = v_id;
    if not found then raise exception 'Pengiriman tidak ditemukan'; end if;
    delete from fabric_shipment_lines where shipment_id = v_id;
  end if;

  insert into fabric_shipment_lines (shipment_id, line_no, fabric_type, color, qty, unit, roll_count, note)
  select v_id, x.ord::int, trim(x.v->>'fabric_type'), trim(x.v->>'color'),
         round((coalesce(x.v->>'qty', x.v->>'qty_kg'))::numeric, 2), lower(trim(coalesce(x.v->>'unit', 'kg'))),
         nullif(x.v->>'roll_count', '')::int, nullif(trim(x.v->>'note'), '')
  from jsonb_array_elements(p_lines) with ordinality as x(v, ord);

  return v_id;
end $$;
