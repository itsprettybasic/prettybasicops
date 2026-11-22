"use client";

/* eslint-disable @next/next/no-img-element */
import { useRef, useState } from "react";
import { ImagePlus, Loader2, Star, X } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { PRODUCT_MEDIA_BUCKET } from "@/lib/product";
import { cn } from "@/lib/cn";

/** Kecilkan foto sebelum upload (maks 1400 px, JPEG) supaya hemat storage & dokumen PDF ringan. */
async function compressImage(file: File, maxSide = 1400): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("File bukan gambar yang valid"));
      el.src = url;
    });
    const ratio = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * ratio);
    canvas.height = Math.round(img.naturalHeight * ratio);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Gagal memproses gambar"))), "image/jpeg", 0.85),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Kumpulan foto (upload banyak, hapus, jadikan foto utama). Foto disimpan di bucket product-media;
 * komponen ini hanya mengubah daftar path — disimpan ke database saat form disimpan.
 */
export function PhotoUploader({
  paths,
  urls,
  onChange,
  onUploaded,
  folder,
  size = "md",
  label = "Tambah foto",
}: {
  paths: string[];
  urls: Record<string, string>;
  onChange: (paths: string[]) => void;
  /** path baru + signed URL-nya */
  onUploaded: (added: Record<string, string>) => void;
  folder: string;
  size?: "md" | "sm";
  label?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const box = size === "sm" ? "h-16 w-16" : "h-28 w-28";

  async function upload(files: FileList | null) {
    if (!files || files.length === 0) return;
    const list = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (list.length === 0) {
      toast.error("Pilih file gambar (JPG / PNG / WEBP)");
      return;
    }
    setUploading(list.length);
    const supabase = createClient();
    const added: string[] = [];
    const signed: Record<string, string> = {};
    for (const file of list) {
      try {
        const blob = await compressImage(file);
        const path = `products/${folder}/${crypto.randomUUID()}.jpg`;
        const { error } = await supabase.storage.from(PRODUCT_MEDIA_BUCKET).upload(path, blob, { contentType: "image/jpeg" });
        if (error) throw new Error(error.message);
        const { data } = await supabase.storage.from(PRODUCT_MEDIA_BUCKET).createSignedUrl(path, 60 * 60 * 12);
        added.push(path);
        signed[path] = data?.signedUrl ?? URL.createObjectURL(blob);
      } catch (e) {
        toast.error(`Gagal upload ${file.name}: ${(e as Error).message}`);
      } finally {
        setUploading((n) => n - 1);
      }
    }
    if (added.length) {
      onUploaded(signed);
      onChange([...paths, ...added]);
    }
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <div className="flex flex-wrap gap-2.5">
      {paths.map((p, i) => (
        <div key={p} className={cn("group relative overflow-hidden rounded-[10px] border border-line bg-[#f4f6f9]", box)}>
          {urls[p] ? (
            <img src={urls[p]} alt="" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-[10px] text-grey-2">Foto</div>
          )}
          {i === 0 && size === "md" && (
            <span className="absolute bottom-1 left-1 rounded bg-primary px-1.5 py-0.5 text-[9.5px] font-bold text-white">Utama</span>
          )}
          <button
            type="button"
            aria-label="Hapus foto"
            onClick={() => onChange(paths.filter((x) => x !== p))}
            className="absolute top-1 right-1 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-white/90 text-ink shadow hover:bg-white hover:text-neg"
          >
            <X className="h-3.5 w-3.5" />
          </button>
          {i > 0 && size === "md" && (
            <button
              type="button"
              title="Jadikan foto utama"
              aria-label="Jadikan foto utama"
              onClick={() => onChange([p, ...paths.filter((x) => x !== p)])}
              className="absolute bottom-1 left-1 hidden h-6 cursor-pointer items-center gap-1 rounded-full bg-white/90 px-2 text-[10px] font-semibold text-ink shadow group-hover:flex hover:bg-white"
            >
              <Star className="h-3 w-3" /> Utama
            </button>
          )}
        </div>
      ))}
      <button
        type="button"
        disabled={uploading > 0}
        onClick={() => inputRef.current?.click()}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center gap-1 rounded-[10px] border border-dashed border-grey-3 text-grey-1 hover:border-primary-2 hover:text-primary-2 disabled:cursor-wait",
          box,
        )}
      >
        {uploading > 0 ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className={size === "sm" ? "h-4 w-4" : "h-5 w-5"} />}
        {size === "md" && <span className="px-1 text-center text-[11px] font-semibold">{uploading > 0 ? `Upload ${uploading}...` : label}</span>}
      </button>
      <input ref={inputRef} type="file" accept="image/*" multiple hidden onChange={(e) => upload(e.target.files)} />
    </div>
  );
}
