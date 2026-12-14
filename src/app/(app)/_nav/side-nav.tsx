"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon, type IconName } from "@/components/icons";

export type { IconName };
export type NavLeaf = { href: string; label: string; icon?: IconName; soon?: boolean };
export type NavEntry = { key: string; label: string; icon: IconName; href?: string; children?: NavLeaf[] };

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
const entryActive = (pathname: string, e: NavEntry) =>
  (e.href ? isActive(pathname, e.href) : false) || (e.children ?? []).some((c) => isActive(pathname, c.href));

/** Menü satırı: shadcn/ui Sidebar ölçüleri (h-9, küçük yuvarlak köşe, sade vurgu). */
const ITEM =
  "flex h-9 w-full items-center gap-3 rounded-md px-2.5 text-left text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring";
const IDLE = "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground";
const ON = "bg-sidebar-accent text-sidebar-accent-foreground";

function Chevron({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={`ml-auto h-4 w-4 shrink-0 opacity-50 transition-transform ${open ? "rotate-90" : ""}`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}

function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="flex min-w-0 items-center gap-2.5" title="Survivor CRM">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-primary text-sm font-semibold text-primary-foreground">S</span>
      {!compact && <span className="truncate text-[15px] font-semibold tracking-tight text-foreground">Survivor CRM</span>}
    </Link>
  );
}

