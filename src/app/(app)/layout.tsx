import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { getCurrentUser } from "@/lib/data/profile";
import { getPpicData, type PpicData } from "@/lib/data/ppic";
import { getWarehouses } from "@/lib/data/warehouses";
import { getUnits } from "@/lib/data/units";
import { AppDataProvider } from "@/components/providers/app-data";
import { DEFAULT_PARAMS, forecastPeriods } from "@/lib/ppic";
import { todayJakarta } from "@/lib/format";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const current = await getCurrentUser();
  if (!current) redirect("/login");
  // Menu stock/PPIC khusus admin; supervisor & petugas langsung ke Packing
  if (current.profile?.role !== "admin") redirect("/packing");
  const { profile } = current;

  let data: PpicData;
  const warehousesPromise = getWarehouses();
  const unitsPromise = getUnits();
  try {
    data = await getPpicData();
  } catch {
    // Database belum siap / gagal dimuat — tetap tampilkan aplikasi dengan data kosong
    const today = todayJakarta();
    data = {
      today,
      months: forecastPeriods(today, DEFAULT_PARAMS),
      params: DEFAULT_PARAMS,
      rows: [],
    };
  }
  const [warehouses, units] = await Promise.all([warehousesPromise, unitsPromise]);
  const alertCount = data.rows.filter((r) => r.status === "HABIS" || r.status === "PRODUKSI").length;

  return (
    <AppDataProvider today={data.today} months={data.months} params={data.params} rows={data.rows} warehouses={warehouses} units={units}>
      <AppShell userName={profile.full_name} role={profile.role} alertCount={alertCount}>
        {children}
      </AppShell>
    </AppDataProvider>
  );
}
