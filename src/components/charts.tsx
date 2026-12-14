/**
 * Bağımlılıksız, sunucuda çizilen basit grafikler.
 * Tek seri: tek renk (mavi), lejant yok; değerler metin renginde. Üzerine gelince ipucu gösterir.
 */

const SERIES = "var(--chart-1)";

export type BarDatum = { label: string; value: number; tip: string };

/** Dikey çubuk grafik (ör. aylara göre tutar). En yüksek ve son çubuk etiketlenir. */
export function ColumnChart({ data, format, height = 180 }: { data: BarDatum[]; format: (v: number) => string; height?: number }) {
  const max = Math.max(0, ...data.map((d) => d.value));
  const maxIdx = data.findIndex((d) => d.value === max);
  return (
    <figure>
      <div className="relative" style={{ height }}>
        {/* yatay kılavuz çizgileri */}
        {[0, 0.5, 1].map((f) => (
          <div key={f} className="absolute inset-x-0 border-t border-border/70" style={{ bottom: `${f * 100}%` }} />
        ))}
        <div className="absolute inset-0 flex items-end gap-2 sm:gap-3">
          {data.map((d, i) => {
            const pct = max > 0 ? (d.value / max) * 100 : 0;
            const showLabel = d.value > 0 && (i === maxIdx || i === data.length - 1);
            return (
              <div key={d.label} className="group relative flex h-full flex-1 flex-col justify-end" tabIndex={0} aria-label={d.tip}>
                {showLabel && <span className="mb-1 truncate text-center text-[11px] font-medium text-muted-foreground">{format(d.value)}</span>}
                <div
                  className="mx-auto w-full max-w-12 rounded-t-sm transition-opacity group-hover:opacity-80"
                  style={{ height: `${Math.max(pct, d.value > 0 ? 2 : 0)}%`, background: SERIES }}
                />
                <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-primary px-2 py-1 text-xs text-white shadow-lg group-hover:block group-focus:block">
                  {d.tip}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="mt-2 flex gap-2 border-t border-border pt-2 sm:gap-3">
        {data.map((d) => (
          <span key={d.label} className="flex-1 truncate text-center text-xs text-muted-foreground">{d.label}</span>
        ))}
      </div>
    </figure>
  );
}

/** Yatay çubuklar (ör. teklif durumları). Her çubuğun adı ve değeri yazılıdır. */
export function BarList({ data }: { data: (BarDatum & { href?: string })[] }) {
  const max = Math.max(0, ...data.map((d) => d.value));
  return (
    <ul className="space-y-3">
      {data.map((d) => {
        const inner = (
          <>
            <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
              <span className="text-foreground">{d.label}</span>
              <span className="font-semibold tabular-nums text-foreground">{d.value}</span>
            </div>
            <div className="h-2 rounded-full bg-muted">
              <div className="h-2 rounded-full" style={{ width: `${max ? Math.max((d.value / max) * 100, d.value ? 3 : 0) : 0}%`, background: SERIES }} />
            </div>
          </>
        );
        return (
          <li key={d.label} title={d.tip}>
            {d.href ? <a href={d.href} className="block rounded-md hover:opacity-80">{inner}</a> : inner}
          </li>
        );
      })}
    </ul>
  );
}
