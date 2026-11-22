import { daysBetween, forecastPeriods, sumRange } from "./dates";
import type { ForecastResult, PpicParams, SkuPpicInput } from "./types";

/**
 * Forecast per periode dari 3 periode `period_days` hari yang dihitung mundur dari `period_end_offset_days` hari lalu
 * (default: H-1 = 30 hari s/d 7 hari lalu, H-2 = 30 hari sebelumnya, H-3 = 30 hari sebelumnya lagi).
 *
 * Produk baru (berdasarkan tanggal launch):
 * - sudah live sejak awal H-3 → bobot normal H-3/H-2/H-1
 * - sudah live sejak awal H-2 → bobot 2 periode H-2/H-1
 * - sudah live sejak awal H-1 → H-1 saja
 * - live ≥ `new_product_min_days` hari → prorata mingguan: sales per minggu × `weekly_multiplier`
 * - selain itu belum ada forecast
 */
export function computeForecast(sku: SkuPpicInput, params: PpicParams, today: string): ForecastResult {
  const periods = forecastPeriods(today, params);
  const sales = {
    h3: sumRange(sku.dailySales, periods.h3),
    h2: sumRange(sku.dailySales, periods.h2),
    h1: sumRange(sku.dailySales, periods.h1),
    current: sumRange(sku.dailySales, periods.current),
  };
  const daysLive = daysBetween(sku.launchDate, today);
  const launch = sku.launchDate;

  if (launch <= periods.h3.start) {
    const fm = (params.weight_h3 * sales.h3 + params.weight_h2 * sales.h2 + params.weight_h1 * sales.h1) / 100;
    return { forecastMonth: fm, method: "normal", sales, daysLive };
  }
  if (launch <= periods.h2.start) {
    const fm = (params.weight2_h2 * sales.h2 + params.weight2_h1 * sales.h1) / 100;
    return { forecastMonth: fm, method: "two_months", sales, daysLive };
  }
  if (launch <= periods.h1.start) {
    return { forecastMonth: sales.h1, method: "one_month", sales, daysLive };
  }
  if (daysLive >= params.new_product_min_days) {
    // Prorata mingguan: semua sales sejak launch ÷ jumlah minggu penuh × multiplier (1 minggu 10 pcs × 4 → 40/bulan)
    const salesSinceLaunch = sumRange(sku.dailySales, { start: launch, end: today });
    const weeks = Math.max(1, Math.floor(daysLive / 7));
    return { forecastMonth: (salesSinceLaunch / weeks) * params.weekly_multiplier, method: "weekly", sales, daysLive };
  }
  return { forecastMonth: null, method: "none", sales, daysLive };
}

export const FORECAST_METHOD_LABEL: Record<ForecastResult["method"], string> = {
  normal: "bobot normal 3 periode",
  two_months: "2 periode (H-2 + H-1)",
  one_month: "1 periode (H-1)",
  weekly: "prorata mingguan",
  none: "belum ada forecast",
};
