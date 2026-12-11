"use client";
import { useActionState } from "react";
import { Notice } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { createUserAction, type UserFormState } from "../actions";

export function NewUserForm({ roles, minLength }: { roles: { id: string; name: string }[]; minLength: number }) {
  const [state, action] = useActionState<UserFormState, FormData>(createUserAction, {});
  return (
    <form action={action} className="grid gap-3 md:grid-cols-5 md:items-end">
      <div>
        <label className="label" htmlFor="nu-name">Ad soyad</label>
        <input id="nu-name" name="name" className="input" required />
      </div>
      <div>
        <label className="label" htmlFor="nu-email">E-posta</label>
        <input id="nu-email" name="email" type="email" className="input" required />
      </div>
      <div>
        <label className="label" htmlFor="nu-role">Rol</label>
        <select id="nu-role" name="roleId" className="input" required>
          {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="nu-pass">İlk şifre</label>
        <input id="nu-pass" name="password" type="password" minLength={minLength} className="input" required autoComplete="new-password" />
      </div>
      <SubmitButton>Kullanıcı ekle</SubmitButton>
      {(state.error || state.ok) && (
        <div className="md:col-span-5">
          <Notice tone={state.error ? "error" : "ok"}>{state.error ?? state.ok}</Notice>
        </div>
      )}
    </form>
  );
}
