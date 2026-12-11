"use client";
import { useActionState } from "react";
import { checkConnectionAction, type CheckState } from "../actions";

export function CheckConnection() {
  const [state, action, pending] = useActionState<CheckState>(checkConnectionAction, {});
  return (
    <form action={action}>
      <button className="btn-secondary" disabled={pending}>{pending ? "Kontrol ediliyor…" : "Bağlantıyı test et"}</button>
      {state.ok && <p className="mt-2 text-sm text-emerald-700">{state.ok}</p>}
      {state.error && <p className="mt-2 text-sm text-red-700">{state.error}</p>}
    </form>
  );
}
