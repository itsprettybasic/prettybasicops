/* eslint-disable @next/next/no-img-element */
import { getPoDetail, type PoDetail } from "@/app/actions/po";
import { PrintToolbar } from "@/components/print/print-toolbar";
import { DocError, NoteBox, Paper, PrintedAt, Signatures } from "@/components/print/doc-parts";
import { PO_STATUS_LABEL } from "@/lib/constants";
import { fmtDateLong, fmtInt, fmtRupiah } from "@/lib/format";
import { batchLabel, poName } from "@/lib/doc-names";
import { createClient } from "@/lib/supabase/server";
import { signMediaUrls } from "@/lib/data/product-media";
import { fabricSummary } from "@/lib/fabric";
import {
  accessoryQtyText,
  normalizeProduct,
  PRODUCT_DETAIL_COLS,
  productMediaPaths,
  type ProductDetails,
} from "@/lib/product";

export const metadata = { title: "Purchase Order · Pretty Basic" };

type Line = PoDetail["lines"][number];

interface Group {
  key: string;
  name: string;
  product: ProductDetails | null;
  baseCode: string;
  lines: Line[];
  totalQty: number;
  priceText: string;
  priceEstimated: boolean;
  cost: number | null;
}

/** "Kamis, 5 November 2026" → "5 November 2026" */
const dateNoDay = (iso: string) => fmtDateLong(iso).replace(/^[^,]+,\s*/, "");

function baseSku(lines: Line[]): string {
  const heads = new Set(lines.map((l) => l.code.split("-")[0]));
  return heads.size === 1 ? [...heads][0] : lines[0]?.code ?? "";
}

function buildGroups(lines: Line[], productOf: Map<string, string>, products: Map<string, ProductDetails>): Group[] {
  const map = new Map<string, Line[]>();
  for (const l of lines) {
    const key = productOf.get(l.sku_id) ?? `name:${l.product_name}`;
    const list = map.get(key);
    if (list) list.push(l);
    else map.set(key, [l]);
  }
  const groups: Group[] = [];
  for (const [key, ls] of map) {
    const product = products.get(key) ?? null;
    const sorted = [...ls].sort((a, b) => a.color.localeCompare(b.color, "id") || a.size.localeCompare(b.size, "id"));
    const totalQty = sorted.reduce((s, l) => s + l.qty, 0);

    // Harga: dari baris PO; kalau kosong pakai harga produksi di Database Produk (estimasi)
    const fallback = product?.production_cost ?? null;
    let estimated = false;
    let cost: number | null = 0;
    const used: number[] = [];
    for (const l of sorted) {
      const price = l.unit_price ?? fallback;
      if (l.unit_price === null && fallback !== null) estimated = true;
      if (price === null) {
        cost = null;
        continue;
      }
      used.push(price);
      if (cost !== null) cost += price * l.qty;
    }
    if (used.length === 0) cost = null;
    const min = used.length ? Math.min(...used) : null;
    const max = used.length ? Math.max(...used) : null;
    const priceText = min === null ? "—" : min === max ? fmtRupiah(min) : `${fmtRupiah(min)} – ${fmtRupiah(max)}`;

    groups.push({
      key,
      name: product?.name ?? sorted[0].product_name,
      product,
      baseCode: baseSku(sorted),
      lines: sorted,
      totalQty,
      priceText,
      priceEstimated: estimated,
      cost,
    });
  }
  return groups.sort((a, b) => a.name.localeCompare(b.name, "id"));
}

const TH = "border border-[#1f3864] bg-[#1f3864] px-1.5 py-2 text-center text-[10px] font-bold leading-tight text-white";
const TD = "border border-[#94a3b8] px-1.5 py-1.5 align-middle";

