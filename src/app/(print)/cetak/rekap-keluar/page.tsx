import { getOutRecapData } from "@/lib/data/out-recap";
import { createClient } from "@/lib/supabase/server";
import { PrintToolbar } from "@/components/print/print-toolbar";
import { DocError, DocHeader, DocTable, InfoGrid, Paper, PrintedAt, Signatures } from "@/components/print/doc-parts";
import { CHANNEL_LABEL, TYPE_LABEL } from "@/lib/constants";
import { fmtDate, fmtDateLong, fmtDec, fmtInt, fmtTime, todayJakarta } from "@/lib/format";
import { outRecapName } from "@/lib/doc-names";
import { buildOutRecap, changePct, filterLabel, parseRecapFilter } from "@/lib/stock/out-recap";
import { groupColor } from "@/lib/stock/recap-colors";

export const metadata = { title: "Rekap Barang Keluar · Pretty Basic" };

function Stat({ label, value, sub, strong }: { label: string; value: string; sub?: string; strong?: boolean }) {
  return (
    <div className={`rounded-md border px-3 py-2 ${strong ? "border-[#7F0010] bg-[#fdf2f3]" : "border-[#e2e8f0]"}`}>
      <div className="text-[9.5px] font-bold tracking-[0.08em] text-[#64748b] uppercase">{label}</div>
      <div className="mt-0.5 truncate text-[15px] font-extrabold">{value}</div>
      {sub && <div className="text-[10px] text-[#64748b]">{sub}</div>}
    </div>
  );
}

function Section({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="mt-6">
      <div className="text-[11px] font-bold tracking-[0.08em] text-[#7F0010] uppercase">{title}</div>
      {sub && <div className="text-[10.5px] text-[#64748b]">{sub}</div>}
      <div className="-mt-3">{children}</div>
    </div>
  );
}

