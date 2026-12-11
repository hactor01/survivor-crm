"use client";

import { useActionState, useEffect, useRef } from "react";
import { saveContactPerson, type FormState } from "./actions";

type Person = { id: string; name: string; title: string | null; email: string | null; phone: string | null; notes: string | null; isPrimary: boolean };

export function ContactPersonForm({ customerId, person, onDone }: { customerId: string; person?: Person; onDone?: () => void }) {
  const [state, action, pending] = useActionState<FormState, FormData>(
    saveContactPerson.bind(null, customerId, person?.id ?? null),
    {},
  );
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) {
      if (!person) ref.current?.reset();
      onDone?.();
    }
  }, [state, person, onDone]);
  const err = (k: string) => state.fieldErrors?.[k]?.[0];
  return (
    <form ref={ref} action={action} className="grid gap-3 md:grid-cols-5">
      <div className="md:col-span-1">
        <input className="input" name="name" placeholder="Ad soyad" defaultValue={person?.name ?? ""} required />
        {err("name") && <p className="mt-1 text-xs text-red-600">{err("name")}</p>}
      </div>
      <input className="input" name="title" placeholder="Görevi" defaultValue={person?.title ?? ""} />
      <div>
        <input className="input" name="email" type="email" placeholder="E-posta" defaultValue={person?.email ?? ""} />
        {err("email") && <p className="mt-1 text-xs text-red-600">{err("email")}</p>}
      </div>
      <input className="input" name="phone" placeholder="Telefon" defaultValue={person?.phone ?? ""} />
      <div className="flex items-center gap-3">
        <label className="flex items-center gap-1 text-xs">
          <input type="checkbox" name="isPrimary" defaultChecked={person?.isPrimary ?? false} /> Birincil
        </label>
        <button className="btn-secondary" disabled={pending}>{person ? "Güncelle" : "Ekle"}</button>
      </div>
      {state.error && <p className="text-sm text-red-600 md:col-span-5">{state.error}</p>}
    </form>
  );
}
