/** Durum rozetleri: beyaz zemin, ince kenarlık, renkli nokta (renk yalnızca anlam taşır). */
const DOT = {
  zinc: "bg-zinc-400",
  green: "bg-emerald-500",
  amber: "bg-amber-500",
  red: "bg-red-500",
} as const;
type Tone = keyof typeof DOT;

const SYNC: Record<string, [string, Tone]> = {
  NOT_SYNCED: ["Paraşüt'e gönderilmedi", "zinc"],
  PENDING: ["Senkron bekliyor", "amber"],
  SYNCED: ["Paraşüt ile eşleşik", "green"],
  ERROR: ["Senkron hatası", "red"],
};

export function Badge({ children, tone = "zinc" }: { children: React.ReactNode; tone?: Tone }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-border bg-card px-2 py-0.5 text-xs font-medium text-foreground">
      <span className={`h-1.5 w-1.5 rounded-full ${DOT[tone]}`} aria-hidden />
      {children}
    </span>
  );
}

export function SyncBadge({ status }: { status: string }) {
  const [label, tone] = SYNC[status] ?? [status, "zinc"];
  return <Badge tone={tone}>{label}</Badge>;
}
