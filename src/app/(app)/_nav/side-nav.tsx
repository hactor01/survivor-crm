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

const ROW = "flex w-full items-center gap-4 border-b border-white/5 px-6 py-4 text-left text-[13px] font-semibold uppercase tracking-wide transition";

function Caret({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 10 6" className={`ml-auto h-2 w-2.5 shrink-0 fill-current opacity-60 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden>
      <path d="M0 0h10L5 6z" />
    </svg>
  );
}

export function SideNav({ main, bottom, userLine, logout }: { main: NavEntry[]; bottom: NavEntry[]; userLine: string; logout: () => Promise<void> }) {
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

  const renderEntry = (e: NavEntry) => {
    const active = entryActive(pathname, e);
    const tone = active ? "bg-white/[0.06] text-white" : "text-zinc-400 hover:bg-white/[0.04] hover:text-white";
    const bar = active ? <span className="absolute inset-y-0 left-0 w-1 bg-indigo-500" aria-hidden /> : null;
    if (!e.children) {
      return (
        <li key={e.key} className="relative">
          {bar}
          <Link href={e.href!} title={collapsed ? e.label : undefined} aria-current={active ? "page" : undefined} className={`${ROW} ${tone} ${collapsed ? "md:justify-center md:px-0" : ""}`}>
            <Icon name={e.icon} className="h-6 w-6" />
            <span className={collapsed ? "md:hidden" : ""}>{e.label}</span>
          </Link>
        </li>
      );
    }
    const open = openKeys.includes(e.key) && !collapsed;
    return (
      <li key={e.key} className="relative">
        {bar}
        <button type="button" onClick={() => toggleGroup(e.key)} title={collapsed ? e.label : undefined} aria-expanded={open} className={`${ROW} ${tone} ${collapsed ? "md:justify-center md:px-0" : ""}`}>
          <Icon name={e.icon} className="h-6 w-6" />
          <span className={collapsed ? "md:hidden" : ""}>{e.label}</span>
          <span className={collapsed ? "md:hidden" : "ml-auto"}>
            <Caret open={open} />
          </span>
        </button>
        {open && (
          <ul className="border-b border-white/5 bg-black/20 py-1">
            {e.children.map((c) => {
              const a = isActive(pathname, c.href);
              return (
                <li key={c.href}>
                  <Link
                    href={c.href}
                    aria-current={a ? "page" : undefined}
                    className={`flex items-center gap-3 py-2.5 pl-14 pr-5 text-sm transition ${a ? "font-semibold text-white" : "text-zinc-400 hover:text-white"}`}
                  >
                    {c.icon ? (
                      <Icon name={c.icon} className={`h-4 w-4 ${a ? "text-indigo-300" : "text-zinc-500"}`} />
                    ) : (
                      <span className={`h-1.5 w-1.5 rounded-full ${a ? "bg-indigo-400" : "bg-zinc-600"}`} aria-hidden />
                    )}
                    <span className="truncate">{c.label}</span>
                    {c.soon && <span className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" title="Yakında" aria-label="Yakında" />}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </li>
    );
  };

  return (
    <aside
      className={`sticky top-0 z-20 flex flex-col bg-[#2b2d33] text-zinc-300 md:h-screen md:shrink-0 md:transition-[width] ${collapsed ? "md:w-20" : "md:w-72"}`}
    >
      {/* Logo */}
      <div className={`flex items-center justify-between gap-3 border-b border-white/5 px-5 py-4 md:py-6 ${collapsed ? "md:justify-center md:px-0" : ""}`}>
        <Link href="/" className="flex min-w-0 items-center gap-3" title="Survivor CRM">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-sky-400 text-base font-black text-white shadow-lg shadow-black/30">S</span>
          <span className={`min-w-0 ${collapsed ? "md:hidden" : ""}`}>
            <span className="block text-base font-bold tracking-tight text-white">Survivor CRM</span>
            <span className="block truncate text-xs text-zinc-400">{userLine}</span>
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen((o) => !o)}
          className="flex items-center gap-2 rounded-lg bg-white/10 px-3 py-2 text-sm text-white md:hidden"
          aria-expanded={mobileOpen}
        >
          <span className="max-w-32 truncate">{current?.label ?? "Menü"}</span>
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
            <path d={mobileOpen ? "M6 6l12 12M18 6 6 18" : "M4 7h16M4 12h16M4 17h16"} />
          </svg>
        </button>
      </div>

      <nav className={`${mobileOpen ? "flex" : "hidden"} max-h-[80vh] flex-1 flex-col overflow-y-auto md:flex md:max-h-none`}>
        <ul>{main.map(renderEntry)}</ul>
        <ul className="mt-auto border-t border-white/5">
          {bottom.map(renderEntry)}
          <li className="hidden md:block">
            <button type="button" onClick={toggleCollapsed} className={`${ROW} text-zinc-400 hover:bg-white/[0.04] hover:text-white ${collapsed ? "md:justify-center md:px-0" : ""}`} title={collapsed ? "Menüyü göster" : undefined}>
              <Icon name={collapsed ? "chevronsRight" : "chevronsLeft"} className="h-6 w-6" />
              <span className={collapsed ? "md:hidden" : ""}>Menüyü sakla</span>
            </button>
          </li>
          <li>
            <form action={logout}>
              <button className={`${ROW} border-b-0 text-zinc-400 hover:bg-white/[0.04] hover:text-white ${collapsed ? "md:justify-center md:px-0" : ""}`} title={collapsed ? "Çıkış" : undefined}>
                <Icon name="logout" className="h-6 w-6" />
                <span className={collapsed ? "md:hidden" : ""}>Çıkış</span>
              </button>
            </form>
          </li>
        </ul>
      </nav>
    </aside>
  );
}
