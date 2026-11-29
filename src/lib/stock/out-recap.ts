import { addDays, differenceInCalendarDays, format, parseISO, startOfMonth, subMonths, endOfMonth } from "date-fns";
import { CHANNELS, CHANNEL_LABEL, OUT_TYPES, TYPE_LABEL, type MovementType, type SalesChannel } from "@/lib/constants";

/**
 * Rekap Barang Keluar — agregasi murni (dipakai halaman, dokumen cetak & Excel).
 * Satu "grup" = channel untuk Sales (Shopee, TikTok Shop, ...) atau tipe lain (Damage, Giveaway, Adjustment −).
 */

export interface RecapLine {
  doc_id: string;
  doc_no: string;
  doc_date: string;
  created_at: string;
  type: MovementType;
  channel: SalesChannel | null;
  warehouse_id: string;
  warehouse_name: string | null;
  created_by_name: string | null;
  note: string | null;
  sku_id: string;
  code: string;
  product_name: string;
  color: string;
  size: string;
  qty: number;
}

/** Ringkasan per catatan periode pembanding (tanpa rincian SKU). */
export interface RecapPrevDoc {
  type: MovementType;
  channel: SalesChannel | null;
  warehouse_id: string;
  total_qty: number;
}

export interface RecapFilter {
  type: MovementType | "all";
  /** Channel sales; "all" = semua */
  channel: SalesChannel | "all";
  /** Gudang; "all" = semua */
  warehouse: string | "all";
}

export const ALL_FILTER: RecapFilter = { type: "all", channel: "all", warehouse: "all" };

export interface RecapGroup {
  key: string;
  label: string;
  pcs: number;
  docs: number;
  products: number;
  skus: number;
  /** Persen dari total pcs */
  pct: number;
}

export interface RecapProduct {
  name: string;
  pcs: number;
  skus: number;
  docs: number;
  /** pcs per grup (key → pcs) */
  byGroup: Record<string, number>;
}

export interface RecapSku {
  sku_id: string;
  code: string;
  product_name: string;
  color: string;
  size: string;
  pcs: number;
  byGroup: Record<string, number>;
}

export interface RecapDay {
  date: string;
  pcs: number;
  docs: number;
  byGroup: Record<string, number>;
}

export interface RecapDoc {
  id: string;
  doc_no: string;
  doc_date: string;
  created_at: string;
  type: MovementType;
  channel: SalesChannel | null;
  group: string;
  warehouse_name: string | null;
  created_by_name: string | null;
  note: string | null;
  skus: number;
  pcs: number;
}

export interface RecapAttr {
  name: string;
  pcs: number;
  pct: number;
}

export interface OutRecap {
  from: string;
  to: string;
  /** Jumlah hari dalam rentang (inklusif) */
  days: number;
  /** Hari yang ada barang keluarnya */
  activeDays: number;
  pcs: number;
  docs: number;
  products: number;
  skus: number;
  avgPerDay: number;
  /** Total periode sebelumnya (panjang sama) — null kalau tidak dimuat */
  prevPcs: number | null;
  prevDocs: number | null;
  groups: RecapGroup[];
  daily: RecapDay[];
  productRows: RecapProduct[];
  skuRows: RecapSku[];
  colors: RecapAttr[];
  sizes: RecapAttr[];
  documents: RecapDoc[];
  busiestDay: RecapDay | null;
}

/** Urutan tetap: channel sales dulu, lalu tipe non-sales. */
const GROUP_ORDER = [...CHANNELS.map((c) => `ch:${c}`), ...OUT_TYPES.filter((t) => t !== "sales").map((t) => `type:${t}`)];

export function groupKey(type: MovementType, channel: SalesChannel | null): string {
  return type === "sales" ? `ch:${channel ?? "lainnya"}` : `type:${type}`;
}

export function groupLabel(key: string): string {
  if (key.startsWith("ch:")) {
    const c = key.slice(3) as SalesChannel;
    return c === "lainnya" ? "Sales Lainnya" : CHANNEL_LABEL[c];
  }
  return TYPE_LABEL[key.slice(5) as MovementType] ?? key;
}

export const groupOrder = (key: string) => {
  const i = GROUP_ORDER.indexOf(key);
  return i === -1 ? 99 : i;
};

function matches(f: RecapFilter, d: { type: MovementType; channel: SalesChannel | null; warehouse_id: string }) {
  if (f.type !== "all" && d.type !== f.type) return false;
  if (f.channel !== "all" && (d.type !== "sales" || (d.channel ?? "lainnya") !== f.channel)) return false;
  if (f.warehouse !== "all" && d.warehouse_id !== f.warehouse) return false;
  return true;
}

