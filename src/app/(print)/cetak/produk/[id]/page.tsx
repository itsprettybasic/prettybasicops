/* eslint-disable @next/next/no-img-element */
import { PrintToolbar } from "@/components/print/print-toolbar";
import { DocError, DocHeader, InfoGrid, Paper, PrintedAt } from "@/components/print/doc-parts";
import { createClient } from "@/lib/supabase/server";
import { signMediaUrls } from "@/lib/data/product-media";
import { accessoryQtyText, normalizeProduct, PRODUCT_DETAIL_COLS, productMediaPaths } from "@/lib/product";
import { fabricSummary } from "@/lib/fabric";
import { fmtInt, fmtRupiah } from "@/lib/format";
import { productKnowledgeName } from "@/lib/doc-names";

export const metadata = { title: "Product Knowledge · Pretty Basic" };

interface SkuRow {
  code: string;
  color: string;
  size: string;
  is_active: boolean;
}

const SIZE_ORDER = ["XXS", "XS", "XS-S", "S", "S-M", "M", "M-L", "L", "L-XL", "XL", "XXL", "XXXL", "ALL SIZE", "FREE SIZE"];
function sizeRank(s: string) {
  const i = SIZE_ORDER.indexOf(s.trim().toUpperCase());
  return i === -1 ? 999 : i;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-5 break-inside-avoid">
      <div className="mb-1.5 border-b border-[#e2e8f0] pb-1 text-[10px] font-bold tracking-[0.08em] text-[#64748b] uppercase">{title}</div>
      {children}
    </div>
  );
}

function TextSection({ title, text }: { title: string; text: string | null }) {
  if (!text?.trim()) return null;
  return (
    <Section title={title}>
      <div className="whitespace-pre-wrap text-[#334155]">{text}</div>
    </Section>
  );
}

