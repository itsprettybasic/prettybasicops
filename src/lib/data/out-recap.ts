import "server-only";
import { createClient } from "@/lib/supabase/server";
import { todayJakarta } from "@/lib/format";
import { OUT_TYPES, type MovementType, type SalesChannel } from "@/lib/constants";
import { previousRange, validDate, type RecapLine, type RecapPrevDoc } from "@/lib/stock/out-recap";
import { fetchAll } from "./fetch-all";

export interface OutRecapData {
  today: string;
  from: string;
  to: string;
  lines: RecapLine[];
  prev: RecapPrevDoc[] | null;
  error: string | null;
}

type DocRow = {
  id: string;
  doc_no: string;
  doc_date: string;
  created_at: string;
  type: MovementType;
  channel: SalesChannel | null;
  warehouse_id: string;
  created_by_name: string | null;
  note: string | null;
  warehouses: { name: string } | null;
  stock_document_lines: {
    sku_id: string;
    qty: number;
    skus: { code: string; color: string; size: string; products: { name: string } | null } | null;
  }[];
};

/**
 * Semua barang keluar (Sales, Damage, Giveaway, Adjustment −) dalam rentang tanggal, per baris SKU.
 * Catatan yang dibatalkan & transfer antar gudang tidak dihitung.
 */
export async function getOutRecapData(range: { from?: string; to?: string }): Promise<OutRecapData> {
  const today = todayJakarta();
  let from = validDate(range.from) ? range.from : today;
  let to = validDate(range.to) ? range.to : today;
  if (from > to) [from, to] = [to, from];
  const base = { today, from, to };

  try {
    const supabase = await createClient();
    const prevRange = previousRange(from, to);
    const [docs, prev] = await Promise.all([
      fetchAll<DocRow>(() =>
        supabase
          .from("stock_documents")
          .select(
            "id, doc_no, doc_date, created_at, type, channel, warehouse_id, created_by_name, note, warehouses(name), stock_document_lines(sku_id, qty, skus(code, color, size, products(name)))",
          )
          .eq("direction", "out")
          .in("type", OUT_TYPES)
          .is("voided_at", null)
          .is("transfer_id", null)
          .gte("doc_date", from)
          .lte("doc_date", to)
          .order("doc_date", { ascending: false })
          .order("id"),
      ),
      // Pembanding: cukup total per catatan
      fetchAll<RecapPrevDoc>(() =>
        supabase
          .from("v_document_summary")
          .select("type, channel, warehouse_id, total_qty")
          .eq("direction", "out")
          .in("type", OUT_TYPES)
          .is("voided_at", null)
          .gte("doc_date", prevRange.from)
          .lte("doc_date", prevRange.to)
          .order("id"),
      ).catch(() => null),
    ]);

    const lines: RecapLine[] = [];
    for (const d of docs) {
      for (const l of d.stock_document_lines) {
        const productName = l.skus?.products?.name ?? "(produk tidak dikenal)";
        lines.push({
          doc_id: d.id,
          doc_no: d.doc_no,
          doc_date: d.doc_date,
          created_at: d.created_at,
          type: d.type,
          channel: d.channel,
          warehouse_id: d.warehouse_id,
          warehouse_name: d.warehouses?.name ?? null,
          created_by_name: d.created_by_name,
          note: d.note,
          sku_id: l.sku_id,
          code: l.skus?.code ?? "—",
          product_name: productName,
          color: l.skus?.color ?? "",
          size: l.skus?.size ?? "",
          qty: Math.abs(Number(l.qty)),
        });
      }
    }
    return {
      ...base,
      lines,
      prev: prev?.map((p) => ({ ...p, total_qty: Math.abs(Number(p.total_qty)) })) ?? null,
      error: null,
    };
  } catch (e) {
    return { ...base, lines: [], prev: null, error: e instanceof Error ? e.message : "Gagal memuat data" };
  }
}
