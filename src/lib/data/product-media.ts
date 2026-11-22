import "server-only";
import { createClient } from "@/lib/supabase/server";
import { PRODUCT_MEDIA_BUCKET } from "@/lib/product";

/** Signed URL (12 jam) untuk foto produk/aksesoris: { path: url }. Path yang gagal dilewati. */
export async function signMediaUrls(paths: string[]): Promise<Record<string, string>> {
  const unique = [...new Set(paths.filter(Boolean))];
  if (unique.length === 0) return {};
  const supabase = await createClient();
  const out: Record<string, string> = {};
  for (let i = 0; i < unique.length; i += 500) {
    const { data } = await supabase.storage.from(PRODUCT_MEDIA_BUCKET).createSignedUrls(unique.slice(i, i + 500), 60 * 60 * 12);
    for (const d of data ?? []) if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
  }
  return out;
}
