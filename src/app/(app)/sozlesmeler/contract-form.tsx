"use client";

import { useActionState, useState } from "react";
import { Notice } from "@/components/page-header";
import { saveContractAction, type ContractFormState } from "./actions";

export type ContractFormOptions = {
  types: { id: string; name: string; counterparty: "CUSTOMER" | "EMPLOYEE"; isHr: boolean }[];
  templates: { id: string; typeId: string; name: string; version: number }[];
  customers: { id: string; title: string }[];
  employees: { id: string; name: string }[] | null; // null: İK yetkisi yok
  quotes: { id: string; customerId: string; number: string; title: string }[];
  owners: { id: string; name: string }[] | null;
};

export type ContractFormValue = {
  typeId: string;
  templateId: string;
  counterparty: "CUSTOMER" | "EMPLOYEE";
  customerId: string;
  employeeId: string;
  quoteId: string;
  title: string;
  startDate: string;
  endDate: string;
  autoRenew: boolean;
  noticeDays: string;
  amount: string;
  currency: string;
  vatRate: string;
  billingPeriod: string;
  ownerId: string;
  body?: string;
};

export function ContractForm({ contractId, initial, options }: { contractId: string | null; initial: ContractFormValue; options: ContractFormOptions }) {
  const [v, setV] = useState(initial);
  const [state, action, pending] = useActionState<ContractFormState, FormData>(saveContractAction.bind(null, contractId), {});
  const set = <K extends keyof ContractFormValue>(k: K, val: ContractFormValue[K]) => setV((s) => ({ ...s, [k]: val }));
  const type = options.types.find((t) => t.id === v.typeId);
  const templates = options.templates.filter((t) => t.typeId === v.typeId);
  const quotes = options.quotes.filter((q) => q.customerId === v.customerId);
  const err = (k: string) => state.fieldErrors?.[k] && <p className="mt-1 text-xs text-red-700">{state.fieldErrors[k]}</p>;

  return (
    <form action={action} className="space-y-4">
      {state.error && <Notice tone="error">{state.error}</Notice>}
      <section className="card grid gap-4 md:grid-cols-2">
        <div>
          <label className="label" htmlFor="typeId">Sözleşme türü</label>
          <select
            id="typeId"
            name="typeId"
            className="input"
            value={v.typeId}
            disabled={!!contractId}
            onChange={(e) => {
              const t = options.types.find((x) => x.id === e.target.value);
              setV((s) => ({
                ...s,
                typeId: e.target.value,
                templateId: options.templates.find((x) => x.typeId === e.target.value)?.id ?? "",
                counterparty: t?.isHr ? "EMPLOYEE" : t?.counterparty ?? s.counterparty,
              }));
            }}
            required
          >
            <option value="">Seçin</option>
            {options.types.filter((t) => !t.isHr || options.employees).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          {contractId && <input type="hidden" name="typeId" value={v.typeId} />}
          {err("typeId")}
        </div>
        {!contractId ? (
          <div>
            <label className="label" htmlFor="templateId">Şablon</label>
            <select id="templateId" name="templateId" className="input" value={v.templateId} onChange={(e) => set("templateId", e.target.value)}>
              <option value="">Şablonsuz (metni sonra yazarım)</option>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name} (s{t.version})</option>)}
            </select>
          </div>
        ) : (
          <input type="hidden" name="templateId" value={v.templateId} />
        )}
        <div className="md:col-span-2">
          <label className="label" htmlFor="title">Başlık</label>
          <input id="title" name="title" className="input" value={v.title} onChange={(e) => set("title", e.target.value)} required />
          {err("title")}
        </div>
        <div>
          <span className="label">Karşı taraf</span>
          <div className="flex gap-4 text-sm">
            <label className="flex items-center gap-1">
              <input type="radio" name="counterparty" value="CUSTOMER" checked={v.counterparty === "CUSTOMER"} disabled={type?.isHr} onChange={() => set("counterparty", "CUSTOMER")} /> Müşteri
            </label>
            {options.employees && (
              <label className="flex items-center gap-1">
                <input type="radio" name="counterparty" value="EMPLOYEE" checked={v.counterparty === "EMPLOYEE"} onChange={() => set("counterparty", "EMPLOYEE")} /> Çalışan
              </label>
            )}
          </div>
          {type?.isHr && <input type="hidden" name="counterparty" value="EMPLOYEE" />}
        </div>
        {v.counterparty === "CUSTOMER" ? (
          <div>
            <label className="label" htmlFor="customerId">Müşteri</label>
            <select id="customerId" name="customerId" className="input" value={v.customerId} onChange={(e) => setV((s) => ({ ...s, customerId: e.target.value, quoteId: "" }))}>
              <option value="">Seçin</option>
              {options.customers.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
            {err("customerId")}
          </div>
        ) : (
          <div>
            <label className="label" htmlFor="employeeId">Çalışan</label>
            <select id="employeeId" name="employeeId" className="input" value={v.employeeId} onChange={(e) => set("employeeId", e.target.value)}>
              <option value="">Seçin</option>
              {options.employees?.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
            {err("employeeId")}
          </div>
        )}
        {v.counterparty === "CUSTOMER" && quotes.length > 0 && (
          <div>
            <label className="label" htmlFor="quoteId">İlgili teklif (isteğe bağlı)</label>
            <select id="quoteId" name="quoteId" className="input" value={v.quoteId} onChange={(e) => set("quoteId", e.target.value)}>
              <option value="">—</option>
              {quotes.map((q) => <option key={q.id} value={q.id}>{q.number} · {q.title}</option>)}
            </select>
          </div>
        )}
        {options.owners && (
          <div>
            <label className="label" htmlFor="ownerId">Sorumlu</label>
            <select id="ownerId" name="ownerId" className="input" value={v.ownerId} onChange={(e) => set("ownerId", e.target.value)}>
              <option value="">Ben</option>
              {options.owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </div>
        )}
      </section>

      <section className="card grid gap-4 md:grid-cols-4">
        <div>
          <label className="label" htmlFor="startDate">Başlangıç</label>
          <input id="startDate" name="startDate" type="date" className="input" value={v.startDate} onChange={(e) => set("startDate", e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="endDate">Bitiş</label>
          <input id="endDate" name="endDate" type="date" className="input" value={v.endDate} onChange={(e) => set("endDate", e.target.value)} />
          {err("endDate")}
        </div>
        <div>
          <label className="label" htmlFor="noticeDays">Bitişten kaç gün önce uyar</label>
          <input id="noticeDays" name="noticeDays" type="number" min={0} max={365} className="input" value={v.noticeDays} onChange={(e) => set("noticeDays", e.target.value)} />
        </div>
        <label className="flex items-end gap-2 pb-2 text-sm">
          <input type="checkbox" name="autoRenew" checked={v.autoRenew} onChange={(e) => set("autoRenew", e.target.checked)} /> Otomatik yenilenir
        </label>
        <div>
          <label className="label" htmlFor="billingPeriod">Ödeme planı</label>
          <select id="billingPeriod" name="billingPeriod" className="input" value={v.billingPeriod} onChange={(e) => set("billingPeriod", e.target.value)}>
            <option value="NONE">Ödeme yok</option>
            <option value="ONE_TIME">Tek seferlik</option>
            <option value="MONTHLY">Aylık</option>
            <option value="QUARTERLY">3 aylık</option>
            <option value="YEARLY">Yıllık</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="amount">Dönem tutarı (KDV hariç)</label>
          <input id="amount" name="amount" inputMode="decimal" className="input" value={v.amount} onChange={(e) => set("amount", e.target.value)} />
          {err("amount")}
        </div>
        <div>
          <label className="label" htmlFor="currency">Para birimi</label>
          <select id="currency" name="currency" className="input" value={v.currency} onChange={(e) => set("currency", e.target.value)}>
            <option value="TRL">TL</option><option value="USD">USD</option><option value="EUR">EUR</option><option value="GBP">GBP</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="vatRate">KDV %</label>
          <select id="vatRate" name="vatRate" className="input" value={v.vatRate} onChange={(e) => set("vatRate", e.target.value)}>
            {["0", "1", "10", "20"].map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </div>
      </section>

      {contractId && (
        <section className="card">
          <label className="label" htmlFor="body">Sözleşme metni</label>
          <textarea id="body" name="body" className="input min-h-[28rem] font-mono text-xs" value={v.body ?? ""} onChange={(e) => set("body", e.target.value)} />
          <p className="mt-1 text-xs text-muted-foreground">[eksik: …] ile işaretli yerler doldurulmadan sözleşme imzaya gönderilemez.</p>
        </section>
      )}

      <div className="flex gap-2">
        <button className="btn" disabled={pending}>{pending ? "Kaydediliyor…" : "Kaydet"}</button>
        <a className="btn-secondary" href={contractId ? `/sozlesmeler/${contractId}` : "/sozlesmeler"}>Vazgeç</a>
      </div>
    </form>
  );
}
