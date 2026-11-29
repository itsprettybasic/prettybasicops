import type { Metadata } from "next";
import { getOutRecapData } from "@/lib/data/out-recap";
import { OutRecapView } from "@/components/stock/out-recap";

export const metadata: Metadata = { title: "Rekap Barang Keluar · Pretty Basic" };

export default async function RekapKeluarPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const { from, to } = await searchParams;
  const data = await getOutRecapData({ from, to });
  return <OutRecapView data={data} />;
}
