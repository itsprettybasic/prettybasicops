"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { PRODUCT_MEDIA_BUCKET, productMediaPaths, normalizeProduct } from "@/lib/product";
import type { ActionResult } from "./stock";

function fail(message: string): { ok: false; error: string } {
  return { ok: false, error: message };
}

function escapeLike(s: string) {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .default(null);

const productSchema = z.object({
  id: z.string().uuid().nullable(),
  name: z.string().trim().min(1, "Nama produk wajib diisi").max(120),
  category: z
    .string()
    .trim()
    .max(60)
    .transform((v) => (v === "" ? null : v))
    .nullable(),
  fabric_type: z
    .string()
    .trim()
    .max(80)
    .transform((v) => (v === "" ? null : v))
    .nullable(),
  fabric_unit: z.string().trim().toLowerCase().min(1, "Satuan kain wajib diisi").max(20, "Satuan maksimal 20 huruf").nullable(),
  fabric_qty: z.number().positive("Jumlah kain harus lebih dari 0").max(100000).nullable(),
  fabric_pcs: z.number().positive("Jumlah pcs harus lebih dari 0").max(100000).nullable(),
  production_time: z.enum(["long", "short"]).default("long"),
  photos: z.array(z.string().max(300)).max(30).default([]),
  material: optText(200),
  description: optText(5000),
  size_chart: optText(5000),
  sewing_notes: optText(5000),
  care_notes: optText(2000),
  production_cost: z.number().min(0, "Harga produksi tidak boleh negatif").max(1e9).nullable().default(null),
  selling_price: z.number().min(0, "Harga jual tidak boleh negatif").max(1e9).nullable().default(null),
  accessories: z
    .array(
      z.object({
        id: z.string().max(64),
        name: z.string().trim().min(1, "Nama aksesoris wajib diisi").max(120),
        qty: z.number().positive("Kebutuhan aksesoris harus lebih dari 0").max(100000).nullable(),
        unit: z.string().trim().min(1).max(20),
        note: optText(500),
        photos: z.array(z.string().max(300)).max(20),
      }),
    )
    .max(50)
    .default([]),
  skus: z.array(
    z.object({
      id: z.string().uuid(),
      code: z
        .string()
        .trim()
        .min(1, "Kode SKU wajib diisi")
        .max(60)
        .regex(/^[A-Z0-9-]+$/, "Kode SKU hanya huruf besar, angka, dan tanda -"),
      color: z.string().trim().min(1, "Warna wajib diisi").max(60),
      size: z.string().trim().min(1, "Size wajib diisi").max(30),
    }),
  ),
});

export type ProductInput = z.input<typeof productSchema>;

/**
 * Tambah produk (id = null) atau update produk beserta kode/warna/size SKU-nya.
 * Status aktif/nonaktif diatur per SKU di Master SKU, tidak di sini.
 */
export async function saveProduct(input: ProductInput): Promise<ActionResult<{ id: string }>> {
  const parsed = productSchema.safeParse({
    ...input,
    name: input.name.trim().replace(/\s+/g, " "),
    skus: input.skus.map((s) => ({ ...s, code: s.code.trim().toUpperCase() })),
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Data tidak valid");
  const d = parsed.data;
  const fabricFilled = [d.fabric_unit, d.fabric_qty, d.fabric_pcs].filter((v) => v !== null).length;
  if (fabricFilled !== 0 && fabricFilled !== 3) return fail("Pemakaian kain belum lengkap: isi satuan, jumlah kain, dan jumlah pcs");
  const supabase = await createClient();

  // Nama produk unik (tanpa beda huruf besar/kecil)
  const dupName = await supabase.from("products").select("id").ilike("name", escapeLike(d.name)).limit(2);
  if (dupName.error) return fail(dupName.error.message);
  if ((dupName.data ?? []).some((p) => p.id !== d.id)) return fail(`Nama produk "${d.name}" sudah dipakai`);

  // Kode SKU unik: dalam form ini dan terhadap SKU produk lain
  const codes = d.skus.map((s) => s.code);
  const seen = new Set<string>();
  for (const c of codes) {
    if (seen.has(c)) return fail(`Kode SKU ${c} dipakai lebih dari sekali`);
    seen.add(c);
  }
  if (codes.length > 0) {
    const ids = new Set(d.skus.map((s) => s.id));
    const dup = await supabase.from("skus").select("id, code").in("code", codes);
    if (dup.error) return fail(dup.error.message);
    const taken = (dup.data ?? []).find((r) => !ids.has(r.id as string));
    if (taken) return fail(`Kode SKU ${taken.code} sudah dipakai SKU lain`);
  }

  const values = {
    name: d.name,
    category: d.category,
    fabric_type: d.fabric_type,
    fabric_unit: d.fabric_unit,
    fabric_qty: d.fabric_qty,
    fabric_pcs: d.fabric_pcs,
    production_time: d.production_time,
    photos: d.photos,
    material: d.material,
    description: d.description,
    size_chart: d.size_chart,
    sewing_notes: d.sewing_notes,
    care_notes: d.care_notes,
    production_cost: d.production_cost,
    selling_price: d.selling_price,
    accessories: d.accessories,
  };
  const newMedia = new Set(productMediaPaths(d));
  if ([...newMedia].some((p) => !/^products\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(p)))
    return fail("Path foto tidak valid");

  // Foto lama yang dihapus dari produk → hapus juga dari storage
  let removedMedia: string[] = [];
  if (d.id) {
    const prev = await supabase.from("products").select("photos, accessories").eq("id", d.id).maybeSingle();
    if (prev.data) removedMedia = productMediaPaths(normalizeProduct(prev.data)).filter((p) => !newMedia.has(p));
  }
  const res = d.id
    ? await supabase.from("products").update(values).eq("id", d.id).select("id").single()
    : await supabase.from("products").insert(values).select("id").single();
  if (res.error) {
    if (res.error.code === "23505") return fail(`Nama produk "${d.name}" sudah dipakai`);
    return fail(res.error.message);
  }
  const productId = res.data.id as string;
  if (removedMedia.length) await supabase.storage.from(PRODUCT_MEDIA_BUCKET).remove(removedMedia);

  // Hanya update SKU yang benar-benar berubah
  if (d.id && d.skus.length > 0) {
    const current = await supabase
      .from("skus")
      .select("id, code, color, size")
      .eq("product_id", productId);
    if (current.error) return fail(current.error.message);
    const byId = new Map((current.data ?? []).map((r) => [r.id as string, r]));
    for (const s of d.skus) {
      const cur = byId.get(s.id);
      if (!cur) continue; // bukan SKU produk ini
      if (cur.code === s.code && cur.color === s.color && cur.size === s.size) continue;
      const up = await supabase
        .from("skus")
        .update({ code: s.code, color: s.color, size: s.size })
        .eq("id", s.id);
      if (up.error) {
        if (up.error.code === "23505") return fail(`Kode SKU ${s.code} sudah dipakai SKU lain`);
        return fail(up.error.message);
      }
    }
  }

  revalidatePath("/", "layout");
  return { ok: true, data: { id: productId } };
}

/** Ubah Waktu Produksi (long/short) satu produk — berlaku untuk semua SKU-nya. */
export async function setProductionTime(productId: string, time: "long" | "short"): Promise<ActionResult> {
  const parsed = z.object({ id: z.string().uuid(), time: z.enum(["long", "short"]) }).safeParse({ id: productId, time });
  if (!parsed.success) return fail("Data tidak valid");
  const supabase = await createClient();
  const { error } = await supabase.from("products").update({ production_time: parsed.data.time }).eq("id", parsed.data.id);
  if (error) return fail(error.message);
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

/** Hapus foto yang sudah diupload tapi form-nya dibatalkan (belum tersimpan ke produk mana pun). */
export async function discardProductMedia(paths: string[]): Promise<ActionResult> {
  const clean = paths.filter((p) => /^products\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(p));
  if (clean.length === 0) return { ok: true, data: undefined };
  const supabase = await createClient();
  // Jangan hapus foto yang ternyata dipakai produk
  const { data, error } = await supabase.from("products").select("photos, accessories");
  if (error) return fail(error.message);
  const used = new Set((data ?? []).flatMap((r) => productMediaPaths(normalizeProduct(r))));
  const orphan = clean.filter((p) => !used.has(p));
  if (orphan.length) await supabase.storage.from(PRODUCT_MEDIA_BUCKET).remove(orphan);
  return { ok: true, data: undefined };
}
