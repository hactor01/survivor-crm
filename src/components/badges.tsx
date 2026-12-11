const SYNC: Record<string, [string, string]> = {
  NOT_SYNCED: ["Paraşüt'e gönderilmedi", "bg-zinc-100 text-zinc-700"],
  PENDING: ["Senkron bekliyor", "bg-amber-100 text-amber-800"],
  SYNCED: ["Paraşüt ile eşleşik", "bg-emerald-100 text-emerald-800"],
  ERROR: ["Senkron hatası", "bg-red-100 text-red-800"],
};

export function SyncBadge({ status }: { status: string }) {
  const [label, cls] = SYNC[status] ?? [status, "bg-zinc-100"];
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ring-current/10 ${cls}`}>{label}</span>;
}

export function Badge({ children, tone = "zinc" }: { children: React.ReactNode; tone?: "zinc" | "green" | "amber" | "red" }) {
  const cls = {
    zinc: "bg-zinc-100 text-zinc-700",
    green: "bg-emerald-100 text-emerald-800",
    amber: "bg-amber-100 text-amber-800",
    red: "bg-red-100 text-red-800",
  }[tone];
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ring-current/10 ${cls}`}>{children}</span>;
}
