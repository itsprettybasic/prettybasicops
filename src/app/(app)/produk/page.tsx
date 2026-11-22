import { PageHeader } from "@/components/layout/page-header";
import { ProductTable, type ProductRow } from "@/components/ppic/product-table";
import { getSkus, type SkuInfo } from "@/lib/data/ppic";
import { fetchAll } from "@/lib/data/fetch-all";
import { createClient } from "@/lib/supabase/server";
import { normalizeProduct, PRODUCT_DETAIL_COLS, productMediaPaths } from "@/lib/product";
import { signMediaUrls } from "@/lib/data/product-media";

export const metadata = { title: "Database Produk · Pretty Basic" };

export default async function ProdukPage() {
  const supabase = await createClient();
  let products: ProductRow[] = [];
  let skus: SkuInfo[] = [];
  let mediaUrls: Record<string, string> = {};
  let loadError: string | null = null;
  try {
    const [rows, skuRows] = await Promise.all([
      fetchAll<Record<string, unknown>>(() =>
        supabase.from("products").select(`${PRODUCT_DETAIL_COLS}, is_active, created_at`).order("name"),
      ),
      getSkus({ includeInactive: true }),
    ]);
    // Kolom numeric datang sebagai teks dari PostgREST
    products = rows.map((p) => normalizeProduct(p) as unknown as ProductRow);
    mediaUrls = await signMediaUrls(products.flatMap(productMediaPaths));
    skus = skuRows;
  } catch (e) {
    loadError = e instanceof Error ? e.message : String(e);
  }

  return (
    <div>
      <PageHeader title="Database Produk" sub="Data lengkap produk: foto, bahan, kain, aksesoris, harga & Product Knowledge · Aktif/nonaktif diatur per SKU di Master SKU" />
      <ProductTable products={products} skus={skus} mediaUrls={mediaUrls} loadError={loadError} />
    </div>
  );
}
