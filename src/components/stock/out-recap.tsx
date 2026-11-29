"use client";

import { useMemo, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { CalendarDays, FileSpreadsheet, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard, StatGrid } from "@/components/ui/stat-card";
import { Panel, Toolbar } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { FilterChip } from "@/components/ui/filter-chip";
import { SearchInput } from "@/components/ui/search-input";
import { InfoBanner } from "@/components/ui/info-banner";
import { EmptyRow, Pagination, SkeletonRows } from "@/components/ui/table-parts";
import { useAppData } from "@/components/providers/app-data";
import { DocumentButton } from "@/components/print/document-viewer";
import { DocumentDetailModal } from "@/components/stock/document-detail-modal";
import { buildWorkbook, downloadWorkbook, type SheetSpec } from "@/lib/excel/download";
import { outRecapName, stockDocName } from "@/lib/doc-names";
import {
  CHANNELS,
  CHANNEL_LABEL,
  OUT_TYPES,
  TYPE_LABEL,
  TYPE_OPTION_LABEL,
  TYPE_TONE,
  type MovementType,
  type SalesChannel,
} from "@/lib/constants";
import { fmtDate, fmtDateLong, fmtDec, fmtInt, fmtTime } from "@/lib/format";
import { cn } from "@/lib/cn";
import {
  PRESET_LABEL,
  buildOutRecap,
  changePct,
  detectPreset,
  filterLabel,
  presetRange,
  recapQuery,
  type RangePreset,
  type RecapFilter,
  type RecapGroup,
} from "@/lib/stock/out-recap";
import { groupColor } from "@/lib/stock/recap-colors";
import type { OutRecapData } from "@/lib/data/out-recap";

const PRESETS = Object.keys(PRESET_LABEL) as Exclude<RangePreset, "custom">[];

function ChangeText({ pct }: { pct: number | null }) {
  if (pct === null) return <>Tidak ada data periode sebelumnya</>;
  const up = pct > 0;
  return (
    <>
      <span className={cn("font-semibold", up ? "text-neg" : pct < 0 ? "text-pos" : "text-grey-1")}>
        {up ? "▲" : pct < 0 ? "▼" : "•"} {fmtDec(Math.abs(pct))}%
      </span>{" "}
      vs periode sebelumnya
    </>
  );
}

/** Bar horizontal sederhana. */
function Bar({ pct, color = "var(--color-primary-2)" }: { pct: number; color?: string }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-line-2">
      <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(pct, pct > 0 ? 1.5 : 0))}%`, background: color }} />
    </div>
  );
}

function GroupDot({ k }: { k: string }) {
  return <span className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: groupColor(k) }} />;
}

function RankList({
  title,
  sub,
  rows,
  empty,
}: {
  title: string;
  sub?: string;
  rows: { name: React.ReactNode; hint?: React.ReactNode; pcs: number }[];
  empty: string;
}) {
  const max = rows[0]?.pcs ?? 0;
  return (
    <Panel title={title} sub={sub} className="mb-0">
      {rows.length === 0 ? (
        <div className="py-6 text-center text-[12.5px] text-grey-2">{empty}</div>
      ) : (
        <ol className="space-y-2.5">
          {rows.map((r, i) => (
            <li key={i} className="grid grid-cols-[22px_1fr_auto] items-center gap-x-2.5 gap-y-1">
              <span className="num text-[12px] font-semibold text-grey-2">{i + 1}</span>
              <div className="min-w-0">
                <div className="truncate text-[13px] font-medium text-ink-2">{r.name}</div>
                {r.hint && <div className="truncate text-[11.5px] text-grey-1">{r.hint}</div>}
              </div>
              <strong className="num text-[13px] text-ink">{fmtInt(r.pcs)} pcs</strong>
              <span />
              <div className="col-span-2">
                <Bar pct={max ? (r.pcs / max) * 100 : 0} />
              </div>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

export function OutRecapView({ data }: { data: OutRecapData }) {
  const router = useRouter();
  const pathname = usePathname();
  const { warehouses } = useAppData();
  const multiWarehouse = warehouses.length > 1;
  const [isPending, startTransition] = useTransition();

  const [from, setFrom] = useState(data.from);
  const [to, setTo] = useState(data.to);
  const [filter, setFilter] = useState<RecapFilter>({ type: "all", channel: "all", warehouse: "all" });
  const [view, setView] = useState<"product" | "sku">("product");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [docPage, setDocPage] = useState(0);
  const [docPageSize, setDocPageSize] = useState(25);
  const [detail, setDetail] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const preset = detectPreset(data.from, data.to, data.today);
  const recap = useMemo(() => buildOutRecap({ from: data.from, to: data.to, lines: data.lines, prev: data.prev }, filter), [data, filter]);

  // Hitungan chip tipe / channel (tanpa filter tipe/channel itu sendiri)
  const typeCounts = useMemo(() => {
    const base = buildOutRecap({ from: data.from, to: data.to, lines: data.lines }, { ...filter, type: "all", channel: "all" });
    const m = new Map<string, number>();
    for (const g of base.groups) {
      const t = g.key.startsWith("ch:") ? "sales" : g.key.slice(5);
      m.set(t, (m.get(t) ?? 0) + g.pcs);
      if (g.key.startsWith("ch:")) m.set(g.key, g.pcs);
    }
    return { m, total: base.pcs };
  }, [data, filter]);

  const warehouseName = warehouses.find((w) => w.id === filter.warehouse)?.name ?? null;
  const fLabel = filterLabel(filter, warehouseName);
  const fileName = outRecapName({ from: data.from, to: data.to, filter_label: fLabel });
  const periodText = data.from === data.to ? fmtDateLong(data.from) : `${fmtDate(data.from)} – ${fmtDate(data.to)}`;
  const groups = recap.groups;

  function applyRange(nextFrom: string, nextTo: string) {
    setFrom(nextFrom);
    setTo(nextTo);
    if (!nextFrom || !nextTo) return;
    setPage(0);
    setDocPage(0);
    const params = new URLSearchParams({ from: nextFrom, to: nextTo });
    startTransition(() => router.replace(`${pathname}?${params.toString()}`, { scroll: false }));
  }

  function setType(type: MovementType | "all") {
    setFilter((f) => ({ ...f, type, channel: type === "sales" ? f.channel : "all" }));
    setPage(0);
    setDocPage(0);
  }

  function setChannel(channel: SalesChannel | "all") {
    setFilter((f) => ({ ...f, channel, type: channel === "all" ? f.type : "sales" }));
    setPage(0);
    setDocPage(0);
  }

  // ── Rincian produk / SKU ──
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const detailRows = useMemo(() => {
    if (view === "product") {
      return recap.productRows
        .filter((p) => words.every((w) => p.name.toLowerCase().includes(w)))
        .map((p) => ({ key: p.name, name: p.name, code: null as string | null, variant: `${fmtInt(p.skus)} SKU`, pcs: p.pcs, byGroup: p.byGroup }));
    }
    return recap.skuRows
      .filter((s) => {
        const hay = `${s.code} ${s.product_name} ${s.color} ${s.size}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      })
      .map((s) => ({ key: s.sku_id, name: s.product_name, code: s.code, variant: `${s.color} · ${s.size}`, pcs: s.pcs, byGroup: s.byGroup }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recap, view, search]);
  const pageCount = Math.max(1, Math.ceil(detailRows.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = detailRows.slice(safePage * pageSize, (safePage + 1) * pageSize);

  const docPageCount = Math.max(1, Math.ceil(recap.documents.length / docPageSize));
  const safeDocPage = Math.min(docPage, docPageCount - 1);
  const docRows = recap.documents.slice(safeDocPage * docPageSize, (safeDocPage + 1) * docPageSize);

  const dailyMax = Math.max(0, ...recap.daily.map((d) => d.pcs));
  const showDaily = recap.days > 1;

  async function exportExcel() {
    setExporting(true);
    try {
      const gCols = (get: (r: { byGroup: Record<string, number> }) => Record<string, number>) =>
        groups.map((g) => ({ header: g.label, width: 14, numFmt: "#,##0", value: (r: { byGroup: Record<string, number> }) => get(r)[g.key] ?? 0 }));
      const sheets: SheetSpec<never>[] = [
        {
          name: "Ringkasan",
          columns: [
            { header: "Channel / Tipe", width: 22, value: (r: RecapGroup) => r.label },
            { header: "Catatan", numFmt: "#,##0", value: (r: RecapGroup) => r.docs },
            { header: "Produk", numFmt: "#,##0", value: (r: RecapGroup) => r.products },
            { header: "SKU", numFmt: "#,##0", value: (r: RecapGroup) => r.skus },
            { header: "Qty (pcs)", numFmt: "#,##0", value: (r: RecapGroup) => r.pcs },
            { header: "% dari total", numFmt: "0.0", value: (r: RecapGroup) => Math.round(r.pct * 10) / 10 },
          ],
          rows: [
            ...groups,
            { key: "total", label: "TOTAL", docs: recap.docs, products: recap.products, skus: recap.skus, pcs: recap.pcs, pct: 100 },
          ],
        },
        {
          name: "Harian",
          columns: [
            { header: "Tanggal", width: 14, value: (r: (typeof recap.daily)[number]) => r.date },
            { header: "Catatan", numFmt: "#,##0", value: (r: (typeof recap.daily)[number]) => r.docs },
            ...gCols((r) => r.byGroup),
            { header: "Total (pcs)", numFmt: "#,##0", value: (r: (typeof recap.daily)[number]) => r.pcs },
          ],
          rows: recap.daily,
        },
        {
          name: "Per Produk",
          columns: [
            { header: "Produk", width: 32, value: (r: (typeof recap.productRows)[number]) => r.name },
            { header: "Jumlah SKU", numFmt: "#,##0", value: (r: (typeof recap.productRows)[number]) => r.skus },
            ...gCols((r) => r.byGroup),
            { header: "Total (pcs)", numFmt: "#,##0", value: (r: (typeof recap.productRows)[number]) => r.pcs },
          ],
          rows: recap.productRows,
        },
        {
          name: "Per SKU",
          columns: [
            { header: "Kode SKU", width: 18, value: (r: (typeof recap.skuRows)[number]) => r.code },
            { header: "Produk", width: 30, value: (r: (typeof recap.skuRows)[number]) => r.product_name },
            { header: "Warna", width: 16, value: (r: (typeof recap.skuRows)[number]) => r.color },
            { header: "Size", width: 8, value: (r: (typeof recap.skuRows)[number]) => r.size },
            ...gCols((r) => r.byGroup),
            { header: "Total (pcs)", numFmt: "#,##0", value: (r: (typeof recap.skuRows)[number]) => r.pcs },
          ],
          rows: recap.skuRows,
        },
        {
          name: "Warna & Size",
          columns: [
            { header: "Jenis", width: 10, value: (r: { kind: string }) => r.kind },
            { header: "Nama", width: 20, value: (r: { name: string }) => r.name },
            { header: "Qty (pcs)", numFmt: "#,##0", value: (r: { pcs: number }) => r.pcs },
            { header: "% dari total", numFmt: "0.0", value: (r: { pct: number }) => Math.round(r.pct * 10) / 10 },
          ],
          rows: [...recap.colors.map((c) => ({ ...c, kind: "Warna" })), ...recap.sizes.map((s) => ({ ...s, kind: "Size" }))],
        },
        {
          name: "Daftar Catatan",
          columns: [
            { header: "No Catatan", width: 20, value: (r: (typeof recap.documents)[number]) => r.doc_no },
            { header: "Tanggal", width: 12, value: (r: (typeof recap.documents)[number]) => r.doc_date },
            { header: "Jam", width: 8, value: (r: (typeof recap.documents)[number]) => fmtTime(r.created_at) },
            { header: "Tipe", width: 14, value: (r: (typeof recap.documents)[number]) => TYPE_LABEL[r.type] },
            { header: "Channel", width: 14, value: (r: (typeof recap.documents)[number]) => (r.channel ? CHANNEL_LABEL[r.channel] : "") },
            { header: "Gudang", width: 16, value: (r: (typeof recap.documents)[number]) => r.warehouse_name },
            { header: "Jumlah SKU", numFmt: "#,##0", value: (r: (typeof recap.documents)[number]) => r.skus },
            { header: "Qty (pcs)", numFmt: "#,##0", value: (r: (typeof recap.documents)[number]) => r.pcs },
            { header: "Admin", width: 16, value: (r: (typeof recap.documents)[number]) => r.created_by_name },
            { header: "Catatan", width: 30, value: (r: (typeof recap.documents)[number]) => r.note },
          ],
          rows: recap.documents,
        },
        {
          name: "Detail Baris",
          columns: [
            { header: "Tanggal", width: 12, value: (r: (typeof data.lines)[number]) => r.doc_date },
            { header: "No Catatan", width: 20, value: (r: (typeof data.lines)[number]) => r.doc_no },
            { header: "Tipe", width: 14, value: (r: (typeof data.lines)[number]) => TYPE_LABEL[r.type] },
            { header: "Channel", width: 14, value: (r: (typeof data.lines)[number]) => (r.channel ? CHANNEL_LABEL[r.channel] : "") },
            { header: "Gudang", width: 16, value: (r: (typeof data.lines)[number]) => r.warehouse_name },
            { header: "Kode SKU", width: 18, value: (r: (typeof data.lines)[number]) => r.code },
            { header: "Produk", width: 30, value: (r: (typeof data.lines)[number]) => r.product_name },
            { header: "Warna", width: 16, value: (r: (typeof data.lines)[number]) => r.color },
            { header: "Size", width: 8, value: (r: (typeof data.lines)[number]) => r.size },
            { header: "Qty (pcs)", numFmt: "#,##0", value: (r: (typeof data.lines)[number]) => r.qty },
          ],
          rows: buildDetailLines(),
        },
      ] as unknown as SheetSpec<never>[];
      const wb = await buildWorkbook(sheets);
      await downloadWorkbook(wb, `${fileName}.xlsx`);
      toast.success(`${fileName}.xlsx diunduh`);
    } catch (e) {
      toast.error(`Gagal export: ${(e as Error).message}`);
    } finally {
      setExporting(false);
    }
  }

  /** Baris detail yang lolos filter (sama dengan perhitungan rekap). */
  function buildDetailLines() {
    const ids = new Set(recap.documents.map((d) => d.id));
    return data.lines
      .filter((l) => ids.has(l.doc_id))
      .sort((a, b) => b.doc_date.localeCompare(a.doc_date) || a.doc_no.localeCompare(b.doc_no) || a.code.localeCompare(b.code));
  }

  const printUrl = `/cetak/rekap-keluar?${recapQuery(data.from, data.to, filter)}`;
  const top10Products = recap.productRows.slice(0, 10);
  const top10Skus = recap.skuRows.slice(0, 10);
  const salesGroups = groups.filter((g) => g.key.startsWith("ch:"));
  const salesPcs = salesGroups.reduce((s, g) => s + g.pcs, 0);
  const topChannel = [...salesGroups].sort((a, b) => b.pcs - a.pcs)[0];
  const damagePcs = groups.find((g) => g.key === "type:damage")?.pcs ?? 0;

  return (
    <>
      <PageHeader title="Rekap Barang Keluar" sub="Ringkasan & rincian semua barang keluar per periode — per channel, produk, SKU, warna, size dan catatan" />

      {data.error && (
        <InfoBanner variant="warn" head="Data gagal dimuat">
          {data.error}
        </InfoBanner>
      )}

      {/* Periode & filter */}
      <Panel
        title={
          <span className="inline-flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-primary-2" /> {periodText}
          </span>
        }
        sub={
          <>
            {recap.days} hari{fLabel ? ` · ${fLabel}` : ""} · catatan yang dibatalkan & transfer antar gudang tidak dihitung
          </>
        }
        actions={
          <>
            <Button onClick={exportExcel} loading={exporting} disabled={recap.docs === 0}>
              {!exporting && <FileSpreadsheet className="h-3.5 w-3.5" />} Export Excel
            </Button>
            <DocumentButton
              url={printUrl}
              fileName={fileName}
              title="Rekap Barang Keluar"
              label="Dokumen Rekap"
              orientation="landscape"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-[10px] border border-primary bg-primary px-4 py-[9px] text-[13px] font-semibold text-white hover:bg-primary-hover"
            />
          </>
        }
      >
        <Toolbar>
          {PRESETS.map((p) => (
            <FilterChip key={p} active={preset === p} onClick={() => { const r = presetRange(p, data.today); applyRange(r.from, r.to); }}>
              {PRESET_LABEL[p]}
            </FilterChip>
          ))}
          <FilterChip active={preset === "custom"}>Pilih Tanggal</FilterChip>
          <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto sm:flex-nowrap">
            <input
              type="date"
              className="date-input min-w-0 flex-1 sm:flex-none"
              value={from}
              max={to || data.today}
              onChange={(e) => applyRange(e.target.value, to)}
              aria-label="Dari tanggal"
            />
            <span className="text-[12px] text-grey-2">s/d</span>
            <input
              type="date"
              className="date-input min-w-0 flex-1 sm:flex-none"
              value={to}
              min={from || undefined}
              onChange={(e) => applyRange(from, e.target.value)}
              aria-label="Sampai tanggal"
            />
            {isPending && <Loader2 className="h-4 w-4 animate-spin text-grey-1" />}
          </div>
        </Toolbar>
        <div className="flex flex-wrap items-center gap-2.5 border-t border-line-2 pt-4">
          <span className="text-[11px] font-bold tracking-[0.08em] text-grey-1 uppercase">Tipe</span>
          <FilterChip active={filter.type === "all"} count={typeCounts.total} onClick={() => setType("all")}>
            Semua
          </FilterChip>
          {OUT_TYPES.map((t) => (
            <FilterChip key={t} active={filter.type === t} count={typeCounts.m.get(t) ?? 0} onClick={() => setType(t)}>
              {TYPE_LABEL[t]}
            </FilterChip>
          ))}
          <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
            <select
              className="select-input"
              value={filter.channel}
              onChange={(e) => setChannel(e.target.value as SalesChannel | "all")}
              aria-label="Channel"
            >
              <option value="all">Semua channel</option>
              {CHANNELS.map((c) => (
                <option key={c} value={c}>
                  {CHANNEL_LABEL[c]} ({fmtInt(typeCounts.m.get(`ch:${c}`) ?? 0)} pcs)
                </option>
              ))}
            </select>
            {multiWarehouse && (
              <select
                className="select-input"
                value={filter.warehouse}
                onChange={(e) => {
                  setFilter((f) => ({ ...f, warehouse: e.target.value }));
                  setPage(0);
                  setDocPage(0);
                }}
                aria-label="Gudang"
              >
                <option value="all">Semua gudang</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
      </Panel>

      <div className={cn("transition-opacity", isPending && "pointer-events-none opacity-50")}>
        <StatGrid cols={4}>
          <StatCard
            label="Total Barang Keluar"
            tone="neg"
            valueTone={recap.pcs ? "neg" : undefined}
            value={fmtInt(recap.pcs)}
            unit="pcs"
            sub={<ChangeText pct={changePct(recap.pcs, recap.prevPcs)} />}
          />
          <StatCard
            label="Catatan"
            tone="primary"
            value={fmtInt(recap.docs)}
            unit="catatan"
            sub={`${fmtInt(recap.activeDays)} dari ${fmtInt(recap.days)} hari ada barang keluar`}
          />
          <StatCard
            label="Produk & SKU"
            tone="purple"
            value={fmtInt(recap.products)}
            unit="produk"
            sub={`${fmtInt(recap.skus)} SKU (warna & size) berbeda`}
          />
          <StatCard
            label={showDaily ? "Rata-rata / Hari" : "Channel Teratas"}
            tone="warn"
            value={showDaily ? fmtDec(recap.avgPerDay) : topChannel ? topChannel.label : "—"}
            unit={showDaily ? "pcs" : undefined}
            sub={
              showDaily
                ? recap.busiestDay
                  ? `Tersibuk: ${fmtDate(recap.busiestDay.date)} (${fmtInt(recap.busiestDay.pcs)} pcs)`
                  : "Belum ada barang keluar"
                : topChannel
                  ? `${fmtInt(topChannel.pcs)} pcs · ${fmtDec(salesPcs ? (topChannel.pcs / salesPcs) * 100 : 0)}% dari sales`
                  : "Belum ada sales"
            }
          />
        </StatGrid>

        {/* Per channel & tipe */}
        <Panel
          title="Rekap per Channel & Tipe"
          sub={`Sales ${fmtInt(salesPcs)} pcs · Damage ${fmtInt(damagePcs)} pcs${salesPcs ? ` (${fmtDec((damagePcs / salesPcs) * 100)}% dari sales)` : ""}`}
        >
          {groups.length > 0 && (
            <div className="mb-4 flex h-3 w-full overflow-hidden rounded-full bg-line-2">
              {groups.map((g) => (
                <div key={g.key} title={`${g.label}: ${fmtInt(g.pcs)} pcs`} style={{ width: `${g.pct}%`, background: groupColor(g.key) }} />
              ))}
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Channel / Tipe</th>
                  <th className="num">Catatan</th>
                  <th className="num">Produk</th>
                  <th className="num">SKU</th>
                  <th className="num">Qty</th>
                  <th className="w-[30%]">Porsi</th>
                </tr>
              </thead>
              <tbody>
                {groups.length === 0 ? (
                  <EmptyRow colSpan={6}>Tidak ada barang keluar di periode & filter ini.</EmptyRow>
                ) : (
                  groups.map((g) => (
                    <tr key={g.key}>
                      <td>
                        <span className="inline-flex items-center gap-2 font-semibold text-ink-2">
                          <GroupDot k={g.key} /> {g.label}
                        </span>
                      </td>
                      <td className="num">{fmtInt(g.docs)}</td>
                      <td className="num">{fmtInt(g.products)}</td>
                      <td className="num">{fmtInt(g.skus)}</td>
                      <td className="num">
                        <strong className="text-ink">{fmtInt(g.pcs)}</strong> <span className="text-grey-2">pcs</span>
                      </td>
                      <td>
                        <div className="flex items-center gap-2.5">
                          <Bar pct={g.pct} color={groupColor(g.key)} />
                          <span className="num w-12 shrink-0 text-right text-[12px] text-grey-1">{fmtDec(g.pct)}%</span>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {groups.length > 1 && (
                <tfoot>
                  <tr className="font-bold">
                    <td>Total</td>
                    <td className="num">{fmtInt(recap.docs)}</td>
                    <td className="num">{fmtInt(recap.products)}</td>
                    <td className="num">{fmtInt(recap.skus)}</td>
                    <td className="num">{fmtInt(recap.pcs)} pcs</td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </Panel>

        {/* Tren harian */}
        {showDaily && (
          <Panel title="Tren Harian" sub="Barang keluar per hari, dipecah per channel / tipe">
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Tanggal</th>
                    <th className="w-[28%]">Grafik</th>
                    {groups.map((g) => (
                      <th key={g.key} className="num whitespace-nowrap">
                        {g.label}
                      </th>
                    ))}
                    <th className="num">Catatan</th>
                    <th className="num">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {[...recap.daily].reverse().map((d) => (
                    <tr key={d.date} className={cn(d.pcs === 0 && "text-grey-2")}>
                      <td className="whitespace-nowrap">{fmtDate(d.date)}</td>
                      <td>
                        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-line-2">
                          {groups.map((g) =>
                            d.byGroup[g.key] ? (
                              <div
                                key={g.key}
                                style={{ width: `${(d.byGroup[g.key] / (dailyMax || 1)) * 100}%`, background: groupColor(g.key) }}
                              />
                            ) : null,
                          )}
                        </div>
                      </td>
                      {groups.map((g) => (
                        <td key={g.key} className="num">
                          {d.byGroup[g.key] ? fmtInt(d.byGroup[g.key]) : <span className="text-grey-3">–</span>}
                        </td>
                      ))}
                      <td className="num">{d.docs ? fmtInt(d.docs) : <span className="text-grey-3">–</span>}</td>
                      <td className="num">
                        <strong className={d.pcs ? "text-ink" : "text-grey-2"}>{fmtInt(d.pcs)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        )}

        {/* Top produk & SKU */}
        <div className="mb-4 grid gap-4 lg:grid-cols-2">
          <RankList
            title="Top 10 Produk"
            sub="Produk dengan qty keluar terbanyak"
            empty="Belum ada data"
            rows={top10Products.map((p) => ({
              name: p.name,
              hint: groups
                .filter((g) => p.byGroup[g.key])
                .map((g) => `${g.label} ${fmtInt(p.byGroup[g.key])}`)
                .join(" · "),
              pcs: p.pcs,
            }))}
          />
          <RankList
            title="Top 10 SKU"
            sub="Kombinasi produk + warna + size terbanyak"
            empty="Belum ada data"
            rows={top10Skus.map((s) => ({ name: `${s.product_name} · ${s.color} · ${s.size}`, hint: s.code, pcs: s.pcs }))}
          />
          <RankList
            title="Warna Terbanyak"
            empty="Belum ada data"
            rows={recap.colors.slice(0, 10).map((c) => ({ name: c.name, hint: `${fmtDec(c.pct)}% dari total`, pcs: c.pcs }))}
          />
          <RankList
            title="Size Terbanyak"
            empty="Belum ada data"
            rows={recap.sizes.slice(0, 10).map((c) => ({ name: c.name, hint: `${fmtDec(c.pct)}% dari total`, pcs: c.pcs }))}
          />
        </div>

        {/* Rincian */}
        <Panel title="Rincian Barang Keluar" sub="Qty per produk / SKU, dipecah per channel & tipe">
          <Toolbar>
            <FilterChip active={view === "product"} count={recap.productRows.length} onClick={() => { setView("product"); setPage(0); }}>
              Per Produk
            </FilterChip>
            <FilterChip active={view === "sku"} count={recap.skuRows.length} onClick={() => { setView("sku"); setPage(0); }}>
              Per SKU
            </FilterChip>
            <div className="w-full sm:ml-auto sm:w-auto">
              <SearchInput
                value={search}
                onChange={(v) => {
                  setSearch(v);
                  setPage(0);
                }}
                placeholder={view === "product" ? "Cari produk..." : "Cari kode, produk, warna, size..."}
              />
            </div>
          </Toolbar>
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="w-10">#</th>
                  <th>{view === "product" ? "Produk" : "SKU"}</th>
                  {groups.map((g) => (
                    <th key={g.key} className="num whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <GroupDot k={g.key} /> {g.label}
                      </span>
                    </th>
                  ))}
                  <th className="num">Total</th>
                  <th className="num">%</th>
                </tr>
              </thead>
              <tbody>
                {isPending ? (
                  <SkeletonRows cols={groups.length + 4} />
                ) : pageRows.length === 0 ? (
                  <EmptyRow colSpan={groups.length + 4}>{search ? "Tidak ada yang cocok dengan pencarian." : "Belum ada data."}</EmptyRow>
                ) : (
                  pageRows.map((r, i) => (
                    <tr key={r.key}>
                      <td className="num text-grey-2">{safePage * pageSize + i + 1}</td>
                      <td>
                        <div className="font-semibold text-ink-2">{r.name}</div>
                        <div className="text-[11.5px] text-grey-1">
                          {r.code && <span className="num mr-1.5">{r.code}</span>}
                          {r.variant}
                        </div>
                      </td>
                      {groups.map((g) => (
                        <td key={g.key} className="num">
                          {r.byGroup[g.key] ? fmtInt(r.byGroup[g.key]) : <span className="text-grey-3">–</span>}
                        </td>
                      ))}
                      <td className="num">
                        <strong className="text-ink">{fmtInt(r.pcs)}</strong>
                      </td>
                      <td className="num text-grey-1">{fmtDec(recap.pcs ? (r.pcs / recap.pcs) * 100 : 0)}%</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {!isPending && detailRows.length > 0 && (
            <Pagination
              page={safePage}
              pageSize={pageSize}
              total={detailRows.length}
              onPage={setPage}
              onPageSize={(s) => {
                setPageSize(s);
                setPage(0);
              }}
            />
          )}
        </Panel>

        {/* Daftar catatan */}
        <Panel title="Daftar Catatan" sub="Semua catatan barang keluar yang masuk ke rekap ini · klik baris untuk lihat detail">
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>No Catatan</th>
                  <th>Tipe</th>
                  <th>Channel</th>
                  {multiWarehouse && <th>Gudang</th>}
                  <th className="num">SKU</th>
                  <th className="num">Qty</th>
                  <th className="hidden xl:table-cell">Catatan</th>
                  <th>Admin</th>
                  <th className="w-10" aria-label="Dokumen" />
                </tr>
              </thead>
              <tbody>
                {isPending ? (
                  <SkeletonRows cols={multiWarehouse ? 9 : 8} />
                ) : docRows.length === 0 ? (
                  <EmptyRow colSpan={multiWarehouse ? 9 : 8}>Tidak ada catatan di periode & filter ini.</EmptyRow>
                ) : (
                  docRows.map((d) => (
                    <tr key={d.id} className="clickable" onClick={() => setDetail(d.id)}>
                      <td className="whitespace-nowrap">
                        <div className="num text-[12.5px] font-semibold text-ink-2">{d.doc_no}</div>
                        <div className="num text-[11.5px] text-grey-1">
                          {fmtDate(d.doc_date)} · {fmtTime(d.created_at)}
                        </div>
                      </td>
                      <td>
                        <Badge tone={TYPE_TONE[d.type]}>{TYPE_LABEL[d.type]}</Badge>
                      </td>
                      <td className="whitespace-nowrap">
                        {d.channel ? (
                          <span className="inline-flex items-center gap-1.5 font-medium text-ink-2">
                            <GroupDot k={d.group} /> {CHANNEL_LABEL[d.channel]}
                          </span>
                        ) : (
                          <span className="text-grey-2">—</span>
                        )}
                      </td>
                      {multiWarehouse && <td className="whitespace-nowrap text-ink-2">{d.warehouse_name ?? "—"}</td>}
                      <td className="num">{fmtInt(d.skus)}</td>
                      <td className="num">
                        <strong className="text-neg">−{fmtInt(d.pcs)}</strong>
                      </td>
                      <td className="hidden max-w-[200px] xl:table-cell">
                        <div className="truncate" title={d.note ?? undefined}>
                          {d.note || <span className="text-grey-2">—</span>}
                        </div>
                      </td>
                      <td className="max-w-[120px] truncate whitespace-nowrap text-ink-2">{d.created_by_name ?? "—"}</td>
                      <td className="text-right" onClick={(e) => e.stopPropagation()}>
                        <DocumentButton
                          iconOnly
                          url={`/cetak/stock/${d.id}`}
                          fileName={stockDocName({
                            direction: "out",
                            type_label: TYPE_OPTION_LABEL[d.type],
                            channel_label: d.channel ? CHANNEL_LABEL[d.channel] : null,
                            doc_date: d.doc_date,
                            doc_no: d.doc_no,
                          })}
                          title="Bukti Barang Keluar"
                        />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {!isPending && recap.documents.length > 0 && (
            <Pagination
              page={safeDocPage}
              pageSize={docPageSize}
              total={recap.documents.length}
              onPage={setDocPage}
              onPageSize={(s) => {
                setDocPageSize(s);
                setDocPage(0);
              }}
            />
          )}
        </Panel>
      </div>

      {detail && (
        <DocumentDetailModal
          key={detail}
          documentId={detail}
          open
          onOpenChange={(o) => {
            if (!o) {
              setDetail(null);
              router.refresh();
            }
          }}
        />
      )}
    </>
  );
}