export function SideNav({
  main,
  bottom,
  userName,
  userRole,
  logout,
}: {
  main: NavEntry[];
  bottom: NavEntry[];
  userName: string;
  userRole: string;
  logout: () => Promise<void>;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [openKeys, setOpenKeys] = useState<string[]>(() => [...main, ...bottom].filter((e) => e.children && entryActive(pathname, e)).map((e) => e.key));

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCollapsed(localStorage.getItem("crm.menu.collapsed") === "1");
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMobileOpen(false);
    const active = [...main, ...bottom].find((e) => e.children && entryActive(pathname, e));
    if (active) setOpenKeys((k) => (k.includes(active.key) ? k : [...k, active.key]));
  }, [pathname, main, bottom]);
  // Telefonda menü açıkken arka sayfa kaymasın, Esc ile kapansın.
  useEffect(() => {
    if (!mobileOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMobileOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [mobileOpen]);

  const toggleCollapsed = () => {
    setCollapsed((c) => {
      localStorage.setItem("crm.menu.collapsed", c ? "0" : "1");
      return !c;
    });
  };
  const toggleGroup = (key: string) => {
    if (collapsed) setCollapsed(false);
    setOpenKeys((k) => (k.includes(key) ? k.filter((x) => x !== key) : [...k, key]));
  };
  const current = [...main, ...bottom].flatMap((e) => (e.children ?? (e.href ? [{ href: e.href, label: e.label }] : []))).find((l) => isActive(pathname, l.href));

  /** `rail`: masaüstünde daraltılmış (yalnızca ikon) görünüm. */
  const renderEntry = (e: NavEntry, rail: boolean) => {
    const active = entryActive(pathname, e);
    const railCls = rail ? "justify-center px-0" : "";
    if (!e.children) {
      return (
        <li key={e.key}>
          <Link href={e.href!} title={rail ? e.label : undefined} aria-current={active ? "page" : undefined} className={`${ITEM} ${active ? ON : IDLE} ${railCls}`}>
            <Icon name={e.icon} className="h-[18px] w-[18px]" />
            {!rail && <span className="truncate">{e.label}</span>}
          </Link>
        </li>
      );
    }
    const open = openKeys.includes(e.key) && !rail;
    return (
      <li key={e.key}>
        <button type="button" onClick={() => toggleGroup(e.key)} title={rail ? e.label : undefined} aria-expanded={open} className={`${ITEM} ${active && !open ? ON : IDLE} ${railCls}`}>
          <Icon name={e.icon} className="h-[18px] w-[18px]" />
          {!rail && (
            <>
              <span className="truncate">{e.label}</span>
              <Chevron open={open} />
            </>
          )}
        </button>
        {open && (
          <ul className="ml-[18px] mt-0.5 mb-1 space-y-0.5 border-l border-sidebar-border pl-2.5">
            {e.children.map((c) => {
              const a = isActive(pathname, c.href);
              return (
                <li key={c.href}>
                  <Link
                    href={c.href}
                    aria-current={a ? "page" : undefined}
                    className={`flex h-8 items-center gap-2 rounded-md px-2.5 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring ${a ? `${ON} font-medium` : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"}`}
                  >
                    <span className="truncate">{c.label}</span>
                    {c.soon && <span className="ml-auto shrink-0 rounded border border-sidebar-border px-1 text-[10px] font-medium leading-4 text-muted-foreground">Yakında</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </li>
    );
  };

  const initials = userName
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toLocaleUpperCase("tr-TR");

  const panel = (rail: boolean) => (
    <>
      <nav className="flex-1 overflow-y-auto px-2 py-3" aria-label="Ana menü">
        {!rail && <p className="px-2.5 pb-1.5 text-xs font-medium text-muted-foreground">Menü</p>}
        <ul className="space-y-0.5">{main.map((e) => renderEntry(e, rail))}</ul>
      </nav>
      <div className="space-y-0.5 border-t border-sidebar-border px-2 py-2">
        <ul className="space-y-0.5">{bottom.map((e) => renderEntry(e, rail))}</ul>
        <button type="button" onClick={toggleCollapsed} className={`${ITEM} ${IDLE} hidden md:flex ${rail ? "justify-center px-0" : ""}`} title={rail ? "Menüyü genişlet" : undefined}>
          <Icon name={rail ? "chevronsRight" : "chevronsLeft"} className="h-[18px] w-[18px]" />
          {!rail && <span>Menüyü daralt</span>}
        </button>
      </div>
      <div className={`flex items-center gap-2.5 border-t border-sidebar-border p-3 ${rail ? "flex-col" : ""}`}>
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-sidebar-accent text-xs font-semibold text-sidebar-accent-foreground" title={rail ? `${userName} · ${userRole}` : undefined}>
          {initials}
        </span>
        {!rail && (
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block truncate text-sm font-medium text-foreground">{userName}</span>
            <span className="block truncate text-xs text-muted-foreground">{userRole}</span>
          </span>
        )}
        <form action={logout}>
          <button className="grid h-8 w-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground" title="Çıkış" aria-label="Çıkış">
            <Icon name="logout" className="h-4 w-4" />
          </button>
        </form>
      </div>
    </>
  );

  return (
    <>
      {/* Telefon/tablet: üst çubuk */}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-background/90 px-3 backdrop-blur md:hidden">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="grid h-9 w-9 place-items-center rounded-md text-foreground hover:bg-accent"
          aria-label="Menüyü aç"
          aria-expanded={mobileOpen}
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
        <Logo compact />
        <span className="truncate text-sm font-medium text-foreground">{current?.label ?? "Survivor CRM"}</span>
      </header>

      {/* Telefon/tablet: yandan açılan menü */}
      <div className={`fixed inset-0 z-40 md:hidden ${mobileOpen ? "" : "pointer-events-none"}`} aria-hidden={!mobileOpen}>
        <div className={`absolute inset-0 bg-black/40 transition-opacity ${mobileOpen ? "opacity-100" : "opacity-0"}`} onClick={() => setMobileOpen(false)} />
        <aside
          className={`absolute inset-y-0 left-0 flex w-[82%] max-w-72 flex-col border-r border-sidebar-border bg-sidebar shadow-xl transition-transform duration-200 ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}
          aria-label="Menü"
          inert={!mobileOpen}
        >
          <div className="flex h-14 items-center justify-between border-b border-sidebar-border px-3">
            <Logo />
            <button type="button" onClick={() => setMobileOpen(false)} className="grid h-9 w-9 place-items-center rounded-md text-muted-foreground hover:bg-sidebar-accent hover:text-foreground" aria-label="Menüyü kapat">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
          {panel(false)}
        </aside>
      </div>

      {/* Masaüstü: sabit yan menü */}
      <aside className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-200 md:flex ${collapsed ? "w-16" : "w-64"}`}>
        <div className={`flex h-14 items-center border-b border-sidebar-border ${collapsed ? "justify-center" : "px-4"}`}>
          <Logo compact={collapsed} />
        </div>
        {panel(collapsed)}
      </aside>
    </>
  );
}
