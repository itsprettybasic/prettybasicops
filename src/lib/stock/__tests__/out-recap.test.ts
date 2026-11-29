import { describe, expect, it } from "vitest";
import { buildOutRecap, detectPreset, parseRecapFilter, presetRange, previousRange, type RecapLine } from "../out-recap";

const line = (o: Partial<RecapLine>): RecapLine => ({
  doc_id: "d1",
  doc_no: "OUT-1",
  doc_date: "2026-11-27",
  created_at: "2026-11-27T09:00:00Z",
  type: "sales",
  channel: "shopee",
  warehouse_id: "w1",
  warehouse_name: "Gudang Utama",
  created_by_name: "Admin",
  note: null,
  sku_id: "s1",
  code: "A-HTM-S",
  product_name: "Alba",
  color: "Hitam",
  size: "S",
  qty: 1,
  ...o,
});

const lines: RecapLine[] = [
  line({ qty: 5 }),
  line({ sku_id: "s2", code: "A-HTM-M", size: "M", qty: 3 }),
  line({ doc_id: "d2", doc_no: "OUT-2", channel: "tiktok", qty: 2 }),
  line({ doc_id: "d3", doc_no: "OUT-3", doc_date: "2026-11-28", type: "damage", channel: null, sku_id: "s3", product_name: "Bela", color: "Putih", qty: 1, warehouse_id: "w2" }),
];

describe("buildOutRecap", () => {
  it("menghitung total, grup, produk, SKU dan harian", () => {
    const r = buildOutRecap({ from: "2026-11-27", to: "2026-11-28", lines, prev: [{ type: "sales", channel: "shopee", warehouse_id: "w1", total_qty: 10 }] });
    expect(r.pcs).toBe(11);
    expect(r.docs).toBe(3);
    expect(r.products).toBe(2);
    expect(r.skus).toBe(3);
    expect(r.groups.map((g) => [g.label, g.pcs])).toEqual([["Shopee", 8], ["TikTok Shop", 2], ["Damage", 1]]);
    expect(r.productRows[0]).toMatchObject({ name: "Alba", pcs: 10, byGroup: { "ch:shopee": 8, "ch:tiktok": 2 } });
    expect(r.daily.map((d) => d.pcs)).toEqual([10, 1]);
    expect(r.busiestDay?.date).toBe("2026-11-27");
    expect(r.colors[0]).toMatchObject({ name: "Hitam", pcs: 10 });
    expect(r.prevPcs).toBe(10);
    expect(r.documents[0].doc_no).toBe("OUT-3");
  });

  it("filter channel, tipe dan gudang", () => {
    const base = { from: "2026-11-27", to: "2026-11-28", lines };
    expect(buildOutRecap(base, { type: "sales", channel: "tiktok", warehouse: "all" }).pcs).toBe(2);
    expect(buildOutRecap(base, { type: "damage", channel: "all", warehouse: "all" }).pcs).toBe(1);
    expect(buildOutRecap(base, { type: "all", channel: "all", warehouse: "w2" }).pcs).toBe(1);
  });
});

describe("periode", () => {
  it("preset & periode sebelumnya", () => {
    expect(presetRange("yesterday", "2026-11-28")).toEqual({ from: "2026-11-27", to: "2026-11-27" });
    expect(presetRange("last_month", "2026-11-28")).toEqual({ from: "2026-10-01", to: "2026-10-31" });
    expect(presetRange("7d", "2026-11-28")).toEqual({ from: "2026-11-22", to: "2026-11-28" });
    expect(detectPreset("2026-11-01", "2026-11-28", "2026-11-28")).toBe("month");
    expect(detectPreset("2026-11-03", "2026-11-05", "2026-11-28")).toBe("custom");
    expect(previousRange("2026-11-22", "2026-11-28")).toEqual({ from: "2026-11-15", to: "2026-11-21" });
  });

  it("parse filter dari URL", () => {
    expect(parseRecapFilter({ type: "sales", channel: "shopee", wh: "x" })).toEqual({ type: "sales", channel: "shopee", warehouse: "all" });
    expect(parseRecapFilter({ type: "transfer_out" }).type).toBe("all");
  });
});
