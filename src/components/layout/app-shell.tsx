"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Box,
  Calculator,
  ChevronLeft,
  ClipboardCheck,
  ClipboardList,
  History,
  Building2,
  FileText,
  PackageCheck,
  Truck,
  KeyRound,
  LineChart,
  LogOut,
  Menu,
  Repeat,
  Warehouse,
  Package,
  ScanBarcode,
  Settings,
  SlidersHorizontal,
  Table,
  Tags,
  Users,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { signOut } from "@/app/actions/auth";
import { ROLE_LABEL, type AppRole } from "@/lib/packing/types";

const STORAGE_KEY = "pb-sidebar-collapsed";

const NAV: {
  section: string;
  /** Role yang boleh melihat seksi ini (default: admin saja) */
  roles?: AppRole[];
  items: {
    href: string;
    label: string;
    icon: React.ElementType;
    badge?: boolean;
    roles?: AppRole[];
  }[];
}[] = [
  {
    section: "Produksi",
    items: [
      { href: "/ppic", label: "Rekomendasi Produksi", icon: Box, badge: true },
      { href: "/po", label: "Purchase Order", icon: FileText },
      { href: "/kalkulator-kain", label: "Kalkulator Kain", icon: Calculator },
      { href: "/pengiriman-kain", label: "Pengiriman Kain", icon: Truck },
      { href: "/penerimaan", label: "Penerimaan Barang", icon: PackageCheck },
    ],
  },
  {
    section: "Gudang",
    items: [
      { href: "/stock", label: "Stock Live", icon: Table },
      { href: "/gudang", label: "Stock per Gudang", icon: Warehouse },
      { href: "/barang-masuk", label: "Barang Masuk", icon: ArrowDown },
      { href: "/barang-keluar", label: "Barang Keluar", icon: ArrowUp },
      { href: "/transfer", label: "Transfer Stock", icon: Repeat },
      { href: "/stock-opname", label: "Stock Opname", icon: ClipboardCheck },
    ],
  },
  {
    section: "Packing",
    roles: ["admin", "supervisor", "petugas"],
    items: [
      { href: "/packing", label: "Rekam Packing", icon: ScanBarcode },
      { href: "/packing/riwayat", label: "Riwayat Packing", icon: History },
      { href: "/packing/pengaturan", label: "Pengaturan Packing", icon: SlidersHorizontal, roles: ["admin", "supervisor"] },
      { href: "/packing/petugas", label: "Kelola Petugas", icon: Users, roles: ["admin"] },
    ],
  },
  {
    section: "Laporan",
    items: [
      { href: "/rekap-keluar", label: "Rekap Barang Keluar", icon: ClipboardList },
      { href: "/ringkasan", label: "Ringkasan Produk", icon: LineChart },
      { href: "/mutasi", label: "Riwayat Mutasi", icon: ArrowLeftRight },
    ],
  },
  {
    section: "Data Master",
    items: [
      { href: "/produk", label: "Database Produk", icon: Package },
      { href: "/master-sku", label: "Master SKU", icon: Tags },
      { href: "/vendor", label: "Vendor", icon: Building2 },
      { href: "/parameter", label: "Parameter PPIC", icon: Settings },
    ],
  },
];

