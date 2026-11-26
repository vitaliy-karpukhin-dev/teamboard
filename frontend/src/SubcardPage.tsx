import { useEffect, useRef, useState, type FormEvent } from "react";
import { errorMessage, request } from "./api";
import { Photo } from "./CardComments";
import { PhotoUpload } from "./PhotoUpload";
import type { Card, Subcard } from "./types";

export type SubcardRoute = { boardId: number; cardId: number; subcardId: number | "new" };

export function readSubcardRoute(): SubcardRoute | null {
  const match = window.location.hash.match(/^#\/boards\/(\d+)\/cards\/(\d+)\/subcards\/(\d+|new)$/);
  return match ? { boardId: Number(match[1]), cardId: Number(match[2]),
    subcardId: match[3] === "new" ? "new" : Number(match[3]) } : null;
}

export function subcardLink(boardId: number, cardId: number, subcardId: number | "new") {
  return `#/boards/${boardId}/cards/${cardId}/subcards/${subcardId}`;
}

function SubcardForm({ item, path, api, onSaved, cancel }: {
  item: Subcard | null; path: string; api: typeof request;
  onSaved: (result: Subcard) => void; cancel: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [removePhoto, setRemovePhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    if (!String(data.get("title")).trim()) {
      setError("Bitte gib einen Titel ein.");
      return;
    }
    if (file) data.set("photo", file);
    if (removePhoto) data.set("remove_photo", "true");
    setBusy(true);
    setError("");
    try {
      const result = await api<Subcard>(path, { method: item ? "PUT" : "POST", body: data });
      onSaved(result);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return <form className="stack subcard-form" onSubmit={submit}>
    <label>Titel<input name="title" defaultValue={item?.title} required maxLength={200} autoFocus /></label>
    <label>Beschreibung<textarea name="description" rows={6} maxLength={5000} defaultValue={item?.description} /></label>
    <PhotoUpload inputRef={input} file={file} disabled={busy}
      label={item?.has_photo ? "Foto ersetzen" : "Foto hinzufügen"} onChange={(next, message) => {
        if (next) setRemovePhoto(false);
        setFile(next);
        setError(message);
      }} />
    {preview && <div className="comment-preview">
      <img className="comment-photo" src={preview} alt="Vorschau des Fotos" />
      <button type="button" className="button" onClick={() => { if (input.current) input.current.value = ""; setFile(null); }}>
        Auswahl aufheben
      </button>
    </div>}
    {item?.has_photo && !file && <label className="subcard-checkbox">
      <input type="checkbox" checked={removePhoto} onChange={(event) => setRemovePhoto(event.target.checked)} />
      Vorhandenes Foto entfernen
    </label>}
    {error && <p className="error" role="alert">{error}</p>}
    <div className="subcard-actions">
      <button type="button" className="button" disabled={busy} onClick={cancel}>Abbrechen</button>
      <button className="button primary" disabled={busy}>Speichern</button>
    </div>
  </form>;
}

export function SubcardPage({ route, card, api, version, back, changed }: {
  route: SubcardRoute; card: Card; api: typeof request; version: number;
  back: () => void; changed: () => void;
}) {
  const creating = route.subcardId === "new";
  const base = `/boards/${route.boardId}/cards/${route.cardId}/subcards`;
  const path = creating ? base : `${base}/${route.subcardId}`;
  const [item, setItem] = useState<Subcard | null>(null);
  const [editing, setEditing] = useState(creating);
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => { window.scrollTo({ top: 0 }); }, []);

  useEffect(() => {
    if (creating) return;
    const controller = new AbortController();
    void api<Subcard>(path, { signal: controller.signal }).then((next) => {
      if (controller.signal.aborted) return;
      setItem(next);
      setError("");
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(errorMessage(failure));
    });
    return () => controller.abort();
  }, [api, creating, path, version, retry]);

  async function remove() {
    setBusy(true);
    setError("");
    try {
      await api(path, { method: "DELETE" });
      changed();
      back();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return <section className="subcard-page">
    <article className="subcard-sheet">
      <header className="subcard-page-header">
        <div className="subcard-heading">
          <button className="text-button subcard-parent" onClick={back}>Zur Karte: {card.title}</button>
          <h1>{creating ? "Unterkarte hinzufügen" : item?.title ?? "Unterkarte"}</h1>
        </div>
        <div className="subcard-actions">
          {item && !editing && !removing && <>
            <button className="button" onClick={() => setEditing(true)}>Bearbeiten</button>
            <button className="button danger" onClick={() => setRemoving(true)}>Löschen</button>
          </>}
          <button className="icon-button subcard-close" aria-label="Unterkarte schließen" onClick={back}>×</button>
        </div>
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      {removing ? <div className="stack subcard-content">
        <p>„{item?.title}“ dauerhaft löschen?</p>
        <div className="subcard-actions">
          <button className="button" disabled={busy} onClick={() => setRemoving(false)}>Abbrechen</button>
          <button className="button destructive" disabled={busy} onClick={() => void remove()}>Unterkarte löschen</button>
        </div>
      </div> : editing && (creating || item) ? <SubcardForm item={item} path={path} api={api}
        cancel={() => creating ? back() : setEditing(false)} onSaved={(result) => {
          changed();
          if (creating) window.location.replace(subcardLink(route.boardId, route.cardId, result.id));
          else { setItem(result); setEditing(false); }
        }} />
        : item ? <div className={item.has_photo && item.description ? "subcard-layout has-photo" : "subcard-layout"}>
          {item.description && <section className="subcard-content" aria-label="Beschreibung">
            <p>{item.description}</p>
          </section>}
          {item.has_photo && <div className="subcard-media">
            <Photo key={item.photo_version} path={`${path}/photo`} api={api}
              alt={`Foto zu ${item.title}`} className="subcard-hero" expandable />
          </div>}
        </div> : error ? <button className="button" onClick={() => setRetry((value) => value + 1)}>Erneut laden</button>
          : <p role="status">Unterkarte wird geladen …</p>}
    </article>
  </section>;
}