const add = (m: Record<string, number>, k: string, v: number) => {
  m[k] = (m[k] ?? 0) + v;
};

export function rangeDays(from: string, to: string): string[] {
  const n = differenceInCalendarDays(parseISO(to), parseISO(from));
  const out: string[] = [];
  for (let i = 0; i <= n; i++) out.push(format(addDays(parseISO(from), i), "yyyy-MM-dd"));
  return out;
}

/** Rentang periode sebelumnya dengan panjang yang sama, tepat sebelum `from`. */
export function previousRange(from: string, to: string): { from: string; to: string } {
  const len = differenceInCalendarDays(parseISO(to), parseISO(from)) + 1;
  return {
    from: format(addDays(parseISO(from), -len), "yyyy-MM-dd"),
    to: format(addDays(parseISO(from), -1), "yyyy-MM-dd"),
  };
}

export function buildOutRecap(
  input: { from: string; to: string; lines: RecapLine[]; prev?: RecapPrevDoc[] | null },
  filter: RecapFilter = ALL_FILTER,
): OutRecap {
  const { from, to } = input;
  const lines = input.lines.filter((l) => matches(filter, l));

  const groups = new Map<string, { pcs: number; docs: Set<string>; products: Set<string>; skus: Set<string> }>();
  const products = new Map<string, { pcs: number; skus: Set<string>; docs: Set<string>; byGroup: Record<string, number> }>();
  const skus = new Map<string, RecapSku>();
  const days = new Map<string, { pcs: number; docs: Set<string>; byGroup: Record<string, number> }>();
  const docs = new Map<string, RecapDoc>();
  const colors = new Map<string, number>();
  const sizes = new Map<string, number>();
  let pcs = 0;

  for (const l of lines) {
    const g = groupKey(l.type, l.channel);
    pcs += l.qty;

    const gr = groups.get(g) ?? { pcs: 0, docs: new Set(), products: new Set(), skus: new Set() };
    gr.pcs += l.qty;
    gr.docs.add(l.doc_id);
    gr.products.add(l.product_name);
    gr.skus.add(l.sku_id);
    groups.set(g, gr);

    const p = products.get(l.product_name) ?? { pcs: 0, skus: new Set(), docs: new Set(), byGroup: {} };
    p.pcs += l.qty;
    p.skus.add(l.sku_id);
    p.docs.add(l.doc_id);
    add(p.byGroup, g, l.qty);
    products.set(l.product_name, p);

    const s =
      skus.get(l.sku_id) ??
      { sku_id: l.sku_id, code: l.code, product_name: l.product_name, color: l.color, size: l.size, pcs: 0, byGroup: {} };
    s.pcs += l.qty;
    add(s.byGroup, g, l.qty);
    skus.set(l.sku_id, s);

    const d = days.get(l.doc_date) ?? { pcs: 0, docs: new Set(), byGroup: {} };
    d.pcs += l.qty;
    d.docs.add(l.doc_id);
    add(d.byGroup, g, l.qty);
    days.set(l.doc_date, d);

    const doc =
      docs.get(l.doc_id) ??
      {
        id: l.doc_id,
        doc_no: l.doc_no,
        doc_date: l.doc_date,
        created_at: l.created_at,
        type: l.type,
        channel: l.channel,
        group: g,
        warehouse_name: l.warehouse_name,
        created_by_name: l.created_by_name,
        note: l.note,
        skus: 0,
        pcs: 0,
      };
    doc.skus++;
    doc.pcs += l.qty;
    docs.set(l.doc_id, doc);

    const color = l.color.trim() || "—";
    const size = l.size.trim() || "—";
    colors.set(color, (colors.get(color) ?? 0) + l.qty);
    sizes.set(size, (sizes.get(size) ?? 0) + l.qty);
  }

  const pct = (n: number) => (pcs > 0 ? (n / pcs) * 100 : 0);
  const allDays = rangeDays(from, to);
  const daily: RecapDay[] = allDays.map((date) => {
    const d = days.get(date);
    return { date, pcs: d?.pcs ?? 0, docs: d?.docs.size ?? 0, byGroup: d?.byGroup ?? {} };
  });
  const busiestDay = daily.reduce<RecapDay | null>((b, d) => (d.pcs > 0 && (!b || d.pcs > b.pcs) ? d : b), null);

  const prev = input.prev ? input.prev.filter((d) => matches(filter, d)) : null;

  const attr = (m: Map<string, number>): RecapAttr[] =>
    [...m.entries()].map(([name, v]) => ({ name, pcs: v, pct: pct(v) })).sort((a, b) => b.pcs - a.pcs);

  return {
    from,
    to,
    days: allDays.length,
    activeDays: days.size,
    pcs,
    docs: docs.size,
    products: products.size,
    skus: skus.size,
    avgPerDay: allDays.length ? pcs / allDays.length : 0,
    prevPcs: prev ? prev.reduce((s, d) => s + d.total_qty, 0) : null,
    prevDocs: prev ? prev.length : null,
    groups: [...groups.entries()]
      .map(([key, g]) => ({
        key,
        label: groupLabel(key),
        pcs: g.pcs,
        docs: g.docs.size,
        products: g.products.size,
        skus: g.skus.size,
        pct: pct(g.pcs),
      }))
      .sort((a, b) => groupOrder(a.key) - groupOrder(b.key)),
    daily,
    productRows: [...products.entries()]
      .map(([name, p]) => ({ name, pcs: p.pcs, skus: p.skus.size, docs: p.docs.size, byGroup: p.byGroup }))
      .sort((a, b) => b.pcs - a.pcs || a.name.localeCompare(b.name)),
    skuRows: [...skus.values()].sort((a, b) => b.pcs - a.pcs || a.code.localeCompare(b.code)),
    colors: attr(colors),
    sizes: attr(sizes),
    documents: [...docs.values()].sort(
      (a, b) => b.doc_date.localeCompare(a.doc_date) || b.created_at.localeCompare(a.created_at),
    ),
    busiestDay,
  };
}