export function AppShell({
  userName,
  role,
  alertCount,
  children,
}: {
  userName: string;
  role: AppRole;
  alertCount: number;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const nav = NAV.filter((g) => (g.roles ?? ["admin"]).includes(role))
    .map((g) => ({ ...g, items: g.items.filter((i) => (i.roles ?? g.roles ?? ["admin"]).includes(role)) }))
    .filter((g) => g.items.length > 0);
  const allHrefs = nav.flatMap((g) => g.items.map((i) => i.href));
  const [collapsed, setCollapsed] = useState(false);
  // Menu samping di HP (layar < lg) — terbuka sebagai laci
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMobileOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(STORAGE_KEY) === "1");
    } catch {
      // localStorage tidak tersedia — pakai default
    }
  }, []);

  function toggle() {
    setCollapsed((c) => {
      try {
        localStorage.setItem(STORAGE_KEY, c ? "0" : "1");
      } catch {
        // abaikan
      }
      return !c;
    });
  }

  // Di HP sidebar selalu lebar penuh; mode ciut hanya untuk desktop
  const mini = collapsed && !mobileOpen;

  return (
    <div className="flex min-h-screen">
      <header className="fixed inset-x-0 top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-white px-4 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Buka menu"
          className="-ml-1.5 flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-ink-3 hover:bg-bg"
        >
          <Menu className="h-5 w-5" />
        </button>
        <Image src="/logo.png" alt="Pretty Basic" width={57} height={30} className="h-[30px] w-auto" priority />
        {alertCount > 0 && (
          <Link
            href="/ppic"
            className="num ml-auto rounded-full bg-neg px-2 py-0.5 text-[11px] font-bold text-white"
            title="SKU perlu produksi"
          >
            {alertCount}
          </Link>
        )}
      </header>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 bg-[rgba(15,23,42,0.4)] lg:hidden" onClick={() => setMobileOpen(false)} />
      )}

      <aside
        className={cn(
          "fixed z-50 flex h-dvh flex-col overflow-x-hidden overflow-y-auto border-r border-line bg-white py-6 transition-[width,translate] duration-[220ms] ease-in-out lg:z-20 lg:translate-x-0",
          mini ? "w-[68px]" : "w-[240px]",
          mobileOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div
          className={cn(
            "flex items-center gap-3 pb-6",
            mini ? "justify-center px-3.5" : "px-6",
          )}
        >
          {mini ? (
            <Image src="/logo-mark.png" alt="Pretty Basic" width={40} height={40} className="h-10 w-10 shrink-0 rounded-[10px]" priority />
          ) : (
            <div>
              <Image src="/logo.png" alt="Pretty Basic" width={83} height={44} className="h-11 w-auto" priority />
              <div className="mt-1.5 text-[11px] leading-snug text-grey-1">Operations System</div>
            </div>
          )}
        </div>

        {nav.map((group) => (
          <div key={group.section}>
            <div
              className={cn(
                "text-[10.5px] font-semibold tracking-[0.14em] text-grey-2 uppercase",
                mini ? "invisible h-0.5 px-0 pt-3.5" : "px-6 pt-5 pb-2.5",
              )}
            >
              {group.section}
            </div>
            {group.items.map((item) => {
              // Aktif kalau cocok dan tidak ada menu lain yang lebih spesifik (mis. /packing vs /packing/riwayat)
              const matches = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
              const active =
                matches(item.href) && !allHrefs.some((h) => h.length > item.href.length && matches(h));
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  data-label={item.label}
                  className={cn(
                    "group relative flex items-center gap-3 border-l-[3px] text-[13.5px] font-medium transition-all duration-150",
                    mini ? "justify-center py-[11px]" : "px-6 py-2.5",
                    active
                      ? "border-l-primary bg-primary-tint font-semibold text-primary"
                      : "border-l-transparent text-ink-3 hover:bg-bg hover:text-ink",
                  )}
                >
                  <Icon
                    className="h-[18px] w-[18px] shrink-0"
                    strokeWidth={1.8}
                  />
                  {!mini && <span>{item.label}</span>}
                  {!mini && item.badge && alertCount > 0 && (
                    <span className="num ml-auto rounded-full bg-neg px-[7px] py-px text-[10.5px] font-bold text-white">
                      {alertCount}
                    </span>
                  )}
                  {mini && item.badge && alertCount > 0 && (
                    <span className="absolute top-1.5 right-3.5 h-2 w-2 rounded-full bg-neg" />
                  )}
                  {mini && (
                    <span className="pointer-events-none absolute top-1/2 left-[60px] z-[100] hidden -translate-y-1/2 rounded-md bg-ink px-3 py-1.5 text-xs font-medium whitespace-nowrap text-white group-hover:block">
                      {item.label}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}

        <div
          className={cn(
            "mt-auto flex items-center gap-3 border-t border-line py-4",
            mini ? "flex-col justify-center px-3.5" : "px-6",
          )}
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-[13px] font-bold text-white">
            {userName.charAt(0).toUpperCase()}
          </div>
          {!mini && (
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-semibold text-ink">
                {userName}
              </div>
              <div className="mt-px text-[11px] text-grey-1">{ROLE_LABEL[role]}</div>
            </div>
          )}
          <div className={cn("flex", mini ? "flex-col gap-1" : "gap-0.5")}>
            <Link
              href="/akun/password"
              title="Ganti password"
              className="flex h-7 w-7 items-center justify-center rounded-md text-grey-1 hover:bg-bg hover:text-ink"
            >
              <KeyRound className="h-4 w-4" />
            </Link>
            <form action={signOut}>
              <button
                type="submit"
                title="Keluar"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-grey-1 hover:bg-neg-tint hover:text-neg"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      </aside>

      <button
        type="button"
        onClick={toggle}
        aria-label={collapsed ? "Buka sidebar" : "Tutup sidebar"}
        className={cn(
          "fixed top-9 z-30 hidden h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-line bg-white text-grey-1 shadow-[0_1px_3px_rgba(15,23,42,0.08)] transition-[left] duration-[220ms] ease-in-out hover:border-grey-3 hover:text-ink lg:flex",
          collapsed ? "left-[52px]" : "left-[224px]",
        )}
      >
        <ChevronLeft
          className={cn(
            "h-3.5 w-3.5 transition-transform duration-[220ms]",
            collapsed && "rotate-180",
          )}
          strokeWidth={2.2}
        />
      </button>

      <main
        className={cn(
          "min-h-screen min-w-0 flex-1 px-4 pt-[76px] pb-7 transition-[margin-left] duration-[220ms] ease-in-out sm:px-6 lg:px-9 lg:pt-7",
          collapsed ? "lg:ml-[68px]" : "lg:ml-[240px]",
        )}
      >
        {children}
      </main>
    </div>
  );
}
