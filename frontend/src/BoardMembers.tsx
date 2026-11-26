import type { FormEvent } from "react";
import type { Member } from "./types";

type Props = {
  members: Member[];
  isOwner: boolean;
  busy: boolean;
  add: (email: string) => Promise<boolean>;
  remove: (id: number) => void;
};

export function BoardMembers({ members, isOwner, busy, add, remove }: Props) {
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const email = String(new FormData(form).get("email")).trim();
    if (await add(email)) form.reset();
  }

  return (
    <section className="members-panel" aria-labelledby="members-heading">
      <h2 id="members-heading">Boardmitglieder</h2>
      {isOwner && <form className="member-form" onSubmit={submit}>
        <label>E-Mail-Adresse<input name="email" type="email" required /></label>
        <button className="button primary" disabled={busy}>Hinzufügen</button>
      </form>}
      <ul className="member-list">
        {members.map((member) => <li key={member.user_id}>
          <span className="avatar" aria-hidden="true">{member.email.charAt(0).toUpperCase()}</span>
          <div className="member-info"><strong>{member.email}</strong><small>{member.role === "owner" ? "Inhaber" : "Mitglied"}</small></div>
          {isOwner && member.role === "member" &&
            <button className="button danger" disabled={busy} aria-label={`${member.email} entfernen`}
              onClick={() => remove(member.user_id)}>Entfernen</button>}
        </li>)}
      </ul>
    </section>
  );
}