function MiniRank({ title, rows }: { title: string; rows: { name: string; pcs: number }[] }) {
  return (
    <div>
      <div className="mb-1 text-[10.5px] font-semibold text-[#334155]">{title}</div>
      <table className="w-full">
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td className="py-[3px] text-[#94a3b8]">—</td>
            </tr>
          ) : (
            rows.map((r, i) => (
              <tr key={r.name} className="border-b border-[#f1f5f9]">
                <td className="w-5 py-[3px] align-top text-[#94a3b8]">{i + 1}</td>
                <td className="py-[3px] pr-1">{r.name}</td>
                <td className="py-[3px] text-right font-semibold whitespace-nowrap">{fmtInt(r.pcs)}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export default async function PrintOutRecapPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; type?: string; channel?: string; wh?: string }>;
}) {
  const sp = await searchParams;
  const data = await getOutRecapData({ from: sp.from, to: sp.to });
  if (data.error) return <DocError message={data.error} />;
  const filter = parseRecapFilter(sp);

  let warehouseName: string | null = null;
  if (filter.warehouse !== "all") {
    const supabase = await createClient();
    const { data: wh } = await supabase.from("warehouses").select("name").eq("id", filter.warehouse).maybeSingle();
    warehouseName = (wh?.name as string | undefined) ?? null;
  }

  const r = buildOutRecap({ from: data.from, to: data.to, lines: data.lines, prev: data.prev }, filter);
  const fLabel = filterLabel(filter, warehouseName);
  const fileName = outRecapName({ from: data.from, to: data.to, filter_label: fLabel });
  const period = data.from === data.to ? fmtDateLong(data.from) : `${fmtDate(data.from)} – ${fmtDate(data.to)}`;
  const groups = r.groups;
  const sales = groups.filter((g) => g.key.startsWith("ch:"));
  const salesPcs = sales.reduce((s, g) => s + g.pcs, 0);
  const topChannel = [...sales].sort((a, b) => b.pcs - a.pcs)[0];
  const damagePcs = groups.find((g) => g.key === "type:damage")?.pcs ?? 0;
  const change = changePct(r.pcs, r.prevPcs);
  const gHead = groups.map((g) => g.label);
  const gAlign = groups.map(() => "r" as const);
  const gCells = (m: Record<string, number>) => groups.map((g) => (m[g.key] ? fmtInt(m[g.key]) : "–"));
  const gFoot = groups.map((g) => fmtInt(g.pcs));

  return (
    <>
      <PrintToolbar fileName={fileName} />
      <Paper landscape>
        <DocHeader title="REKAP BARANG KELUAR" number={period} status={fLabel || "Semua channel & tipe"} />

        <div className="grid grid-cols-2 gap-8">
          <InfoGrid
            rows={[
              ["Periode", period],
              ["Jumlah hari", `${fmtInt(r.days)} hari (${fmtInt(r.activeDays)} hari ada barang keluar)`],
              ["Tipe", filter.type === "all" ? "Semua (Sales, Damage, Giveaway, Adjustment −)" : TYPE_LABEL[filter.type]],
              ["Channel", filter.channel === "all" ? "Semua channel" : CHANNEL_LABEL[filter.channel]],
              ["Gudang", warehouseName ?? "Semua gudang"],
            ]}
          />
          <InfoGrid
            rows={[
              ["Total keluar", `${fmtInt(r.pcs)} pcs`],
              ["Jumlah catatan", `${fmtInt(r.docs)} catatan`],
              ["Produk / SKU", `${fmtInt(r.products)} produk · ${fmtInt(r.skus)} SKU`],
              [
                "Vs periode sebelumnya",
                r.prevPcs === null
                  ? "—"
                  : `${fmtInt(r.prevPcs)} pcs${change === null ? "" : ` (${change > 0 ? "+" : change < 0 ? "−" : ""}${fmtDec(Math.abs(change))}%)`}`,
              ],
              ["Dicetak", `${fmtDate(todayJakarta())}`],
            ]}
          />
        </div>

        {/* Highlight */}
        <div className="mt-5 break-inside-avoid">
          <div className="mb-2 text-[11px] font-bold tracking-[0.08em] text-[#7F0010] uppercase">Highlight</div>
          <div className="grid grid-cols-5 gap-2">
            <Stat strong label="Total keluar" value={`${fmtInt(r.pcs)} pcs`} sub={`${fmtInt(r.docs)} catatan`} />
            <Stat label="Sales" value={`${fmtInt(salesPcs)} pcs`} sub={r.pcs ? `${fmtDec((salesPcs / r.pcs) * 100)}% dari total` : undefined} />
            <Stat
              label="Channel teratas"
              value={topChannel?.label ?? "—"}
              sub={topChannel ? `${fmtInt(topChannel.pcs)} pcs · ${fmtDec(salesPcs ? (topChannel.pcs / salesPcs) * 100 : 0)}% sales` : undefined}
            />
            <Stat
              label="Produk terlaris"
              value={r.productRows[0]?.name ?? "—"}
              sub={r.productRows[0] ? `${fmtInt(r.productRows[0].pcs)} pcs` : undefined}
            />
            <Stat
              label={r.days > 1 ? "Rata-rata / hari" : "Damage"}
              value={r.days > 1 ? `${fmtDec(r.avgPerDay)} pcs` : `${fmtInt(damagePcs)} pcs`}
              sub={
                r.days > 1
                  ? r.busiestDay
                    ? `Tersibuk ${fmtDate(r.busiestDay.date)} (${fmtInt(r.busiestDay.pcs)})`
                    : undefined
                  : salesPcs
                    ? `${fmtDec((damagePcs / salesPcs) * 100)}% dari sales`
                    : undefined
              }
            />
          </div>

          {groups.length > 0 && (
            <div className="mt-3 flex h-2.5 w-full overflow-hidden rounded-full bg-[#f1f5f9]">
              {groups.map((g) => (
                <div key={g.key} style={{ width: `${g.pct}%`, background: groupColor(g.key) }} />
              ))}
            </div>
          )}
        </div>

        <Section title="Rekap per Channel & Tipe">
          <DocTable
            head={["Channel / Tipe", "Catatan", "Produk", "SKU", "Qty (pcs)", "% dari total"]}
            align={["l", "r", "r", "r", "r", "r"]}
            rows={groups.map((g) => [
              <span key={g.key} className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 rounded-full" style={{ background: groupColor(g.key) }} />
                {g.label}
              </span>,
              fmtInt(g.docs),
              fmtInt(g.products),
              fmtInt(g.skus),
              fmtInt(g.pcs),
              `${fmtDec(g.pct)}%`,
            ])}
            foot={["Total", fmtInt(r.docs), fmtInt(r.products), fmtInt(r.skus), fmtInt(r.pcs), "100%"]}
          />
        </Section>

        <div className="mt-6 grid break-inside-avoid grid-cols-4 gap-5">
          <MiniRank title="Top 10 produk (pcs)" rows={r.productRows.slice(0, 10).map((p) => ({ name: p.name, pcs: p.pcs }))} />
          <MiniRank
            title="Top 10 SKU (pcs)"
            rows={r.skuRows.slice(0, 10).map((s) => ({ name: `${s.product_name} · ${s.color} · ${s.size}`, pcs: s.pcs }))}
          />
          <MiniRank title="Warna terbanyak (pcs)" rows={r.colors.slice(0, 10)} />
          <MiniRank title="Size terbanyak (pcs)" rows={r.sizes.slice(0, 10)} />
        </div>

        {r.days > 1 && (
          <Section title="Tren Harian" sub="Qty keluar per hari (pcs)">
            <DocTable
              head={["Tanggal", ...gHead, "Catatan", "Total"]}
              align={["l", ...gAlign, "r", "r"]}
              rows={r.daily.map((d) => [fmtDate(d.date), ...gCells(d.byGroup), d.docs ? fmtInt(d.docs) : "–", fmtInt(d.pcs)])}
              foot={["Total", ...gFoot, fmtInt(r.docs), fmtInt(r.pcs)]}
            />
          </Section>
        )}

        <Section title="Rincian per Produk" sub={`${fmtInt(r.productRows.length)} produk · qty (pcs) per channel / tipe`}>
          <DocTable
            head={["No", "Produk", "SKU", ...gHead, "Total", "%"]}
            align={["r", "l", "r", ...gAlign, "r", "r"]}
            rows={r.productRows.map((p, i) => [
              i + 1,
              p.name,
              fmtInt(p.skus),
              ...gCells(p.byGroup),
              <strong key="t">{fmtInt(p.pcs)}</strong>,
              `${fmtDec(r.pcs ? (p.pcs / r.pcs) * 100 : 0)}%`,
            ])}
            foot={["", "Total", fmtInt(r.skus), ...gFoot, fmtInt(r.pcs), "100%"]}
          />
        </Section>

        <Section title="Rincian per SKU" sub={`${fmtInt(r.skuRows.length)} SKU · qty (pcs) per channel / tipe`}>
          <DocTable
            head={["No", "Kode SKU", "Produk", "Warna", "Size", ...gHead, "Total"]}
            align={["r", "l", "l", "l", "l", ...gAlign, "r"]}
            rows={r.skuRows.map((s, i) => [
              i + 1,
              s.code,
              s.product_name,
              s.color,
              s.size,
              ...gCells(s.byGroup),
              <strong key="t">{fmtInt(s.pcs)}</strong>,
            ])}
            foot={["", "", "", "", "Total", ...gFoot, fmtInt(r.pcs)]}
          />
        </Section>

        <Section title="Daftar Catatan" sub={`${fmtInt(r.documents.length)} catatan barang keluar`}>
          <DocTable
            head={["No", "No Catatan", "Tanggal", "Tipe", "Channel", "Gudang", "SKU", "Qty", "Admin", "Catatan"]}
            align={["r", "l", "l", "l", "l", "l", "r", "r", "l", "l"]}
            rows={r.documents.map((d, i) => [
              i + 1,
              d.doc_no,
              `${fmtDate(d.doc_date)} ${fmtTime(d.created_at)}`,
              TYPE_LABEL[d.type],
              d.channel ? CHANNEL_LABEL[d.channel] : "—",
              d.warehouse_name ?? "—",
              fmtInt(d.skus),
              fmtInt(d.pcs),
              d.created_by_name ?? "—",
              d.note ?? "",
            ])}
            foot={["", "", "", "", "", "Total", "", fmtInt(r.pcs), "", ""]}
          />
        </Section>

        <Signatures date={data.to} items={[{ label: "Dibuat oleh," }, { label: "Diperiksa oleh," }, { label: "Disetujui oleh," }]} />
        <PrintedAt by="Catatan yang dibatalkan & transfer antar gudang tidak dihitung" />
      </Paper>
    </>
  );
}
