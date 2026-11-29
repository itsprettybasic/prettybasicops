"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Combobox, type ComboOption } from "@/components/ui/combobox";
import { useAppData } from "@/components/providers/app-data";
import { addUnit } from "@/app/actions/units";
import { normalizeUnit, unitLabel, type UnitKind } from "@/lib/units";

const EMPTY = "__empty__";

/**
 * Pilih satuan (kg, yard, meter, roll, ...) atau tambah satuan baru lewat "+ Tambah satuan".
 * Satuan baru langsung tersimpan ke daftar, jadi muncul juga di semua form lain.
 */
export function UnitPicker({
  kind,
  value,
  onChange,
  allowEmpty,
  invalid,
  size,
  className,
}: {
  kind: UnitKind;
  value: string;
  onChange: (value: string) => void;
  /** Tampilkan opsi "—" (belum diisi) */
  allowEmpty?: boolean;
  invalid?: boolean;
  size?: "md" | "sm";
  className?: string;
}) {
  const { units } = useAppData();
  const [added, setAdded] = useState<string[]>([]);

  const all = useMemo(() => {
    const list: string[] = [];
    for (const u of [...units[kind], ...added, value]) {
      const n = normalizeUnit(u ?? "");
      if (n && !list.includes(n)) list.push(n);
    }
    return list;
  }, [units, kind, added, value]);

  const options: ComboOption[] = useMemo(
    () => [...(allowEmpty ? [{ value: EMPTY, label: "—" }] : []), ...all.map((u) => ({ value: u, label: unitLabel(u), keywords: u }))],
    [all, allowEmpty],
  );

  async function addNew(query: string) {
    let text = normalizeUnit(query);
    if (!text) text = normalizeUnit(window.prompt("Nama satuan baru (mis. lusin, gram, cm)") ?? "");
    if (!text) return;
    if (all.includes(text)) {
      onChange(text);
      return;
    }
    if (text.length > 20) {
      toast.error("Nama satuan maksimal 20 huruf");
      return;
    }
    setAdded((a) => [...a, text]);
    onChange(text);
    const res = await addUnit(kind, text);
    if (res.ok) toast.success(`Satuan "${unitLabel(text)}" ditambahkan`);
    else toast.error(`Satuan belum tersimpan ke daftar: ${res.error}`);
  }

  return (
    <Combobox
      className={className}
      options={options}
      value={value ? normalizeUnit(value) : allowEmpty ? EMPTY : null}
      onChange={(v) => onChange(!v || v === EMPTY ? "" : v)}
      placeholder="Pilih satuan"
      emptyText='Belum ada — pilih "+ Tambah satuan" di bawah'
      invalid={invalid}
      size={size}
      footerAction={{
        label: (q) => {
          const t = normalizeUnit(q);
          if (!t) return "+ Tambah satuan baru";
          return all.includes(t) ? `Pakai "${unitLabel(t)}" (sudah ada)` : `+ Tambah satuan "${unitLabel(t)}"`;
        },
        onSelect: (q) => void addNew(q),
      }}
    />
  );
}
