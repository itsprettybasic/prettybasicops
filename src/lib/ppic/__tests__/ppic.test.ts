import { describe, expect, it } from "vitest";
import { computeForecast, computePpic, computeRanking, DEFAULT_PARAMS, forecastPeriods, roundUpToMultiple } from "..";
import type { SkuPpicInput } from "..";

const TODAY = "2026-10-17";
const P = DEFAULT_PARAMS;

function sku(overrides: Partial<SkuPpicInput>): SkuPpicInput {
  return { launchDate: "2026-01-10", dailySales: {}, lastSaleDate: TODAY, stock: 0, inProduction: 0, ...overrides };
}

describe("Contoh 1 — produk lama", () => {
  const r = computePpic(
    sku({ dailySales: { "2026-07-20": 39, "2026-08-20": 76, "2026-09-20": 75, "2026-10-15": 37 }, stock: 4 }),
    P,
    TODAY,
  );
  it("forecast bobot normal", () => {
    expect(r.method).toBe("normal");
    expect(r.forecastMonth).toBeCloseTo(68.1, 6);
    expect(r.forecastDay).toBeCloseTo(2.27, 6);
  });
  it("min, max, status, saran, hari cover", () => {
    expect(r.minStock).toBe(48);
    expect(r.maxStock).toBe(80);
    expect(r.status).toBe("PRODUKSI");
    expect(r.suggestion).toBe(76);
    expect(r.daysCover).toBe(1);
  });
});

describe("Contoh 2 — umur 2 bulan", () => {
  it("pakai H-2 40% + H-1 60%", () => {
    const f = computeForecast(sku({ launchDate: "2026-08-01", dailySales: { "2026-08-20": 20, "2026-09-20": 30 } }), P, TODAY);
    expect(f.method).toBe("two_months");
    expect(f.forecastMonth).toBeCloseTo(26, 6);
  });
});

describe("Contoh 3 — periode 30 hari mundur dari H-1 minggu", () => {
  it("periode dihitung dari 7 hari lalu", () => {
    expect(forecastPeriods(TODAY)).toEqual({
      h3: { start: "2026-07-13", end: "2026-08-11" },
      h2: { start: "2026-08-12", end: "2026-09-10" },
      h1: { start: "2026-09-11", end: "2026-10-10" },
      current: { start: "2026-10-11", end: "2026-10-17" },
    });
    expect(forecastPeriods("2026-11-22").h1).toEqual({ start: "2026-10-17", end: "2026-11-15" });
  });
  it("sales dijumlah per periode, bukan per bulan kalender", () => {
    const f = computeForecast(
      sku({ dailySales: { "2026-08-11": 10, "2026-08-12": 20, "2026-09-10": 5, "2026-09-11": 7, "2026-10-10": 3, "2026-10-11": 99 } }),
      P,
      TODAY,
    );
    expect(f.sales).toEqual({ h3: 10, h2: 25, h1: 10, current: 99 });
    expect(f.forecastMonth).toBeCloseTo(0.2 * 10 + 0.3 * 25 + 0.5 * 10, 6);
  });
  it("periode bisa diatur (28 hari, berakhir 0 hari lalu, pengali 3)", () => {
    expect(forecastPeriods(TODAY, { period_days: 28, period_end_offset_days: 0 }).h1).toEqual({ start: "2026-09-20", end: "2026-10-17" });
    const f = computeForecast(sku({ launchDate: "2026-10-10", dailySales: { "2026-10-12": 10 } }), { ...P, period_end_offset_days: 0, weekly_multiplier: 3 }, TODAY);
    expect(f.forecastMonth).toBe(30);
  });
  it("launch setelah awal H-2 → pakai H-1 saja", () => {
    const f = computeForecast(sku({ launchDate: "2026-08-20", dailySales: { "2026-08-20": 10, "2026-09-20": 30 } }), P, TODAY);
    expect(f.method).toBe("one_month");
    expect(f.forecastMonth).toBe(30);
  });
});

describe("Contoh 4 — produk baru bulan berjalan", () => {
  it("prorata mingguan", () => {
    const r = computePpic(sku({ launchDate: "2026-10-03", dailySales: { "2026-10-15": 10 }, stock: 5 }), P, TODAY);
    expect(r.daysLive).toBe(14);
    expect(r.method).toBe("weekly");
    expect(r.forecastMonth).toBe(20);
  });
  it("1 minggu terjual 10 → 40/bulan", () => {
    const f = computeForecast(sku({ launchDate: "2026-10-10", dailySales: { "2026-10-12": 6, "2026-10-16": 4 } }), P, TODAY);
    expect(f.method).toBe("weekly");
    expect(f.forecastMonth).toBe(40);
  });
});

describe("Contoh 5 — produk sangat baru", () => {
  it("BARU tanpa forecast", () => {
    const r = computePpic(sku({ launchDate: "2026-10-12", dailySales: { "2026-10-15": 4 }, stock: 10 }), P, TODAY);
    expect(r.daysLive).toBe(5);
    expect(r.status).toBe("BARU");
    expect(r.forecastMonth).toBeNull();
    expect(r.minStock).toBeNull();
    expect(r.maxStock).toBeNull();
    expect(r.suggestion).toBe(0);
  });
});

