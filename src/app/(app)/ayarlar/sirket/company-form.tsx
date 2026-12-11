"use client";
import { useActionState } from "react";
import { Notice } from "@/components/page-header";
import type { CompanyInfo } from "@/lib/company";
import { saveCompanyAction, type CompanyState } from "./actions";

const FIELDS: [keyof CompanyInfo, string][] = [
  ["name", "Şirket unvanı"],
  ["taxOffice", "Vergi dairesi"],
  ["taxNumber", "VKN"],
  ["phone", "Telefon"],
  ["email", "E-posta"],
  ["web", "Web"],
  ["bankName", "Banka"],
  ["iban", "IBAN"],
];

export function CompanyForm({ initial }: { initial: CompanyInfo }) {
  const [state, action, pending] = useActionState<CompanyState, FormData>(saveCompanyAction, {});
  return (
    <form action={action} className="card grid gap-4 md:grid-cols-2">
      {(state.ok || state.error) && <div className="md:col-span-2"><Notice tone={state.error ? "error" : "ok"}>{state.error ?? state.ok}</Notice></div>}
      {FIELDS.map(([k, label]) => (
        <div key={k}>
          <label className="label" htmlFor={k}>{label}</label>
          <input id={k} name={k} className="input" defaultValue={String(initial[k] ?? "")} required={k === "name"} />
        </div>
      ))}
      <div className="md:col-span-2">
        <label className="label" htmlFor="address">Adres</label>
        <textarea id="address" name="address" className="input" defaultValue={initial.address} />
      </div>
      <div className="md:col-span-2">
        <label className="label" htmlFor="quoteDefaultNotes">Yeni tekliflerde varsayılan koşullar</label>
        <textarea id="quoteDefaultNotes" name="quoteDefaultNotes" className="input min-h-24" defaultValue={initial.quoteDefaultNotes} placeholder="Ödeme: fatura tarihinden itibaren 30 gün. Fiyatlara KDV dahil değildir…" />
      </div>
      <div className="md:col-span-2">
        <label className="label" htmlFor="quoteFooter">PDF alt bilgisi</label>
        <input id="quoteFooter" name="quoteFooter" className="input" defaultValue={initial.quoteFooter} />
      </div>
      <div className="md:col-span-2 flex flex-wrap items-center gap-3">
        <div>
          <label className="label" htmlFor="logo">Logo (PNG/JPG, en fazla 500 KB)</label>
          <input id="logo" name="logo" type="file" accept="image/png,image/jpeg" className="text-sm" />
        </div>
        {initial.logo && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`data:${initial.logo.mime};base64,${initial.logo.base64}`} alt="Logo" className="h-12" />
            <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="removeLogo" /> Logoyu kaldır</label>
          </>
        )}
      </div>
      <div><button className="btn" disabled={pending}>{pending ? "Kaydediliyor…" : "Kaydet"}</button></div>
    </form>
  );
}
