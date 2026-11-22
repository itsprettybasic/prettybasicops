-- Penjualan harian per SKU (untuk forecast periode 30 hari mundur dari H-1 minggu)
create or replace view v_sku_daily_sales with (security_invoker = true) as
select l.sku_id, d.doc_date as sale_date, sum(l.qty)::int as qty
from stock_documents d
join stock_document_lines l on l.document_id = d.id
where d.type = 'sales' and d.voided_at is null
group by l.sku_id, d.doc_date;

grant select on v_sku_daily_sales to authenticated;
