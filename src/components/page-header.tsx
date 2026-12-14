export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

const NOTICE = {
  info: ["border-border bg-card text-foreground", "bg-sky-500"],
  warn: ["border-amber-200 bg-amber-50/70 text-amber-950", "bg-amber-500"],
  error: ["border-red-200 bg-red-50/70 text-red-950", "bg-red-500"],
  ok: ["border-emerald-200 bg-emerald-50/70 text-emerald-950", "bg-emerald-500"],
} as const;

export function Notice({ tone = "info", children }: { tone?: keyof typeof NOTICE; children: React.ReactNode }) {
  const [box, dot] = NOTICE[tone];
  return (
    <div className={`mb-4 flex items-start gap-3 rounded-lg border px-4 py-3 text-sm ${box}`} role={tone === "error" ? "alert" : undefined}>
      <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${dot}`} aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