export default async function PrintPoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const res = await getPoDetail(id);
  if (!res.ok) return <DocError message={res.error} />;
  const po = res.data;

  // Detail produk (foto, bahan, aksesoris, catatan) untuk tiap SKU di PO
  const supabase = await createClient();
  const skuIds = [...new Set(po.lines.map((l) => l.sku_id))];
  const productOf = new Map<string, string>();
  const products = new Map<string, ProductDetails>();
  if (skuIds.length > 0) {
    const { data: skuRows } = await supabase.from("skus").select("id, product_id").in("id", skuIds);
    for (const r of skuRows ?? []) productOf.set(r.id as string, r.product_id as string);
    const productIds = [...new Set(productOf.values())];
    if (productIds.length > 0) {
      const { data: prodRows } = await supabase.from("products").select(PRODUCT_DETAIL_COLS).in("id", productIds);
      for (const r of prodRows ?? []) {
        const p = normalizeProduct(r as Record<string, unknown>);
        products.set(p.id, p);
      }
    }
  }
  const urls = await signMediaUrls([...products.values()].flatMap(productMediaPaths));

  const groups = buildGroups(po.lines, productOf, products);
  const totalQty = groups.reduce((s, g) => s + g.totalQty, 0);
  const hasCost = groups.some((g) => g.cost !== null);
  const totalCost = groups.reduce((s, g) => s + (g.cost ?? 0), 0);
  const anyEstimated = groups.some((g) => g.priceEstimated);
  const status = po.status === "draft" ? "Draft" : po.status === "cancelled" ? PO_STATUS_LABEL.cancelled : null;

  const info: [string, React.ReactNode][] = [
    ["No PO", po.po_no],
    ["Batch", batchLabel(po.batch) || "—"],
    ["Deadline", po.expected_date ? dateNoDay(po.expected_date) : "—"],
    [
      "Nama Konveksi",
      <>
        {po.vendor.name}
        {(po.vendor.contact_person || po.vendor.phone) && (
          <span className="ml-1.5 font-normal text-[#475569]">
            ({[po.vendor.contact_person && `Up. ${po.vendor.contact_person}`, po.vendor.phone].filter(Boolean).join(" · ")})
          </span>
        )}
      </>,
    ],
    ["Tanggal PO", fmtDateLong(po.po_date)],
  ];

  return (
    <>
      <PrintToolbar fileName={poName({ vendor_name: po.vendor.name, batch: po.batch, po_date: po.po_date })} />
      <Paper landscape>
        <div className="text-[11px]">
          {/* Kop */}
          <div className="mb-4 flex items-center justify-between gap-6 border-b-2 border-[#7F0010] pb-3">
            <img src="/logo.png" alt="Pretty Basic" className="h-[46px] w-auto" />
            <div className="text-center">
              <div className="text-[20px] font-extrabold tracking-[0.04em] text-[#1f3864]">PURCHASE ORDER PRETTY BASIC</div>
              {status && <div className="mt-0.5 text-[11px] font-bold tracking-[0.08em] text-[#7F0010] uppercase">{status}</div>}
            </div>
            <div className="text-right">
              <div className="text-[10px] tracking-[0.06em] text-[#64748b] uppercase">No PO</div>
              <div className="text-[13px] font-bold">{po.po_no}</div>
            </div>
          </div>

          {/* Info */}
          <div className="flex items-stretch gap-4">
            <table className="w-[62%] bg-[#dce3f2]">
              <tbody>
                {info.map(([k, v]) => (
                  <tr key={k}>
                    <td className="w-[30%] py-[3px] pr-3 pl-4 text-center font-bold text-[#1f3864]">{k}</td>
                    <td className="py-[3px] pr-4">{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex flex-1 flex-col justify-center rounded-sm border border-[#cbd5e1] px-4 py-2">
              <div className="flex justify-between py-[2px]">
                <span className="text-[#64748b]">Jumlah produk</span>
                <span className="font-bold">{fmtInt(groups.length)} produk</span>
              </div>
              <div className="flex justify-between py-[2px]">
                <span className="text-[#64748b]">Jumlah SKU</span>
                <span className="font-bold">{fmtInt(po.lines.length)} SKU</span>
              </div>
              <div className="flex justify-between py-[2px]">
                <span className="text-[#64748b]">Total qty</span>
                <span className="font-bold">{fmtInt(totalQty)} pcs</span>
              </div>
              {hasCost && (
                <div className="flex justify-between py-[2px]">
                  <span className="text-[#64748b]">Estimasi biaya</span>
                  <span className="font-bold">{fmtRupiah(totalCost)}</span>
                </div>
              )}
            </div>
          </div>

          {/* Tabel per produk */}
          <table className="mt-4 w-full table-fixed border-collapse">
            <colgroup>
              <col className="w-[3%]" />
              <col className="w-[15%]" />
              <col className="w-[11%]" />
              <col className="w-[9%]" />
              <col className="w-[15%]" />
              <col className="w-[6%]" />
              <col className="w-[15%]" />
              <col className="w-[8%]" />
              <col className="w-[8%]" />
              <col className="w-[10%]" />
            </colgroup>
            <thead>
              <tr>
                <th className={TH}>No</th>
                <th className={TH}>Gambar</th>
                <th className={TH}>Nama Produk</th>
                <th className={TH}>Bahan</th>
                <th className={TH}>Warna · Size · Qty</th>
                <th className={TH}>Total Qty Produk</th>
                <th className={TH}>Aksesoris</th>
                <th className={TH}>Harga Produksi/pcs</th>
                <th className={TH}>Estimasi Biaya (Rp)</th>
                <th className={TH}>Catatan / Keterangan</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g, i) => {
                const p = g.product;
                const photos = (p?.photos ?? []).map((ph) => urls[ph]).filter(Boolean).slice(0, 2);
                const fabric = p ? fabricSummary(p) : null;
                return (
                  <tr key={g.key} className="break-inside-avoid">
                    <td className={`${TD} text-center`}>{i + 1}</td>
                    <td className={`${TD} text-center`}>
                      {photos.length > 0 ? (
                        <div className="flex justify-center gap-1">
                          {photos.map((u) => (
                            <img
                              key={u}
                              src={u}
                              alt=""
                              crossOrigin="anonymous"
                              className="h-[38mm] min-w-0 flex-1 rounded-[2px] object-cover"
                              style={{ maxWidth: photos.length === 1 ? "30mm" : "50%" }}
                            />
                          ))}
                        </div>
                      ) : (
                        <span className="text-[#94a3b8]">—</span>
                      )}
                    </td>
                    <td className={`${TD} text-center`}>
                      <div className="font-bold uppercase">{g.name}</div>
                      {g.baseCode && <div className="mt-0.5 text-[9.5px] text-[#64748b]">{g.baseCode}</div>}
                    </td>
                    <td className={`${TD} text-center`}>
                      <div className="font-semibold">{p?.material || p?.fabric_type || "—"}</div>
                      {fabric && <div className="mt-0.5 text-[9px] leading-tight text-[#64748b]">{fabric}</div>}
                    </td>
                    <td className="border border-[#94a3b8] p-0 align-middle">
                      <table className="w-full border-collapse">
                        <tbody>
                          {g.lines.map((l, li) => (
                            <tr key={l.sku_id} className={li > 0 ? "border-t border-[#cbd5e1]" : undefined}>
                              <td className="w-[44%] px-1.5 py-[3px] text-center">{l.color}</td>
                              <td className="w-[30%] border-x border-[#cbd5e1] px-1 py-[3px] text-center">{l.size}</td>
                              <td className="px-1.5 py-[3px] text-center font-semibold tabular-nums">{fmtInt(l.qty)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </td>
                    <td className={`${TD} text-center text-[13px] font-bold tabular-nums`}>{fmtInt(g.totalQty)}</td>
                    <td className={TD}>
                      {p && p.accessories.length > 0 ? (
                        <div className="space-y-1.5">
                          {p.accessories.map((a) => {
                            const aPhotos = a.photos.map((ph) => urls[ph]).filter(Boolean).slice(0, 2);
                            const per = accessoryQtyText(a);
                            const total = accessoryQtyText(a, g.totalQty);
                            return (
                              <div key={a.id} className="flex items-start gap-1.5">
                                {aPhotos.length > 0 && (
                                  <div className="flex shrink-0 gap-0.5">
                                    {aPhotos.map((u) => (
                                      <img key={u} src={u} alt="" crossOrigin="anonymous" className="h-[16mm] w-[16mm] rounded-[2px] object-cover" />
                                    ))}
                                  </div>
                                )}
                                <div className="min-w-0 leading-tight">
                                  <div className="font-semibold">{a.name || "Aksesoris"}</div>
                                  {per && (
                                    <div className="text-[9.5px] text-[#475569]">
                                      {per}/pcs · total <span className="font-semibold text-[#0f172a]">{total}</span>
                                    </div>
                                  )}
                                  {a.note && <div className="text-[9px] whitespace-pre-line text-[#64748b]">{a.note}</div>}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="text-center text-[#94a3b8]">—</div>
                      )}
                    </td>
                    <td className={`${TD} text-center tabular-nums`}>
                      {g.priceText}
                      {g.priceEstimated && <div className="text-[9px] text-[#64748b]">(estimasi)</div>}
                    </td>
                    <td className={`${TD} text-center font-semibold tabular-nums`}>{g.cost === null ? "—" : fmtRupiah(g.cost)}</td>
                    <td className={`${TD} text-[10px] leading-snug whitespace-pre-line`}>
                      {p?.sewing_notes || <div className="text-center text-[#94a3b8]">—</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="break-inside-avoid">
                <td colSpan={5} className="border border-[#94a3b8] bg-[#eef2f8] px-2 py-2 text-right font-bold">
                  TOTAL
                </td>
                <td className="border border-[#94a3b8] bg-[#eef2f8] px-1.5 py-2 text-center text-[13px] font-bold tabular-nums">
                  {fmtInt(totalQty)}
                </td>
                <td colSpan={2} className="border border-[#94a3b8] bg-[#eef2f8]" />
                <td className="border border-[#94a3b8] bg-[#eef2f8] px-1.5 py-2 text-center font-bold tabular-nums">
                  {hasCost ? fmtRupiah(totalCost) : "—"}
                </td>
                <td className="border border-[#94a3b8] bg-[#eef2f8]" />
              </tr>
            </tfoot>
          </table>

          <div className="mt-2 text-[10px] text-[#64748b]">
            Semua qty dalam pcs.
            {anyEstimated && " Harga bertanda (estimasi) diambil dari harga produksi di Database Produk."}
          </div>
          <NoteBox label="Catatan" text={po.note} />

          <Signatures
            date={po.po_date}
            items={[
              { label: "Dibuat oleh,", name: po.created_by_name },
              { label: "Disetujui oleh," },
              { label: "Vendor,", name: po.vendor.contact_person ?? po.vendor.name },
            ]}
          />
          <PrintedAt />
        </div>
      </Paper>
    </>
  );
}
