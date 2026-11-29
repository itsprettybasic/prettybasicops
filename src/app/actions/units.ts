"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { normalizeUnit, type UnitKind } from "@/lib/units";
import type { ActionResult } from "./stock";

/** Tambah satuan baru ke daftar (kalau sudah ada, pakai yang ada). */
export async function addUnit(kind: UnitKind, name: string): Promise<ActionResult<string>> {
  const unit = normalizeUnit(name);
  if (kind !== "kain" && kind !== "aksesoris") return { ok: false, error: "Jenis satuan tidak dikenal" };
  if (!unit) return { ok: false, error: "Nama satuan wajib diisi" };
  if (unit.length > 20) return { ok: false, error: "Nama satuan maksimal 20 huruf" };
  const supabase = await createClient();
  const { error } = await supabase.from("measure_units").upsert({ kind, name: unit }, { onConflict: "kind,name", ignoreDuplicates: true });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/", "layout");
  return { ok: true, data: unit };
}