describe("Contoh 6 — overstock", () => {
  it("stock > max × 1,5", () => {
    const r = computePpic(sku({ dailySales: { "2026-07-20": 21, "2026-08-20": 21, "2026-09-20": 21 }, stock: 62 }), P, TODAY);
    expect(r.forecastMonth).toBeCloseTo(21, 6);
    expect(r.maxStock).toBe(25);
    expect(r.status).toBe("OVERSTOCK");
    expect(r.suggestion).toBe(0);
  });
});

describe("Contoh 7 — MOQ", () => {
  it("dibulatkan ke kelipatan MOQ", () => {
    expect(roundUpToMultiple(76, 6)).toBe(78);
    const r = computePpic(
      sku({ dailySales: { "2026-07-20": 39, "2026-08-20": 76, "2026-09-20": 75 }, stock: 4 }),
      { ...P, moq: 6 },
      TODAY,
    );
    expect(r.suggestion).toBe(78);
  });
});

describe("Contoh 8 — ranking", () => {
  it("700, 200, 60, 40 → A, B, C, C", () => {
    const ranks = computeRanking(new Map([["a", 700], ["b", 200], ["c", 60], ["d", 40]]), P);
    expect([...["a", "b", "c", "d"]].map((id) => ranks.get(id))).toEqual(["A", "B", "C", "C"]);
  });
  it("SKU teratas selalu A dan total 0 selalu C", () => {
    const ranks = computeRanking(new Map([["a", 900], ["b", 100], ["z", 0]]), P);
    expect(ranks.get("a")).toBe("A");
    expect(ranks.get("b")).toBe("C"); // kumulatif 100% > 90%
    expect(ranks.get("z")).toBe("C");
  });
});

describe("Status lain", () => {
  const oldSales = { "2026-07-20": 39, "2026-08-20": 76, "2026-09-20": 75 };
  it("HABIS: stock 0, saran dikurangi yang sedang diproduksi", () => {
    const r = computePpic(sku({ dailySales: oldSales, stock: 0, inProduction: 30 }), P, TODAY);
    expect(r.status).toBe("HABIS");
    expect(r.suggestion).toBe(50);
  });
  it("STOP: forecast rendah dan stock 0", () => {
    const r = computePpic(sku({ dailySales: { "2026-07-20": 3, "2026-08-20": 3, "2026-09-20": 3 }, stock: 0 }), P, TODAY);
    expect(r.status).toBe("STOP");
  });
  it("OVERSTOCK: forecast rendah, stock masih ada", () => {
    const r = computePpic(sku({ dailySales: { "2026-07-20": 3, "2026-08-20": 3, "2026-09-20": 3 }, stock: 8 }), P, TODAY);
    expect(r.status).toBe("OVERSTOCK");
  });
  it("DEADSTOCK: tidak ada sales 60 hari", () => {
    const r = computePpic(
      sku({ dailySales: { "2026-07-20": 30 }, lastSaleDate: "2026-07-31", stock: 12 }),
      P,
      TODAY,
    );
    expect(r.status).toBe("DEADSTOCK");
  });
  it("AMAN: di atas Min, di bawah batas overstock", () => {
    const r = computePpic(sku({ dailySales: oldSales, stock: 60 }), P, TODAY);
    expect(r.status).toBe("AMAN");
    expect(r.suggestion).toBe(0);
  });
  it("PRODUKSI memperhitungkan qty yang sedang diproduksi", () => {
    const r = computePpic(sku({ dailySales: oldSales, stock: 10, inProduction: 50 }), P, TODAY);
    expect(r.status).toBe("AMAN");
  });
  it("parameter Min 28 hari mengubah Min stock", () => {
    const r = computePpic(sku({ dailySales: oldSales, stock: 4 }), { ...P, min_cover_days: 28 }, TODAY);
    expect(r.minStock).toBe(Math.ceil(2.27 * 28));
  });
});

describe("Forecast 0", () => {
  it("Min/Max 0, bukan -0", () => {
    const r = computePpic(sku({ dailySales: { "2026-07-20": 0, "2026-08-20": 0, "2026-09-20": 0 }, stock: 5 }), P, TODAY);
    expect(Object.is(r.minStock, 0)).toBe(true);
    expect(Object.is(r.maxStock, 0)).toBe(true);
  });
});

describe("Waktu Produksi Long / Short", () => {
  const sales = { "2026-07-20": 39, "2026-08-20": 76, "2026-09-20": 75, "2026-10-15": 37 };
  it("Short pakai Min/Max cover Short", () => {
    const r = computePpic(sku({ dailySales: sales, stock: 4, productionTime: "short" }), P, TODAY);
    expect(r.minStock).toBe(Math.ceil(2.27 * P.short_min_cover_days));
    expect(r.maxStock).toBe(Math.ceil(2.27 * P.short_max_cover_days));
    expect(r.suggestion).toBe(r.maxStock! - 4);
  });
  it("tanpa productionTime = Long", () => {
    const a = computePpic(sku({ dailySales: sales, stock: 4 }), P, TODAY);
    const b = computePpic(sku({ dailySales: sales, stock: 4, productionTime: "long" }), P, TODAY);
    expect(a.minStock).toBe(b.minStock);
    expect(a.maxStock).toBe(Math.ceil(2.27 * P.max_cover_days));
  });
});
