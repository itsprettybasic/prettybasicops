/** Warna tetap per grup rekap (channel / tipe) — dipakai di halaman & dokumen cetak. */
const GROUP_COLOR: Record<string, string> = {
  "ch:shopee": "#EE4D2D",
  "ch:tiktok": "#111827",
  "ch:instagram": "#C13584",
  "ch:website": "#2563EB",
  "ch:offline": "#16A34A",
  "ch:lainnya": "#64748B",
  "type:damage": "#D97706",
  "type:giveaway": "#7C3AED",
  "type:adjustment_out": "#94A3B8",
};

export const groupColor = (key: string) => GROUP_COLOR[key] ?? "#64748B";
