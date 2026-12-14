"use client";

import { useState } from "react";
import { ConfirmSubmit } from "@/components/submit-button";
import { deleteContactPersonAction } from "../actions";
import { ContactPersonForm } from "../contact-person-form";

type Person = {
  id: string;
  name: string;
  title: string | null;
  email: string | null;
  phone: string | null;
  notes: string | null;
  isPrimary: boolean;
  parasutContactPersonId: string | null;
};

export function ContactPersonRow({ customerId, person, canEdit }: { customerId: string; person: Person; canEdit: boolean }) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <li className="py-3">
        <ContactPersonForm customerId={customerId} person={person} onDone={() => setEditing(false)} />
        <button className="mt-2 text-xs text-muted-foreground hover:underline" onClick={() => setEditing(false)}>Vazgeç</button>
      </li>
    );
  }
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
      <div>
        <span className="font-medium">{person.name}</span>
        {person.isPrimary && <span className="ml-2 rounded bg-muted px-1.5 text-xs">Birincil</span>}
        {person.title && <span className="ml-2 text-muted-foreground">{person.title}</span>}
        <div className="text-muted-foreground">{[person.email, person.phone].filter(Boolean).join(" · ") || "—"}</div>
      </div>
      {canEdit && (
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={() => setEditing(true)}>Düzenle</button>
          <form action={deleteContactPersonAction.bind(null, customerId, person.id)}>
            <ConfirmSubmit
              message={
                person.parasutContactPersonId
                  ? "Kişi yalnızca CRM'den kaldırılacak. Paraşüt'teki kayıt silinmez. Devam edilsin mi?"
                  : "Kişi CRM'den kaldırılsın mı?"
              }
            >
              Kaldır
            </ConfirmSubmit>
          </form>
        </div>
      )}
    </li>
  );
}
