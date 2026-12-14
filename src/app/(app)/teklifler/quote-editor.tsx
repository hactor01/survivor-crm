"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import { Notice } from "@/components/page-header";
import { calcTotals } from "@/lib/quotes/calc";
import { exchangeRateAction, saveQuoteAction, type QuoteFormState } from "./actions";

export type EditorProduct = { id: string; code: string | null; name: string; unit: string | null; vatRate: number; listPrice: number | null; currency: string };
export type EditorItem = {
  productId: string | null;
  description: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  discountType: "PERCENT" | "AMOUNT" | "";
  discountValue: string;
  vatRate: string;
};
export type EditorValue = {
  customerId: string;
  title: string;
  issueDate: string;
  validUntil: string;
  currency: string;
  exchangeRate: string;
  exchangeRateSource: "parasut" | "manual" | "";
  notes: string;
  internalNotes: string;
  ownerId: string;
  items: EditorItem[];
};

const CUR_SYMBOL: Record<string, string> = { TRL: "TRY", USD: "USD", EUR: "EUR", GBP: "GBP" };
const emptyItem = (): EditorItem => ({ productId: null, description: "", quantity: "1", unit: "Adet", unitPrice: "", discountType: "", discountValue: "", vatRate: "20" });
const toNum = (s: string) => {
  const n = Number(String(s).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

export function QuoteEditor({
  quoteId,
  initial,
  customers,
  products,
  owners,
}: {
  quoteId: string | null;
  initial: EditorValue;
  customers: { id: string; title: string }[];
  products: EditorProduct[];
  owners: { id: string; name: string }[] | null;
}) {
  const [v, setV] = useState<EditorValue>(initial.items.length ? initial : { ...initial, items: [emptyItem()] });
  const [state, action, pending] = useActionState<QuoteFormState, FormData>(saveQuoteAction.bind(null, quoteId), {});
  const [rateMsg, setRateMsg] = useState<string | null>(null);
  const [ratePending, startRate] = useTransition();

  const set = <K extends keyof EditorValue>(k: K, val: EditorValue[K]) => setV((s) => ({ ...s, [k]: val }));
  const setItem = (idx: number, patch: Partial<EditorItem>) =>
    setV((s) => ({ ...s, items: s.items.map((it, i) => (i === idx ? { ...it, ...patch } : it)) }));
  const move = (idx: number, dir: -1 | 1) =>
    setV((s) => {
      const items = [...s.items];
      const j = idx + dir;
      if (j < 0 || j >= items.length) return s;
      [items[idx], items[j]] = [items[j], items[idx]];
      return { ...s, items };
    });

  const totals = useMemo(
    () =>
      calcTotals(
        v.items.map((i) => ({
          quantity: toNum(i.quantity),
          unitPrice: toNum(i.unitPrice),
          vatRate: toNum(i.vatRate),
          discountType: i.discountType || null,
          discountValue: i.discountValue ? toNum(i.discountValue) : null,
        })),
      ),
    [v.items],
  );
  const money = (n: number) => new Intl.NumberFormat("tr-TR", { style: "currency", currency: CUR_SYMBOL[v.currency] ?? "TRY" }).format(n);

  const payload = JSON.stringify({
    ...v,
    validUntil: v.validUntil || null,
    exchangeRate: v.currency === "TRL" || !v.exchangeRate ? null : toNum(v.exchangeRate),
    exchangeRateSource: v.exchangeRateSource || null,
    ownerId: v.ownerId || null,
    items: v.items.map((i) => ({
      productId: i.productId,
      description: i.description,
      quantity: toNum(i.quantity),
      unit: i.unit,
      unitPrice: toNum(i.unitPrice),
      discountType: i.discountType || null,
      discountValue: i.discountValue ? toNum(i.discountValue) : null,
      vatRate: toNum(i.vatRate),
    })),
  });

  const pickProduct = (idx: number, productId: string) => {
    const p = products.find((x) => x.id === productId);
    if (!p) return setItem(idx, { productId: null });
    setItem(idx, {
      productId: p.id,
      description: p.name,
      unit: p.unit ?? "Adet",
      vatRate: String(p.vatRate),
      unitPrice: p.listPrice != null && p.currency === v.currency ? String(p.listPrice) : "",
    });
    if (p.listPrice != null && p.currency !== v.currency) {
      setRateMsg(`"${p.name}" ürününün liste fiyatı ${p.currency} cinsinden (${p.listPrice}); teklif ${v.currency} olduğu için fiyatı elle girin.`);
    }
  };

  const getRate = () =>
    startRate(async () => {
      setRateMsg(null);
      const r = await exchangeRateAction(v.currency, v.issueDate);
      if (r.rate) setV((s) => ({ ...s, exchangeRate: String(r.rate), exchangeRateSource: "parasut" }));
      else setRateMsg(r.error ?? "Kur alınamadı.");
    });

  const err = (k: string) => state.fieldErrors?.[k];

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="payload" value={payload} />
      {state.error && <Notice tone="error">{state.error}</Notice>}

      <section className="card grid gap-4 md:grid-cols-2">
        <div className="md:col-span-2">
          <label className="label" htmlFor="title">Teklif başlığı</label>
          <input id="title" className="input" value={v.title} onChange={(e) => set("title", e.target.value)} placeholder="ör. 2027 yılı sistem destek hizmeti" required />
          {err("title") && <p className="mt-1 text-xs text-red-700">{err("title")}</p>}
        </div>
        <div>
          <label className="label" htmlFor="customerId">Müşteri</label>
          <select id="customerId" className="input" value={v.customerId} onChange={(e) => set("customerId", e.target.value)} required>
            <option value="">Seçin</option>
            {customers.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
          {err("customerId") && <p className="mt-1 text-xs text-red-700">{err("customerId")}</p>}
        </div>
        {owners && (
          <div>
            <label className="label" htmlFor="ownerId">Sorumlu</label>
            <select id="ownerId" className="input" value={v.ownerId} onChange={(e) => set("ownerId", e.target.value)}>
              <option value="">Ben</option>
              {owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </div>
        )}
        <div>
          <label className="label" htmlFor="issueDate">Teklif tarihi</label>
          <input id="issueDate" type="date" className="input" value={v.issueDate} onChange={(e) => set("issueDate", e.target.value)} required />
        </div>
        <div>
          <label className="label" htmlFor="validUntil">Geçerlilik tarihi</label>
          <input id="validUntil" type="date" className="input" value={v.validUntil} onChange={(e) => set("validUntil", e.target.value)} />
          {err("validUntil") && <p className="mt-1 text-xs text-red-700">{err("validUntil")}</p>}
        </div>
        <div>
          <label className="label" htmlFor="currency">Para birimi</label>
          <select
            id="currency"
            className="input"
            value={v.currency}
            onChange={(e) => setV((s) => ({ ...s, currency: e.target.value, exchangeRate: "", exchangeRateSource: "" }))}
          >
            <option value="TRL">TL</option>
            <option value="USD">USD</option>
            <option value="EUR">EUR</option>
            <option value="GBP">GBP</option>
          </select>
        </div>
        {v.currency !== "TRL" && (
          <div>
            <label className="label" htmlFor="exchangeRate">Kur (1 {v.currency} = ? TL)</label>
            <div className="flex gap-2">
              <input
                id="exchangeRate"
                className="input"
                inputMode="decimal"
                value={v.exchangeRate}
                onChange={(e) => setV((s) => ({ ...s, exchangeRate: e.target.value, exchangeRateSource: "manual" }))}
              />
              <button type="button" className="btn-secondary whitespace-nowrap" onClick={getRate} disabled={ratePending}>
                {ratePending ? "…" : "Paraşüt'ten al"}
              </button>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{v.exchangeRateSource === "parasut" ? "TCMB döviz satış kuru (Paraşüt)" : "Elle girildi"}</p>
            {err("exchangeRate") && <p className="mt-1 text-xs text-red-700">{err("exchangeRate")}</p>}
          </div>
        )}
      </section>
      {rateMsg && <Notice tone="warn">{rateMsg}</Notice>}

      <section className="card space-y-3 p-0 md:p-0">
        <h2 className="px-4 pt-4 font-semibold">Kalemler</h2>
        <div className="space-y-3 px-4">
          {v.items.map((it, idx) => {
            const r = totals.items[idx];
            return (
              <div key={idx} className="rounded-md border border-border p-3">
                <div className="grid gap-2 md:grid-cols-12">
                  <div className="md:col-span-4">
                    <label className="label">Ürün (isteğe bağlı)</label>
                    <select className="input" value={it.productId ?? ""} onChange={(e) => pickProduct(idx, e.target.value)}>
                      <option value="">Serbest kalem</option>
                      {products.map((p) => <option key={p.id} value={p.id}>{p.code ? `${p.code} · ` : ""}{p.name}</option>)}
                    </select>
                  </div>
                  <div className="md:col-span-8">
                    <label className="label">Açıklama</label>
                    <input className="input" value={it.description} onChange={(e) => setItem(idx, { description: e.target.value })} required />
                    {err(`items.${idx}.description`) && <p className="mt-1 text-xs text-red-700">{err(`items.${idx}.description`)}</p>}
                  </div>
                  <div className="md:col-span-2">
                    <label className="label">Miktar</label>
                    <input className="input" inputMode="decimal" value={it.quantity} onChange={(e) => setItem(idx, { quantity: e.target.value })} />
                  </div>
                  <div className="md:col-span-2">
                    <label className="label">Birim</label>
                    <input className="input" value={it.unit} onChange={(e) => setItem(idx, { unit: e.target.value })} />
                  </div>
                  <div className="md:col-span-2">
                    <label className="label">Birim fiyat</label>
                    <input className="input" inputMode="decimal" value={it.unitPrice} onChange={(e) => setItem(idx, { unitPrice: e.target.value })} />
                  </div>
                  <div className="md:col-span-2">
                    <label className="label">İskonto</label>
                    <div className="flex gap-1">
                      <select className="input w-16 px-1" value={it.discountType} onChange={(e) => setItem(idx, { discountType: e.target.value as EditorItem["discountType"] })}>
                        <option value="">—</option>
                        <option value="PERCENT">%</option>
                        <option value="AMOUNT">Tutar</option>
                      </select>
                      <input className="input" inputMode="decimal" value={it.discountValue} disabled={!it.discountType} onChange={(e) => setItem(idx, { discountValue: e.target.value })} />
                    </div>
                  </div>
                  <div className="md:col-span-1">
                    <label className="label">KDV %</label>
                    <select className="input px-1" value={it.vatRate} onChange={(e) => setItem(idx, { vatRate: e.target.value })}>
                      {["0", "1", "10", "20"].map((x) => <option key={x} value={x}>{x}</option>)}
                    </select>
                  </div>
                  <div className="md:col-span-3 flex items-end justify-between gap-2">
                    <div className="text-sm">
                      <div className="text-xs text-muted-foreground">Tutar (KDV hariç)</div>
                      <div className="font-medium">{money(r?.net ?? 0)}</div>
                    </div>
                    <div className="flex gap-1">
                      <button type="button" className="btn-secondary px-2" onClick={() => move(idx, -1)} aria-label="Yukarı">↑</button>
                      <button type="button" className="btn-secondary px-2" onClick={() => move(idx, 1)} aria-label="Aşağı">↓</button>
                      <button
                        type="button"
                        className="btn-secondary px-2"
                        onClick={() => setV((s) => ({ ...s, items: s.items.length > 1 ? s.items.filter((_, i) => i !== idx) : s.items }))}
                        aria-label="Kalemi kaldır"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <div className="flex flex-wrap items-start justify-between gap-4 border-t border-border p-4">
          <button type="button" className="btn-secondary" onClick={() => setV((s) => ({ ...s, items: [...s.items, emptyItem()] }))}>
            + Kalem ekle
          </button>
          <dl className="grid min-w-64 grid-cols-2 gap-x-6 gap-y-1 text-sm">
            <dt className="text-muted-foreground">Ara toplam</dt><dd className="text-right">{money(totals.grossTotal)}</dd>
            {totals.discountTotal > 0 && (<><dt className="text-muted-foreground">İskonto</dt><dd className="text-right">−{money(totals.discountTotal)}</dd></>)}
            {totals.vatBreakdown.map((b) => (
              <span key={b.rate} className="contents"><dt className="text-muted-foreground">KDV %{b.rate}</dt><dd className="text-right">{money(b.vat)}</dd></span>
            ))}
            <dt className="font-semibold">Genel toplam</dt><dd className="text-right font-semibold">{money(totals.grandTotal)}</dd>
            {v.currency !== "TRL" && toNum(v.exchangeRate) > 0 && (
              <><dt className="text-muted-foreground">TL karşılığı</dt><dd className="text-right text-muted-foreground">{new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" }).format(totals.grandTotal * toNum(v.exchangeRate))}</dd></>
            )}
          </dl>
        </div>
      </section>

      <section className="card grid gap-4 md:grid-cols-2">
        <div>
          <label className="label" htmlFor="notes">Teklif notları ve koşullar (müşteri görür)</label>
          <textarea id="notes" className="input min-h-28" value={v.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Ödeme koşulları, teslim süresi, garanti…" />
        </div>
        <div>
          <label className="label" htmlFor="internalNotes">İç not (yalnızca CRM)</label>
          <textarea id="internalNotes" className="input min-h-28" value={v.internalNotes} onChange={(e) => set("internalNotes", e.target.value)} />
        </div>
      </section>

      <div className="flex gap-2">
        <button className="btn" disabled={pending}>{pending ? "Kaydediliyor…" : "Kaydet"}</button>
        <a className="btn-secondary" href={quoteId ? `/teklifler/${quoteId}` : "/teklifler"}>Vazgeç</a>
      </div>
    </form>
  );
}
