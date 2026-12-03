import type { FabricUsage } from "@/lib/fabric";

export const PRODUCT_MEDIA_BUCKET = "product-media";


/** Aksesoris tambahan produk (renda, kancing, tali, label, dst). `qty` = kebutuhan per 1 pcs produk. */
export interface Accessory {
  id: string;
  name: string;
  qty: number | null;
  unit: string;
  note: string | null;
  /** path di bucket product-media */
  photos: string[];
}

/** Detail lengkap produk (Database Produk / Product Knowledge / dokumen PO). */
export interface ProductDetails extends FabricUsage {
  id: string;
  name: string;
  category: string | null;
  /** Waktu produksi: long (default) / short */
  production_time: "long" | "short";
  photos: string[];
  material: string | null;
  description: string | null;
  size_chart: string | null;
  sewing_notes: string | null;
  care_notes: string | null;
  production_cost: number | null;
  selling_price: number | null;
  accessories: Accessory[];
}

export const PRODUCT_DETAIL_COLS =
  "id, name, category, production_time, fabric_type, fabric_unit, fabric_qty, fabric_pcs, photos, material, description, size_chart, sewing_notes, care_notes, production_cost, selling_price, accessories";

const numOrNull = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));

/** Normalisasi baris products dari PostgREST (numeric datang sebagai teks, jsonb bisa kosong). */
export function normalizeProduct<T extends Record<string, unknown>>(r: T): T & ProductDetails {
  const acc = Array.isArray(r.accessories) ? (r.accessories as Partial<Accessory>[]) : [];
  return {
    ...r,
    fabric_qty: numOrNull(r.fabric_qty),
    fabric_pcs: numOrNull(r.fabric_pcs),
    production_cost: numOrNull(r.production_cost),
    selling_price: numOrNull(r.selling_price),
    production_time: r.production_time === "short" ? "short" : "long",
    photos: Array.isArray(r.photos) ? (r.photos as string[]) : [],
    accessories: acc.map((a, i) => ({
      id: a.id ?? `acc-${i}`,
      name: a.name ?? "",
      qty: numOrNull(a.qty),
      unit: a.unit ?? "pcs",
      note: a.note ?? null,
      photos: Array.isArray(a.photos) ? a.photos : [],
    })),
  } as T & ProductDetails;
}

/** Semua path foto produk + aksesorisnya. */
export function productMediaPaths(p: Pick<ProductDetails, "photos" | "accessories">): string[] {
  return [...p.photos, ...p.accessories.flatMap((a) => a.photos)];
}

/** "2 pcs", "15 cm", atau "" */
export function accessoryQtyText(a: Pick<Accessory, "qty" | "unit">, multiplier = 1): string {
  if (a.qty === null) return "";
  return `${(a.qty * multiplier).toLocaleString("id-ID", { maximumFractionDigits: 2 })} ${a.unit}`;
}
