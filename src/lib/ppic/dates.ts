import { addDays as addDaysFns, addMonths, differenceInCalendarDays, format, getDaysInMonth, parseISO, startOfMonth } from "date-fns";

/** Key bulan `yyyy-MM` untuk tanggal `yyyy-MM-dd`. */
export function monthKey(date: string): string {
  return date.slice(0, 7);
}

/** Bulan relatif terhadap `today`: 0 = bulan berjalan, -1 = H-1, dst. Mengembalikan tanggal awal bulan `yyyy-MM-dd`. */
export function monthStart(today: string, offset: number): string {
  return format(addMonths(startOfMonth(parseISO(today)), offset), "yyyy-MM-dd");
}

export function daysBetween(from: string, to: string): number {
  return differenceInCalendarDays(parseISO(to), parseISO(from));
}

export function daysInMonth(monthStartDate: string): number {
  return getDaysInMonth(parseISO(monthStartDate));
}

export function addDays(date: string, days: number): string {
  return format(addDaysFns(parseISO(date), days), "yyyy-MM-dd");
}

export interface DateRange {
  /** inklusif, `yyyy-MM-dd` */
  start: string;
  /** inklusif, `yyyy-MM-dd` */
  end: string;
}

export interface ForecastPeriods {
  h3: DateRange;
  h2: DateRange;
  h1: DateRange;
  /** Minggu terakhir (setelah periode H-1 sampai hari ini) */
  current: DateRange;
}

/**
 * Periode forecast = 3 × `periodDays` hari, dihitung mundur dari `endOffset` hari lalu (default 30 hari dari H-1 minggu).
 * Contoh hari ini 22 Nov: H-1 = 17 Okt–15 Nov, H-2 = 17 Sep–16 Okt, H-3 = 18 Agu–16 Sep, 7 hari terakhir = 16–22 Nov.
 */
export function forecastPeriods(
  today: string,
  opts: { period_days: number; period_end_offset_days: number } = { period_days: 30, period_end_offset_days: 7 },
): ForecastPeriods {
  const PERIOD_DAYS = opts.period_days;
  const end1 = addDays(today, -opts.period_end_offset_days);
  const range = (n: number): DateRange => ({
    start: addDays(end1, -PERIOD_DAYS * n + 1),
    end: addDays(end1, -PERIOD_DAYS * (n - 1)),
  });
  return { h3: range(3), h2: range(2), h1: range(1), current: { start: addDays(end1, 1), end: today } };
  // current kosong (start > end) jika offset 0
}

/** Jumlah penjualan harian (key `yyyy-MM-dd`) dalam rentang inklusif. */
export function sumRange(daily: Record<string, number>, range: DateRange): number {
  let total = 0;
  for (const [date, qty] of Object.entries(daily)) if (date >= range.start && date <= range.end) total += qty;
  return total;
}
