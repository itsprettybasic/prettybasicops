/** Satuan kain & aksesoris. Daftar lengkapnya ada di tabel measure_units (bisa ditambah lewat "+ Tambah satuan"). */
export type UnitKind = "kain" | "aksesoris";
export type UnitLists = Record<UnitKind, string[]>;

/** Dipakai kalau tabel satuan belum bisa dimuat. */
export const DEFAULT_UNITS: UnitLists = {
  kain: ["kg", "yard", "meter", "roll"],
  aksesoris: ["pcs", "pasang", "set", "lembar", "cm", "meter", "yard"],
};

/** "  Lusin " → "lusin" */
export function normalizeUnit(s: string): string {
  return s.replace(/\s+/g, " ").trim().toLowerCase();
}

/** Label tampilan: kg → "KG", yard → "Yard", lusin → "Lusin" */
export function unitLabel(u: string | null | undefined): string {
  const t = (u ?? "").trim();
  if (!t) return "—";
  if (t.toLowerCase() === "kg") return "KG";
  return t.charAt(0).toUpperCase() + t.slice(1);
}
