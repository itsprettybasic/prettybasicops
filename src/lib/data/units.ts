import "server-only";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_UNITS, type UnitKind, type UnitLists } from "@/lib/units";

/** Daftar satuan per jenis (urutan bawaan dulu, lalu satuan tambahan sesuai waktu dibuat). */
export async function getUnits(): Promise<UnitLists> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("measure_units")
    .select("kind, name")
    .order("sort")
    .order("created_at");
  if (error || !data?.length) return DEFAULT_UNITS;
  const out: UnitLists = { kain: [], aksesoris: [] };
  for (const r of data as { kind: UnitKind; name: string }[]) out[r.kind]?.push(r.name);
  return out;
}
