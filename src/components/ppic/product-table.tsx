"use client";

/* eslint-disable @next/next/no-img-element */
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAppData } from "@/components/providers/app-data";
import { Panel, Toolbar } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { SearchInput } from "@/components/ui/search-input";
import { FilterChip } from "@/components/ui/filter-chip";
import { EmptyRow, Pagination } from "@/components/ui/table-parts";
import { discardProductMedia, saveProduct } from "@/app/actions/products";
import { PhotoUploader } from "@/components/ui/photo-uploader";
import { DocumentButton } from "@/components/print/document-viewer";
import { productKnowledgeName } from "@/lib/doc-names";
import { productMediaPaths, type Accessory, type ProductDetails } from "@/lib/product";
import { OptionPicker, uniqueOptions } from "@/components/ui/option-picker";
import { exportXlsx } from "@/lib/excel/download";
import { fmtInt, fmtRupiah } from "@/lib/format";
import type { SkuInfo } from "@/lib/data/ppic";
import { UnitPicker } from "@/components/ui/unit-picker";
import { fabricPerPcs, fabricSummary, type FabricUnit } from "@/lib/fabric";
import { coverDays, PRODUCTION_TIME_LABEL, type ProductionTime } from "@/lib/ppic";
import { ProductionTimeInline, ProductionTimeToggle } from "@/components/ppic/production-time-toggle";

export interface ProductRow extends ProductDetails {
  is_active: boolean;
  created_at: string;
}

function fmtNum(n: number, max = 3) {
  return n.toLocaleString("id-ID", { maximumFractionDigits: max });
}

type FabricFilter = "all" | "filled" | "empty";

const CHIPS: { key: FabricFilter; label: string }[] = [
  { key: "all", label: "Semua" },
  { key: "filled", label: "Kain sudah diisi" },
  { key: "empty", label: "Kain belum diisi" },
];

function sortSkus(list: SkuInfo[]) {
  return [...list].sort(
    (a, b) => a.color.localeCompare(b.color, "id") || a.size.localeCompare(b.size, "id") || a.code.localeCompare(b.code),
  );
}

/** Kode dasar SKU produk, mis. ALBASKIRT dari ALBASKIRT-BLACK-SM. */
function skuBase(list: SkuInfo[]): string | null {
  if (list.length === 0) return null;
  const heads = new Set(list.map((s) => s.code.split("-")[0]));
  return heads.size === 1 ? [...heads][0] : sortSkus(list)[0].code;
}

