"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { setProductionTime } from "@/app/actions/products";
import { PRODUCTION_TIME_LABEL, type ProductionTime } from "@/lib/ppic";
import { cn } from "@/lib/cn";

const OPTIONS: ProductionTime[] = ["long", "short"];

/** Pilihan Long / Short (segmented). Tanpa productId = controlled biasa (dipakai di form). */
export function ProductionTimeToggle({
  value,
  onChange,
  size = "md",
  disabled,
}: {
  value: ProductionTime;
  onChange: (v: ProductionTime) => void;
  size?: "sm" | "md";
  disabled?: boolean;
}) {
  return (
    <div
      className={cn("inline-flex rounded-lg border border-line bg-[#f4f6f9] p-0.5", disabled && "opacity-60")}
      onClick={(e) => e.stopPropagation()}
    >
      {OPTIONS.map((o) => {
        const active = value === o;
        return (
          <button
            key={o}
            type="button"
            disabled={disabled}
            onClick={() => !active && onChange(o)}
            className={cn(
              "cursor-pointer rounded-md font-semibold transition-colors disabled:cursor-default",
              size === "sm" ? "px-2 py-0.5 text-[11.5px]" : "px-3.5 py-1.5 text-[13px]",
              active
                ? o === "short"
                  ? "bg-white text-primary-2 shadow-sm"
                  : "bg-white text-ink shadow-sm"
                : "text-grey-1 hover:text-ink-3",
            )}
          >
            {PRODUCTION_TIME_LABEL[o]}
          </button>
        );
      })}
    </div>
  );
}

/** Toggle yang langsung menyimpan ke produk (berlaku untuk semua SKU produk itu). */
export function ProductionTimeInline({
  productId,
  productName,
  value,
}: {
  productId: string;
  productName: string;
  value: ProductionTime;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<ProductionTime | null>(null);
  const shown = pending ?? value;
  // Data baru dari server sudah masuk → lepas nilai sementara
  useEffect(() => setPending(null), [value]);

  async function change(next: ProductionTime) {
    setPending(next);
    const res = await setProductionTime(productId, next);
    if (!res.ok) {
      setPending(null);
      toast.error(`Gagal mengubah waktu produksi: ${res.error}`);
      return;
    }
    toast.success(`${productName} → ${PRODUCTION_TIME_LABEL[next]} · Min/Max dihitung ulang`);
    router.refresh();
  }

  return <ProductionTimeToggle size="sm" value={shown} onChange={change} disabled={pending !== null} />;
}
