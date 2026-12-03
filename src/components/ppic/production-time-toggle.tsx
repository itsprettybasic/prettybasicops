"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronDown } from "lucide-react";
import { setProductionTime } from "@/app/actions/products";
import { PRODUCTION_TIME_LABEL, type ProductionTime } from "@/lib/ppic";
import { cn } from "@/lib/cn";

const OPTIONS: ProductionTime[] = ["long", "short"];

const PILL_TONE: Record<ProductionTime, string> = {
  long: "bg-purple-tint text-purple-text",
  short: "bg-pos-tint text-pos-text",
};

/** Pill berwarna Long / Short yang bisa diklik jadi dropdown. */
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
    <span className={cn("relative inline-flex items-center", disabled && "opacity-60")} onClick={(e) => e.stopPropagation()}>
      <select
        aria-label="Waktu Produksi"
        className={cn(
          "cursor-pointer appearance-none rounded-full border-0 font-bold tracking-[0.01em] outline-none disabled:cursor-default",
          size === "sm" ? "py-[3px] pr-6 pl-2.5 text-[11px]" : "py-1.5 pr-8 pl-3.5 text-[13px]",
          PILL_TONE[value],
        )}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as ProductionTime)}
      >
        {OPTIONS.map((o) => (
          <option key={o} value={o} className="bg-white text-ink">
            {PRODUCTION_TIME_LABEL[o]}
          </option>
        ))}
      </select>
      <ChevronDown
        className={cn(
          "pointer-events-none absolute",
          size === "sm" ? "right-2 h-3 w-3" : "right-3 h-3.5 w-3.5",
          value === "short" ? "text-pos-text" : "text-purple-text",
        )}
      />
    </span>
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