export function ProductTable({
  products,
  skus,
  mediaUrls,
  loadError,
}: {
  products: ProductRow[];
  skus: SkuInfo[];
  mediaUrls: Record<string, string>;
  loadError: string | null;
}) {
  const { today } = useAppData();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FabricFilter>("all");
  const [category, setCategory] = useState("");
  const [prodTime, setProdTime] = useState<"" | ProductionTime>("");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [editing, setEditing] = useState<ProductRow | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (loadError) toast.error(`Gagal memuat produk: ${loadError}`);
  }, [loadError]);

  const skusByProduct = useMemo(() => {
    const m = new Map<string, SkuInfo[]>();
    for (const s of skus) {
      const list = m.get(s.product_id);
      if (list) list.push(s);
      else m.set(s.product_id, [s]);
    }
    return m;
  }, [skus]);

  const categories = useMemo(
    () => [...new Set(products.map((p) => p.category).filter((c): c is string => !!c))].sort((a, b) => a.localeCompare(b, "id")),
    [products],
  );

  const fabricTypes = useMemo(() => uniqueOptions(products.map((p) => p.fabric_type)), [products]);
  const colors = useMemo(() => uniqueOptions(skus.map((s) => s.color)), [skus]);

  const searched = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => {
      if (category && p.category !== category) return false;
      if (prodTime && p.production_time !== prodTime) return false;
      if (!q) return true;
      if ([p.name, p.category, p.fabric_type, p.material, ...p.accessories.map((a) => a.name)].some((v) => (v ?? "").toLowerCase().includes(q))) return true;
      return (skusByProduct.get(p.id) ?? []).some((s) => s.code.toLowerCase().includes(q));
    });
  }, [products, skusByProduct, query, category, prodTime]);

  const counts = useMemo(() => {
    const c: Record<FabricFilter, number> = { all: searched.length, filled: 0, empty: 0 };
    for (const p of searched) c[fabricPerPcs(p) !== null ? "filled" : "empty"]++;
    return c;
  }, [searched]);

  const visible = useMemo(
    () => (filter === "all" ? searched : searched.filter((p) => (fabricPerPcs(p) !== null) === (filter === "filled"))),
    [searched, filter],
  );
  const pageRows = visible.slice(page * pageSize, (page + 1) * pageSize);
  const resetPage = () => setPage(0);

  function openForm(p: ProductRow | null) {
    setEditing(p);
    setFormKey((k) => k + 1);
    setFormOpen(true);
  }

  async function exportExcel() {
    setExporting(true);
    try {
      await exportXlsx("database-produk", today, {
        name: "Database Produk",
        rows: visible,
        columns: [
          { header: "SKU", width: 18, value: (p) => skuBase(skusByProduct.get(p.id) ?? []) ?? "" },
          { header: "Produk", width: 28, value: (p) => p.name },
          { header: "Kategori", width: 16, value: (p) => p.category ?? "" },
          { header: "Waktu Produksi", width: 14, value: (p) => PRODUCTION_TIME_LABEL[p.production_time] },
          { header: "Jenis Kain", width: 16, value: (p) => p.fabric_type ?? "" },
          { header: "Satuan Kain", value: (p) => p.fabric_unit ?? "" },
          { header: "Kain", numFmt: "#,##0.###", value: (p) => p.fabric_qty },
          { header: "Jadi Pcs", numFmt: "#,##0.##", value: (p) => p.fabric_pcs },
          { header: "Kain per Pcs", width: 14, numFmt: "#,##0.000", value: (p) => fabricPerPcs(p) },
          { header: "Bahan", width: 22, value: (p) => p.material ?? "" },
          { header: "Aksesoris", width: 30, value: (p) => p.accessories.map((a) => `${a.name}${a.qty !== null ? ` ${a.qty} ${a.unit}/pcs` : ""}`).join(", ") },
          { header: "Harga Produksi/pcs", numFmt: "#,##0", value: (p) => p.production_cost },
          { header: "Harga Jual", numFmt: "#,##0", value: (p) => p.selling_price },
          { header: "Jumlah Foto", value: (p) => p.photos.length },
          { header: "Jumlah SKU", value: (p) => (skusByProduct.get(p.id) ?? []).length },
        ],
      });
    } catch (e) {
      toast.error(`Gagal export: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setExporting(false);
    }
  }

  const dash = <span className="text-grey-2">—</span>;

  return (
    <>
      <Panel
        title="Daftar Produk"
        sub={`${fmtInt(products.length)} produk · Klik baris untuk edit foto, bahan, kain, aksesoris, harga & Product Knowledge`}
        actions={
          <>
            <Button onClick={exportExcel} loading={exporting} disabled={visible.length === 0}>
              <Download className="h-4 w-4" />
              Export
            </Button>
            <Button variant="primary" onClick={() => openForm(null)}>
              + Tambah Produk
            </Button>
          </>
        }
      >
        <Toolbar>
          <SearchInput
            value={query}
            onChange={(v) => {
              setQuery(v);
              resetPage();
            }}
            placeholder="Cari produk, kategori, kain, kode SKU..."
          />
          {CHIPS.map((c) => (
            <FilterChip
              key={c.key}
              active={filter === c.key}
              count={counts[c.key]}
              onClick={() => {
                setFilter(c.key);
                resetPage();
              }}
            >
              {c.label}
            </FilterChip>
          ))}
          <div className="ml-auto flex flex-wrap gap-2">
            <select
              className="select-input"
              value={prodTime}
              onChange={(e) => {
                setProdTime(e.target.value as "" | ProductionTime);
                resetPage();
              }}
            >
              <option value="">Semua Waktu Produksi</option>
              <option value="long">Long</option>
              <option value="short">Short</option>
            </select>
          {categories.length > 0 && (
            <div>
              <select
                className="select-input"
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  resetPage();
                }}
              >
                <option value="">Semua kategori</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          )}
          </div>
        </Toolbar>

        <table className="data-table">
          <thead>
            <tr>
              <th className="num w-[52px]">No</th>
              <th className="w-[60px]">Foto</th>
              <th>Produk</th>
              <th>Kategori</th>
              <th>Waktu Produksi</th>
              <th>Bahan / Kain</th>
              <th className="num">Kain / pcs</th>
              <th>Aksesoris</th>
              <th className="num">Harga Produksi</th>
              <th className="w-[44px]"></th>
            </tr>
          </thead>
          <tbody>
            {pageRows.length === 0 && (
              <EmptyRow colSpan={10}>{products.length === 0 ? "Belum ada produk." : "Tidak ada produk yang cocok dengan filter."}</EmptyRow>
            )}
            {pageRows.map((p, i) => {
              const base = skuBase(skusByProduct.get(p.id) ?? []);
              const per = fabricPerPcs(p);
              return (
                <tr key={p.id} className="clickable" onClick={() => openForm(p)}>
                  <td className="num text-grey-1">{fmtInt(page * pageSize + i + 1)}</td>
                  <td>
                    <div className="h-11 w-11 overflow-hidden rounded-lg border border-line bg-[#f4f6f9]">
                      {p.photos[0] && mediaUrls[p.photos[0]] ? (
                        <img src={mediaUrls[p.photos[0]]} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[9px] text-grey-2">—</div>
                      )}
                    </div>
                  </td>
                  <td>
                    <div className="font-semibold text-ink">{p.name}</div>
                    <div className="text-[11.5px] font-semibold tracking-[0.01em] text-grey-1">
                      {base ?? "Belum ada SKU"}
                      {p.photos.length > 1 && <span className="font-normal"> · {p.photos.length} foto</span>}
                    </div>
                  </td>
                  <td>{p.category ?? dash}</td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <ProductionTimeInline productId={p.id} productName={p.name} value={p.production_time} />
                  </td>
                  <td>
                    <div>{p.material ?? p.fabric_type ?? dash}</div>
                    {p.material && p.fabric_type && <div className="text-[11.5px] text-grey-1">Kain: {p.fabric_type}</div>}
                  </td>
                  <td className="num">
                    {per !== null ? (
                      <span className="font-semibold text-ink">
                        {fmtNum(per)} {p.fabric_unit}
                      </span>
                    ) : (
                      <span className="text-[12px] text-warn-text">Belum diisi</span>
                    )}
                  </td>
                  <td className="max-w-[220px] text-[12.5px]">
                    {p.accessories.length ? p.accessories.map((a) => a.name).join(", ") : dash}
                  </td>
                  <td className="num">{p.production_cost != null ? fmtRupiah(p.production_cost) : dash}</td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <DocumentButton
                      iconOnly
                      url={`/cetak/produk/${p.id}`}
                      fileName={productKnowledgeName(p)}
                      title="Product Knowledge"
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {visible.length > 0 && (
          <Pagination
            page={page}
            pageSize={pageSize}
            total={visible.length}
            onPage={setPage}
            onPageSize={(n) => {
              setPageSize(n);
              setPage(0);
            }}
          />
        )}
      </Panel>

      {formOpen && (
        <ProductFormModal
          key={formKey}
          open={formOpen}
          onOpenChange={setFormOpen}
          product={editing}
          skus={editing ? sortSkus(skusByProduct.get(editing.id) ?? []) : []}
          categories={categories}
          fabricTypes={fabricTypes}
          colors={colors}
          mediaUrls={mediaUrls}
        />
      )}
    </>
  );
}

interface SkuDraft {
  id: string;
  code: string;
  color: string;
  size: string;
}

function ProductFormModal({
  open,
  onOpenChange,
  product,
  skus,
  categories,
  fabricTypes,
  colors,
  mediaUrls,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: ProductRow | null;
  skus: SkuInfo[];
  categories: string[];
  fabricTypes: string[];
  colors: string[];
  mediaUrls: Record<string, string>;
}) {
  const router = useRouter();
  const [folder] = useState(() => product?.id ?? crypto.randomUUID());
  const [urls, setUrls] = useState<Record<string, string>>(mediaUrls);
  const [uploaded, setUploaded] = useState<string[]>([]);
  const [photos, setPhotos] = useState<string[]>(product?.photos ?? []);
  const [material, setMaterial] = useState(product?.material ?? "");
  const [productionCost, setProductionCost] = useState(product?.production_cost != null ? String(product.production_cost) : "");
  const [sellingPrice, setSellingPrice] = useState(product?.selling_price != null ? String(product.selling_price) : "");
  const [accessories, setAccessories] = useState<AccDraft[]>(() =>
    (product?.accessories ?? []).map((a) => ({ ...a, qtyText: a.qty != null ? String(a.qty) : "", note: a.note ?? "" })),
  );
  const [description, setDescription] = useState(product?.description ?? "");
  const [sizeChart, setSizeChart] = useState(product?.size_chart ?? "");
  const [sewingNotes, setSewingNotes] = useState(product?.sewing_notes ?? "");
  const [careNotes, setCareNotes] = useState(product?.care_notes ?? "");
  const [saved, setSaved] = useState(false);

  const onUploaded = (added: Record<string, string>) => {
    setUrls((u) => ({ ...u, ...added }));
    setUploaded((list) => [...list, ...Object.keys(added)]);
  };
  const updateAcc = (id: string, patch: Partial<AccDraft>) => {
    setAccessories((list) => list.map((a) => (a.id === id ? { ...a, ...patch } : a)));
    setError(null);
  };

  function close(next: boolean) {
    if (!next && !saved) {
      // Foto yang diupload tapi tidak jadi disimpan → hapus dari storage
      const keep = new Set(product ? productMediaPaths(product) : []);
      const orphan = uploaded.filter((p) => !keep.has(p));
      if (orphan.length) void discardProductMedia(orphan);
    }
    onOpenChange(next);
  }
  const [fabricType, setFabricType] = useState(product?.fabric_type ?? "");
  const [fabricUnit, setFabricUnit] = useState<FabricUnit | "">(product?.fabric_unit ?? "");
  const [fabricQty, setFabricQty] = useState(product?.fabric_qty != null ? String(product.fabric_qty) : "");
  const [fabricPcs, setFabricPcs] = useState(product?.fabric_pcs != null ? String(product.fabric_pcs) : "");
  const [name, setName] = useState(product?.name ?? "");
  const [category, setCategory] = useState(product?.category ?? "");
  const [productionTime, setProductionTimeValue] = useState<ProductionTime>(product?.production_time ?? "long");
  const { params } = useAppData();
  const cover = coverDays(params, productionTime);
  const [drafts, setDrafts] = useState<SkuDraft[]>(() =>
    skus.map((s) => ({ id: s.id, code: s.code, color: s.color, size: s.size })),
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function updateDraft(id: string, patch: Partial<SkuDraft>) {
    setDrafts((list) => list.map((d) => (d.id === id ? { ...d, ...patch } : d)));
    setError(null);
  }

  async function submit() {
    if (!name.trim()) {
      setError("Nama produk wajib diisi");
      return;
    }
    const qty = fabricQty.trim() === "" ? null : Number(fabricQty.replace(",", "."));
    const pcs = fabricPcs.trim() === "" ? null : Number(fabricPcs.replace(",", "."));
    if ((qty !== null && !(qty > 0)) || (pcs !== null && !(pcs > 0))) {
      setError("Jumlah kain dan jumlah pcs harus angka lebih dari 0");
      return;
    }
    const money = (v: string) => (v.trim() === "" ? null : Number(v.replace(/\./g, "").replace(",", ".")));
    const cost = money(productionCost);
    const price = money(sellingPrice);
    if ((cost !== null && !(cost >= 0)) || (price !== null && !(price >= 0))) {
      setError("Harga harus angka (tanpa Rp)");
      return;
    }
    const accOut: Accessory[] = [];
    for (const a of accessories) {
      if (!a.name.trim() && !a.qtyText.trim() && a.photos.length === 0) continue;
      if (!a.name.trim()) {
        setError("Nama aksesoris wajib diisi");
        return;
      }
      const q = a.qtyText.trim() === "" ? null : Number(a.qtyText.replace(",", "."));
      if (q !== null && !(q > 0)) {
        setError(`Kebutuhan ${a.name.trim()} harus angka lebih dari 0`);
        return;
      }
      accOut.push({ id: a.id, name: a.name.trim(), qty: q, unit: a.unit, note: a.note.trim() || null, photos: a.photos });
    }
    const filled = [fabricUnit || null, qty, pcs].filter((v) => v !== null).length;
    if (filled !== 0 && filled !== 3) {
      setError("Pemakaian kain belum lengkap: isi satuan, jumlah kain, dan jumlah pcs (atau kosongkan semuanya)");
      return;
    }
    setSaving(true);
    const res = await saveProduct({
      fabric_type: fabricType,
      fabric_unit: fabricUnit || null,
      fabric_qty: qty,
      fabric_pcs: pcs,
      id: product?.id ?? null,
      name,
      category,
      production_time: productionTime,
      skus: drafts,
      photos,
      material,
      production_cost: cost,
      selling_price: price,
      accessories: accOut,
      description,
      size_chart: sizeChart,
      sewing_notes: sewingNotes,
      care_notes: careNotes,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    toast.success(product ? `${name.trim()} diperbarui` : `Produk ${name.trim()} ditambahkan`);
    setSaved(true);
    onOpenChange(false);
    router.refresh();
  }

  const previewQty = Number(fabricQty.replace(",", "."));
  const previewPcs = Number(fabricPcs.replace(",", "."));
  const preview =
    fabricUnit && previewQty > 0 && previewPcs > 0
      ? fabricSummary({ fabric_type: null, fabric_unit: fabricUnit, fabric_qty: previewQty, fabric_pcs: previewPcs })
      : null;

  return (
    <Modal
      open={open}
      onOpenChange={close}
      eyebrow="Database Produk"
      title={product ? "Edit Produk" : "Tambah Produk"}
      sub={product ? product.name : "SKU (warna × size) ditambahkan lewat menu Master SKU"}
      wide
      footerLeft={
        product ? (
          <DocumentButton
            url={`/cetak/produk/${product.id}`}
            fileName={productKnowledgeName(product)}
            title="Product Knowledge"
            label="Dokumen Product Knowledge"
          />
        ) : undefined
      }
      footer={
        <>
          <Button onClick={() => close(false)}>Batal</Button>
          <Button variant="primary" loading={saving} onClick={submit}>
            {product ? "Simpan Perubahan" : "Simpan Produk"}
          </Button>
        </>
      }
    >
      <Section title="1. Info Produk" sub="Nama, kategori, bahan & harga">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="form-label">Nama Produk</label>
          <input
            className="form-input"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
            placeholder="mis. Daisy Halter Top"
          />
        </div>
        <div>
          <label className="form-label">Kategori (opsional)</label>
          <input
            className="form-input"
            value={category}
            list="product-categories"
            onChange={(e) => setCategory(e.target.value)}
            placeholder="mis. Top, Skirt, Dress"
          />
          <datalist id="product-categories">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
          <div className="sm:col-span-2">
            <label className="form-label">Waktu Produksi</label>
            <div className="flex flex-wrap items-center gap-3">
              <ProductionTimeToggle value={productionTime} onChange={setProductionTimeValue} />
              <span className="text-[11.5px] text-grey-1">
                Min Stock {cover.min} hari · Max Stock {cover.max} hari · Lead time {cover.leadTime} hari (atur di Parameter PPIC)
              </span>
            </div>
          </div>
          <div>
            <label className="form-label">Bahan (lengkap)</label>
            <input
              className="form-input"
              value={material}
              onChange={(e) => setMaterial(e.target.value)}
              placeholder="mis. Rayon spandex + Ceruti baby doll"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="form-label">Harga Produksi / pcs</label>
              <input
                inputMode="decimal"
                className="form-input num"
                value={productionCost}
                onChange={(e) => setProductionCost(e.target.value)}
                placeholder="Rp"
              />
            </div>
            <div>
              <label className="form-label">Harga Jual</label>
              <input
                inputMode="decimal"
                className="form-input num"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                placeholder="Rp"
              />
            </div>
          </div>
        </div>
      </Section>

      <Section title="2. Foto Produk" sub="Bisa lebih dari 1 · foto pertama = foto utama (tampil di PO & Product Knowledge)">
        <PhotoUploader paths={photos} urls={urls} onChange={setPhotos} onUploaded={onUploaded} folder={folder} label="Tambah foto" />
      </Section>

      <div className="mb-4 rounded-[12px] border border-line px-4 py-3.5">
        <div className="mb-3">
          <div className="text-[14px] font-bold text-ink">3. Pemakaian Kain</div>
          <div className="text-[11.5px] text-grey-1">
            Untuk Kalkulator Kain & kebutuhan kain per PO. Contoh: 1 kg jadi 4 pcs, 1,5 yard jadi 1 pcs, atau 2 meter jadi 1 pcs. Satuan lain bisa ditambah lewat &ldquo;+ Tambah satuan&rdquo;.
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1.4fr_0.8fr_1fr_1fr]">
          <div>
            <label className="form-label">Jenis Kain</label>
            <OptionPicker
              options={fabricTypes}
              value={fabricType}
              onChange={setFabricType}
              noun="jenis kain"
              placeholder="Pilih jenis kain"
              allowEmpty
            />
          </div>
          <div>
            <label className="form-label">Satuan</label>
            <UnitPicker
              kind="kain"
              allowEmpty
              value={fabricUnit}
              onChange={(u) => {
                setFabricUnit(u);
                if (u && fabricQty.trim() === "") setFabricQty("1");
                setError(null);
              }}
            />
          </div>
          <div>
            <label className="form-label">Kain {fabricUnit ? `(${fabricUnit})` : ""}</label>
            <input
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              className="form-input num"
              value={fabricQty}
              onChange={(e) => {
                setFabricQty(e.target.value);
                setError(null);
              }}
              placeholder="1"
            />
          </div>
          <div>
            <label className="form-label">Jadi berapa pcs</label>
            <input
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              className="form-input num"
              value={fabricPcs}
              onChange={(e) => {
                setFabricPcs(e.target.value);
                setError(null);
              }}
              placeholder="4"
            />
          </div>
        </div>
        <div className="form-hint mt-2">
          {preview ? (
            <>
              <span className="font-semibold text-ink-3">{preview}</span> · 100 pcs butuh{" "}
              <span className="font-semibold text-ink-3">
                {fmtNum((previewQty / previewPcs) * 100, 2)} {fabricUnit}
              </span>
            </>
          ) : (
            "Kosongkan kalau belum tahu."
          )}
        </div>
      </div>

      <Section
        title="4. Aksesoris"
        sub="Tambahan seperti renda, kancing, tali, label · kebutuhan per 1 pcs produk"
        action={
          <Button
            size="sm"
            onClick={() =>
              setAccessories((list) => [...list, { id: crypto.randomUUID(), name: "", qtyText: "", unit: "pcs", note: "", photos: [] }])
            }
          >
            <Plus className="h-3.5 w-3.5" /> Tambah Aksesoris
          </Button>
        }
      >
        {accessories.length === 0 ? (
          <div className="rounded-[10px] border border-dashed border-line px-4 py-5 text-center text-[13px] text-grey-1">
            Belum ada aksesoris. Klik <strong>Tambah Aksesoris</strong>.
          </div>
        ) : (
          <div className="space-y-3">
            {accessories.map((a, idx) => (
              <div key={a.id} className="rounded-[10px] border border-line bg-[#fafbfc] p-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1.6fr_0.7fr_0.8fr_1.6fr_auto]">
                  <div>
                    <label className="form-label">Aksesoris {idx + 1}</label>
                    <input
                      className="form-input"
                      value={a.name}
                      onChange={(e) => updateAcc(a.id, { name: e.target.value })}
                      placeholder="mis. Renda hitam 2 cm"
                    />
                  </div>
                  <div>
                    <label className="form-label">Butuh / pcs</label>
                    <input
                      inputMode="decimal"
                      className="form-input num"
                      value={a.qtyText}
                      onChange={(e) => updateAcc(a.id, { qtyText: e.target.value })}
                      placeholder="1"
                    />
                  </div>
                  <div>
                    <label className="form-label">Satuan</label>
                    <UnitPicker kind="aksesoris" value={a.unit} onChange={(u) => updateAcc(a.id, { unit: u || "pcs" })} />
                  </div>
                  <div>
                    <label className="form-label">Catatan</label>
                    <input
                      className="form-input"
                      value={a.note}
                      onChange={(e) => updateAcc(a.id, { note: e.target.value })}
                      placeholder="mis. dijahit di bagian dada"
                    />
                  </div>
                  <div className="flex items-end">
                    <button
                      type="button"
                      aria-label="Hapus aksesoris"
                      onClick={() => setAccessories((list) => list.filter((x) => x.id !== a.id))}
                      className="flex h-[38px] w-[38px] cursor-pointer items-center justify-center rounded-lg border border-line bg-white text-grey-1 hover:border-neg hover:text-neg"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <div className="mt-2.5">
                  <PhotoUploader
                    size="sm"
                    paths={a.photos}
                    urls={urls}
                    onChange={(ph) => updateAcc(a.id, { photos: ph })}
                    onUploaded={onUploaded}
                    folder={folder}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="5. Product Knowledge" sub="Dirangkum otomatis jadi dokumen Product Knowledge (tombol di kiri bawah)">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextArea label="Deskripsi Produk" value={description} onChange={setDescription} placeholder="Model, fitting, keunggulan, cocok dipakai untuk..." />
          <TextArea label="Size Chart" value={sizeChart} onChange={setSizeChart} placeholder={"XS-S: LD 80, PB 45\nS-M: LD 86, PB 46"} mono />
          <TextArea label="Catatan Jahit / Produksi" value={sewingNotes} onChange={setSewingNotes} placeholder="Detail jahitan, finishing, posisi renda... (ikut tampil di dokumen PO)" />
          <TextArea label="Perawatan" value={careNotes} onChange={setCareNotes} placeholder="Cuci tangan, jangan diperas, setrika suhu rendah..." />
        </div>
      </Section>

      {product && (
        <div>
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <div className="text-[14px] font-bold text-ink">
              6. SKU produk ini{" "}
              <span className="font-normal text-grey-1">
                · {fmtInt(drafts.length)} SKU
              </span>
            </div>
            <Link href="/master-sku" className="text-[12px] font-semibold text-primary-2">
              Tambah SKU / atur aktif di Master SKU →
            </Link>
          </div>
          {drafts.length === 0 ? (
            <div className="rounded-[10px] border border-dashed border-line px-4 py-6 text-center text-[13px] text-grey-1">
              Produk ini belum punya SKU.
            </div>
          ) : (
            <div className="max-h-[45vh] overflow-auto rounded-[10px] border border-line">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Kode SKU</th>
                    <th>Warna</th>
                    <th>Size</th>
                  </tr>
                </thead>
                <tbody>
                  {drafts.map((d) => (
                    <tr key={d.id}>
                      <td className="min-w-[200px]">
                        <input
                          className="form-input !py-1.5 font-semibold tracking-[0.02em] uppercase"
                          value={d.code}
                          onChange={(e) => updateDraft(d.id, { code: e.target.value.toUpperCase().replace(/\s+/g, "") })}
                        />
                      </td>
                      <td className="min-w-[120px]">
                        <OptionPicker
                          size="sm"
                          options={colors}
                          value={d.color}
                          onChange={(v) => updateDraft(d.id, { color: v })}
                          noun="warna"
                        />
                      </td>
                      <td className="min-w-[90px]">
                        <input
                          className="form-input !py-1.5"
                          value={d.size}
                          onChange={(e) => updateDraft(d.id, { size: e.target.value })}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="form-hint mt-2">
            Kode SKU harus sama dengan SKU di Shopee/TikTok supaya upload penjualan tetap cocok.
          </div>
        </div>
      )}

      {error && <div className="form-error mt-3">{error}</div>}
    </Modal>
  );
}

interface AccDraft extends Omit<Accessory, "qty" | "note"> {
  qtyText: string;
  note: string;
}

function Section({
  title,
  sub,
  action,
  children,
}: {
  title: string;
  sub?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-4 rounded-[12px] border border-line px-4 py-3.5">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <div className="text-[14px] font-bold text-ink">{title}</div>
          {sub && <div className="text-[11.5px] text-grey-1">{sub}</div>}
        </div>
        {action}
      </div>
      {children}
    </div>
  );
}

function TextArea({
  label,
  value,
  onChange,
  placeholder,
  mono,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  mono?: boolean;
}) {
  return (
    <div>
      <label className="form-label">{label}</label>
      <textarea
        className={`form-input min-h-[96px] resize-y ${mono ? "font-mono text-[12.5px]" : ""}`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </div>
  );
}
