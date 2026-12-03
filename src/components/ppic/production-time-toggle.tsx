"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { setProductionTime } from "@/app/actions/products";
import { PRODUCTION_TIME_LABEL, type ProductionTime } from "@/lib/ppic";
import { cn } from "@/lib/cn";

const OPTIONS: ProductionTime[] = ["long", "short"];

/** Dropdown Long / Short. */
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
    <select
      aria-label="Waktu Produksi"
      className={cn(
        "select-input cursor-pointer font-semibold disabled:cursor-default disabled:opacity-60",
        size === "sm" ? "py-1.5 pr-7 pl-2.5 text-[12px]" : "min-w-[140px]",
        value === "short" ? "text-primary-2" : "text-ink",
      )}
      value={value}
      disabled={disabled}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => onChange(e.target.value as ProductionTime)}
    >
      {OPTIONS.map((o) => (
        <option key={o} value={o}>
          {PRODUCTION_TIME_LABEL[o]}
        </option>
      ))}
    </select>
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
