"use client";

import { useActionState, useState } from "react";
import { saveCustomer, type FormState } from "./actions";

type Values = {
  type: "COMPANY" | "PERSON";
  title: string;
  shortName: string | null;
  taxNumber: string | null;
  taxOffice: string | null;
  address: string | null;
  city: string | null;
  district: string | null;
  postalCode: string | null;
  country: string | null;
  isAbroad: boolean;
  email: string | null;
  phone: string | null;
  notes: string | null;
  ownerId: string | null;
  kvkkConsent: boolean;
  kvkkConsentText: string | null;
};

const EMPTY: Values = {
  type: "COMPANY",
  title: "",
  shortName: null,
  taxNumber: null,
  taxOffice: null,
  address: null,
  city: null,
  district: null,
  postalCode: null,
  country: "Türkiye",
  isAbroad: false,
  email: null,
  phone: null,
  notes: null,
  ownerId: null,
  kvkkConsent: false,
  kvkkConsentText: null,
};

const DEFAULT_CONSENT =
  "Kişisel verilerimin hizmet sunumu, teklif ve sözleşme süreçleri ile iletişim amacıyla işlenmesine açık rıza veriyorum.";

export function CustomerForm({
  id,
  initial,
  owners,
}: {
  id: string | null;
  initial?: Partial<Values>;
  owners: { id: string; name: string }[] | null;
}) {
  const v = { ...EMPTY, ...initial };
  const [state, action, pending] = useActionState<FormState, FormData>(saveCustomer.bind(null, id), {});
  const [type, setType] = useState(v.type);
  const [consent, setConsent] = useState(v.kvkkConsent);
  const err = (k: string) => state.fieldErrors?.[k]?.[0];

  const field = (name: keyof Values, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label className="label" htmlFor={name}>{label}</label>
      <input className="input" id={name} name={name} defaultValue={(v[name] as string | null) ?? ""} {...props} />
      {err(name) && <p className="mt-1 text-xs text-red-600">{err(name)}</p>}
    </div>
  );

  return (
    <form action={action} className="space-y-6">
      {state.error && <p className="rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">{state.error}</p>}

      <section className="card space-y-4">
        <h2 className="font-semibold">Firma bilgileri</h2>
        <div className="flex gap-4 text-sm">
          {(["COMPANY", "PERSON"] as const).map((t) => (
            <label key={t} className="flex items-center gap-2">
              <input type="radio" name="type" value={t} checked={type === t} onChange={() => setType(t)} />
              {t === "COMPANY" ? "Firma" : "Şahıs"}
            </label>
          ))}
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {field("title", type === "COMPANY" ? "Unvan" : "Ad soyad", { required: true })}
          {field("shortName", "Kısa ad")}
          {field("taxNumber", type === "COMPANY" ? "VKN" : "TCKN", { inputMode: "numeric" })}
          {field("taxOffice", "Vergi dairesi")}
          {field("email", "E-posta", { type: "email" })}
          {field("phone", "Telefon", { type: "tel" })}
        </div>
      </section>

      <section className="card space-y-4">
        <h2 className="font-semibold">Adres</h2>
        <div>
          <label className="label" htmlFor="address">Adres</label>
          <textarea className="input" id="address" name="address" rows={2} defaultValue={v.address ?? ""} />
        </div>
        <div className="grid gap-4 md:grid-cols-4">
          {field("city", "İl")}
          {field("district", "İlçe")}
          {field("postalCode", "Posta kodu")}
          {field("country", "Ülke")}
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="isAbroad" defaultChecked={v.isAbroad} /> Yurt dışı müşterisi
        </label>
      </section>

      <section className="card space-y-4">
        <h2 className="font-semibold">Sorumlu ve notlar</h2>
        {owners && (
          <div>
            <label className="label" htmlFor="ownerId">Sorumlu satışçı</label>
            <select className="input" id="ownerId" name="ownerId" defaultValue={v.ownerId ?? ""}>
              <option value="">Atanmadı</option>
              {owners.map((o) => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label className="label" htmlFor="notes">Notlar</label>
          <textarea className="input" id="notes" name="notes" rows={3} defaultValue={v.notes ?? ""} />
        </div>
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold">KVKK açık rıza</h2>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="kvkkConsent" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          Müşteri kişisel verilerin işlenmesine açık rıza verdi
        </label>
        {consent && (
          <div>
            <label className="label" htmlFor="kvkkConsentText">Rıza metni</label>
            <textarea className="input" id="kvkkConsentText" name="kvkkConsentText" rows={2} defaultValue={v.kvkkConsentText ?? DEFAULT_CONSENT} />
          </div>
        )}
      </section>

      <div className="flex gap-2">
        <button className="btn" disabled={pending}>{pending ? "Kaydediliyor…" : "Kaydet"}</button>
      </div>
    </form>
  );
}