/** Persen perubahan vs periode sebelumnya; null kalau tidak bisa dibandingkan. */
export function changePct(now: number, prev: number | null): number | null {
  if (prev === null || prev === 0) return null;
  return ((now - prev) / prev) * 100;
}

// ── Preset periode ─────────────────────────────────────

export type RangePreset = "today" | "yesterday" | "7d" | "30d" | "month" | "last_month" | "custom";

export const PRESET_LABEL: Record<Exclude<RangePreset, "custom">, string> = {
  today: "Hari Ini",
  yesterday: "Kemarin",
  "7d": "7 Hari Terakhir",
  "30d": "30 Hari Terakhir",
  month: "Bulan Ini",
  last_month: "Bulan Lalu",
};

const iso = (d: Date) => format(d, "yyyy-MM-dd");

export function presetRange(preset: Exclude<RangePreset, "custom">, today: string): { from: string; to: string } {
  const t = parseISO(today);
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "yesterday": {
      const y = iso(addDays(t, -1));
      return { from: y, to: y };
    }
    case "7d":
      return { from: iso(addDays(t, -6)), to: today };
    case "30d":
      return { from: iso(addDays(t, -29)), to: today };
    case "month":
      return { from: iso(startOfMonth(t)), to: today };
    case "last_month": {
      const m = subMonths(t, 1);
      return { from: iso(startOfMonth(m)), to: iso(endOfMonth(m)) };
    }
  }
}

export function detectPreset(from: string, to: string, today: string): RangePreset {
  for (const p of Object.keys(PRESET_LABEL) as Exclude<RangePreset, "custom">[]) {
    const r = presetRange(p, today);
    if (r.from === from && r.to === to) return p;
  }
  return "custom";
}

// ── Parameter URL (halaman & dokumen cetak) ─────────────

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function validDate(s: string | undefined | null): s is string {
  return !!s && DATE_RE.test(s) && !Number.isNaN(parseISO(s).getTime());
}

export function parseRecapFilter(p: { type?: string; channel?: string; wh?: string }): RecapFilter {
  return {
    type: p.type && (OUT_TYPES as string[]).includes(p.type) ? (p.type as MovementType) : "all",
    channel: p.channel && (CHANNELS as string[]).includes(p.channel) ? (p.channel as SalesChannel) : "all",
    warehouse: p.wh && /^[0-9a-f-]{36}$/i.test(p.wh) ? p.wh : "all",
  };
}

export function recapQuery(from: string, to: string, f: RecapFilter): string {
  const q = new URLSearchParams({ from, to });
  if (f.type !== "all") q.set("type", f.type);
  if (f.channel !== "all") q.set("channel", f.channel);
  if (f.warehouse !== "all") q.set("wh", f.warehouse);
  return q.toString();
}

/** Keterangan filter untuk judul dokumen / file, mis. "Sales Shopee". */
export function filterLabel(f: RecapFilter, warehouseName?: string | null): string {
  const parts: string[] = [];
  if (f.channel !== "all") parts.push(`Sales ${CHANNEL_LABEL[f.channel]}`);
  else if (f.type !== "all") parts.push(TYPE_LABEL[f.type]);
  if (f.warehouse !== "all" && warehouseName) parts.push(warehouseName);
  return parts.join(" · ");
}
