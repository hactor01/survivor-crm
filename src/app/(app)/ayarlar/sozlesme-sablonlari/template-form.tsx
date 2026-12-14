"use client";
import { useActionState, useRef } from "react";
import { Notice } from "@/components/page-header";
import { TEMPLATE_VARIABLES } from "@/lib/contracts/template";
import { saveTemplateAction, type TemplateState } from "./actions";

export function TemplateForm({
  id,
  types,
  initial,
}: {
  id: string | null;
  types: { id: string; name: string }[];
  initial: { typeId: string; name: string; body: string; active: boolean };
}) {
  const [state, action, pending] = useActionState<TemplateState, FormData>(saveTemplateAction.bind(null, id), {});
  const ref = useRef<HTMLTextAreaElement>(null);
  const insert = (k: string) => {
    const el = ref.current;
    if (!el) return;
    const s = el.selectionStart ?? el.value.length;
    el.setRangeText(`{{${k}}}`, s, el.selectionEnd ?? s, "end");
    el.focus();
  };
  return (
    <form action={action} className="grid gap-4 lg:grid-cols-4">
      <div className="space-y-4 lg:col-span-3">
        {(state.error || state.ok) && <Notice tone={state.error ? "error" : "ok"}>{state.error ?? state.ok}</Notice>}
        <div className="card grid gap-4 md:grid-cols-2">
          <div>
            <label className="label" htmlFor="typeId">Sözleşme türü</label>
            <select id="typeId" name="typeId" className="input" defaultValue={initial.typeId} required>
              <option value="">Seçin</option>
              {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="name">Şablon adı</label>
            <input id="name" name="name" className="input" defaultValue={initial.name} required />
          </div>
          {id && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="active" defaultChecked={initial.active} /> Kullanımda
              <input type="hidden" name="active" value="" />
            </label>
          )}
        </div>
        <div className="card">
          <label className="label" htmlFor="body">Şablon metni</label>
          <textarea id="body" name="body" ref={ref} className="input min-h-[32rem] font-mono text-xs" defaultValue={initial.body} required />
          <p className="mt-1 text-xs text-muted-foreground">&quot;# &quot; ile başlayan satırlar PDF&apos;te kalın başlık olur. Değişkenler sağdaki listeden eklenir.</p>
        </div>
        <button className="btn" disabled={pending}>{pending ? "Kaydediliyor…" : "Kaydet"}</button>
      </div>
      <aside className="card h-fit space-y-1 text-xs">
        <h2 className="mb-2 text-sm font-semibold">Değişkenler</h2>
        {Object.entries(TEMPLATE_VARIABLES).map(([k, label]) => (
          <button key={k} type="button" onClick={() => insert(k)} className="block w-full rounded px-2 py-1 text-left hover:bg-muted">
            <code>{`{{${k}}}`}</code>
            <div className="text-muted-foreground">{label}</div>
          </button>
        ))}
      </aside>
    </form>
  );
}