export default async function ProductKnowledgePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const [{ data, error }, { data: skuData, error: skuErr }] = await Promise.all([
    supabase.from("products").select(PRODUCT_DETAIL_COLS).eq("id", id).maybeSingle(),
    supabase.from("skus").select("code, color, size, is_active").eq("product_id", id),
  ]);
  if (error) return <DocError message={error.message} />;
  if (skuErr) return <DocError message={skuErr.message} />;
  if (!data) return <DocError message="Produk tidak ditemukan (mungkin sudah dihapus)" />;

  const p = normalizeProduct(data as Record<string, unknown>);
  const skus = (skuData ?? []) as SkuRow[];
  const urls = await signMediaUrls(productMediaPaths(p));
  const photos = p.photos.map((path) => urls[path]).filter(Boolean);

  const heads = new Set(skus.map((s) => s.code.split("-")[0]));
  const base = heads.size === 1 ? [...heads][0] : p.name;

  const colors = [...new Set(skus.map((s) => s.color))].sort((a, b) => a.localeCompare(b, "id"));
  const sizes = [...new Set(skus.map((s) => s.size))].sort((a, b) => sizeRank(a) - sizeRank(b) || a.localeCompare(b, "id"));
  const skuAt = new Map(skus.map((s) => [`${s.color}|${s.size}`, s]));

  const margin =
    p.production_cost !== null && p.selling_price !== null && p.selling_price > 0
      ? `${fmtRupiah(p.selling_price - p.production_cost)} (${Math.round(((p.selling_price - p.production_cost) / p.selling_price) * 100)}%)`
      : null;

  const info: [string, React.ReactNode][] = [
    ["Kategori", p.category ?? "—"],
    ["Bahan", p.material ?? "—"],
    ["Jenis Kain", p.fabric_type ?? "—"],
    ["Pemakaian Kain", fabricSummary(p) ?? "—"],
    ["Harga Produksi/pcs", p.production_cost !== null ? fmtRupiah(p.production_cost) : "—"],
    ["Harga Jual", p.selling_price !== null ? fmtRupiah(p.selling_price) : "—"],
    ...(margin ? ([["Margin", margin]] as [string, string][]) : []),
    ["Jumlah SKU", `${fmtInt(skus.length)} SKU · ${fmtInt(colors.length)} warna · ${fmtInt(sizes.length)} size`],
  ];

  return (
    <>
      <PrintToolbar fileName={productKnowledgeName(p)} />
      <Paper>
        <DocHeader title="PRODUCT KNOWLEDGE" number={base} />

        <div className="mb-4">
          <div className="text-[22px] font-extrabold tracking-[0.01em] text-[#0f172a]">{p.name}</div>
          {p.category && <div className="mt-0.5 text-[12px] font-semibold tracking-[0.06em] text-[#7F0010] uppercase">{p.category}</div>}
        </div>

        <div className="grid grid-cols-[1.1fr_1fr] gap-5 break-inside-avoid">
          <div>
            {photos.length === 0 ? (
              <div className="flex aspect-[4/5] items-center justify-center rounded-md border border-dashed border-[#cbd5e1] text-[11px] text-[#94a3b8]">
                Belum ada foto produk
              </div>
            ) : (
              <>
                <img src={photos[0]} alt={p.name} crossOrigin="anonymous" className="aspect-[4/5] w-full rounded-md border border-[#e2e8f0] object-cover" />
                {photos.length > 1 && (
                  <div className="mt-2 grid grid-cols-4 gap-2">
                    {photos.slice(1).map((u, i) => (
                      <img key={i} src={u} alt={`${p.name} ${i + 2}`} crossOrigin="anonymous" className="aspect-square w-full rounded border border-[#e2e8f0] object-cover" />
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
          <div>
            <div className="rounded-md border border-[#e2e8f0] px-3.5 py-3">
              <div className="mb-1 text-[10px] font-bold tracking-[0.08em] text-[#64748b] uppercase">Spesifikasi</div>
              <InfoGrid rows={info} />
            </div>
            {p.description?.trim() && (
              <div className="mt-3 rounded-md border border-[#e2e8f0] px-3.5 py-3">
                <div className="mb-1 text-[10px] font-bold tracking-[0.08em] text-[#64748b] uppercase">Deskripsi Produk</div>
                <div className="whitespace-pre-wrap text-[#334155]">{p.description}</div>
              </div>
            )}
          </div>
        </div>

        <Section title={`Varian (${fmtInt(skus.length)} SKU)`}>
          {skus.length === 0 ? (
            <div className="text-[#94a3b8]">Belum ada SKU.</div>
          ) : (
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className="border border-[#cbd5e1] bg-[#f1f5f9] px-2 py-1.5 text-left text-[10.5px] font-bold tracking-[0.04em] uppercase">Warna</th>
                  {sizes.map((s) => (
                    <th key={s} className="border border-[#cbd5e1] bg-[#f1f5f9] px-2 py-1.5 text-center text-[10.5px] font-bold tracking-[0.04em] uppercase">
                      {s}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {colors.map((c) => (
                  <tr key={c} className="break-inside-avoid">
                    <td className="border border-[#cbd5e1] px-2 py-1.5 font-semibold">{c}</td>
                    {sizes.map((s) => {
                      const sku = skuAt.get(`${c}|${s}`);
                      return (
                        <td key={s} className="border border-[#cbd5e1] px-2 py-1 text-center">
                          {!sku ? (
                            <span className="text-[#cbd5e1]">—</span>
                          ) : (
                            <div>
                              <div className={sku.is_active ? "font-bold text-[#15803d]" : "text-[#94a3b8]"}>{sku.is_active ? "✓" : "nonaktif"}</div>
                              <div className="text-[9px] text-[#94a3b8]">{sku.code}</div>
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>

        <Section title={`Aksesoris (${fmtInt(p.accessories.length)})`}>
          {p.accessories.length === 0 ? (
            <div className="text-[#94a3b8]">Belum ada aksesoris.</div>
          ) : (
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  {["No", "Foto", "Aksesoris", "Kebutuhan / pcs", "Catatan"].map((h, i) => (
                    <th
                      key={h}
                      className={`border border-[#cbd5e1] bg-[#f1f5f9] px-2 py-1.5 text-[10.5px] font-bold tracking-[0.04em] uppercase ${i === 0 || i === 3 ? "text-right" : "text-left"}`}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {p.accessories.map((a, i) => {
                  const thumbs = a.photos.map((path) => urls[path]).filter(Boolean);
                  return (
                    <tr key={a.id} className="break-inside-avoid">
                      <td className="w-[32px] border border-[#cbd5e1] px-2 py-1.5 text-right align-top">{i + 1}</td>
                      <td className="w-[150px] border border-[#cbd5e1] px-2 py-1.5 align-top">
                        {thumbs.length === 0 ? (
                          <span className="text-[#cbd5e1]">—</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {thumbs.map((u, j) => (
                              <img key={j} src={u} alt={a.name} crossOrigin="anonymous" className="h-[64px] w-[64px] rounded border border-[#e2e8f0] object-cover" />
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="border border-[#cbd5e1] px-2 py-1.5 align-top font-semibold">{a.name || "—"}</td>
                      <td className="border border-[#cbd5e1] px-2 py-1.5 text-right align-top tabular-nums">{accessoryQtyText(a) || "—"}</td>
                      <td className="border border-[#cbd5e1] px-2 py-1.5 align-top whitespace-pre-wrap text-[#334155]">{a.note || "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Section>

        {p.size_chart?.trim() && (
          <Section title="Size Chart">
            <div className="rounded-md border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2 font-mono text-[11px] whitespace-pre-wrap text-[#334155]">{p.size_chart}</div>
          </Section>
        )}
        <TextSection title="Catatan Jahit / Produksi" text={p.sewing_notes} />
        <TextSection title="Perawatan" text={p.care_notes} />

        <PrintedAt />
      </Paper>
    </>
  );
}
