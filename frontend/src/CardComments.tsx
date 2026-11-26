import "@fontsource/roboto/latin-400.css";
import "@fontsource/roboto/cyrillic-400.css";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { errorMessage, request } from "./api";

type Comment = {
  id: number;
  author_email: string;
  body: string;
  created_at: string;
  has_photo: boolean;
};

const photoTypes = ["image/jpeg", "image/png", "image/webp"];
const photoLimit = 5 * 1024 * 1024;
const dateFormat = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" });

export function Photo({ path, api, alt = "Foto zum Kommentar", className = "comment-photo", expandable = false }: {
  path: string; api: typeof request; alt?: string; className?: string; expandable?: boolean;
}) {
  const lightbox = useRef<HTMLDialogElement>(null);
  const [source, setSource] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | undefined;
    void api<Blob>(path, { responseType: "blob", signal: controller.signal }).then((blob) => {
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(blob);
      setSource(objectUrl);
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(errorMessage(failure));
    });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [api, path]);

  if (error) return <small role="status">{error}</small>;
  if (!source) return null;
  if (!expandable) return <img className={className} src={source} alt={alt} />;

  return <>
    <button type="button" className="comment-photo-button" aria-label="Foto vergrößern"
      onClick={() => lightbox.current?.showModal()}>
      <img src={source} alt={alt} />
    </button>
    <dialog ref={lightbox} className="comment-photo-lightbox" aria-label="Foto zum Kommentar"
      onCancel={(event) => {
        event.stopPropagation();
      }}>
      <button type="button" className="icon-button" aria-label="Foto schließen" autoFocus
        onClick={() => lightbox.current?.close()}>×</button>
      <img src={source} alt={alt} />
    </dialog>
  </>;
}

export function CardComments({ api, path, version }: { api: typeof request; path: string; version: number }) {
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [body, setBody] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [formError, setFormError] = useState("");
  const [reload, setReload] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    void api<Comment[]>(path, { signal: controller.signal }).then((items) => {
      if (controller.signal.aborted) return;
      setComments(items);
      setLoadError("");
    }).catch((failure) => {
      if (!controller.signal.aborted) setLoadError(errorMessage(failure));
    });
    return () => controller.abort();
  }, [api, path, version, reload]);

  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function choose(next: File | null) {
    setFormError("");
    if (next && (!photoTypes.includes(next.type) || next.size > photoLimit)) {
      if (fileInput.current) fileInput.current.value = "";
      setFile(null);
      setFormError("Wähle ein Foto im Format JPG, PNG oder WebP mit höchstens 5 MB.");
      return;
    }
    setFile(next);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || (!body.trim() && !file)) return;
    const data = new FormData();
    data.append("body", body.trim());
    if (file) data.append("photo", file);
    setBusy(true);
    setFormError("");
    try {
      await api(path, { method: "POST", body: data });
      setBody("");
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
      setReload((count) => count + 1);
    } catch (failure) {
      setFormError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="comments" aria-labelledby="comments-title">
      <h3 id="comments-title">Kommentare</h3>
      <div className="comment-history" tabIndex={0} aria-label="Bisherige Kommentare">
        {loadError && <div className="stack">
          <p className="error" role="alert">{loadError}</p>
          <button className="button" onClick={() => setReload((count) => count + 1)}>Erneut laden</button>
        </div>}
        {!loadError && comments === null && <small role="status">Kommentare werden geladen …</small>}
        {comments?.length === 0 && <small>Noch keine Kommentare.</small>}
        {!!comments?.length && <ul className="comment-list">
          {comments.map((comment) => <li key={comment.id}>
            <div className="comment-meta"><strong>{comment.author_email}</strong>
              <time dateTime={comment.created_at}>{dateFormat.format(new Date(comment.created_at))}</time></div>
            {comment.has_photo && <Photo path={`${path}/${comment.id}/photo`} api={api} expandable />}
            {comment.body && <p>{comment.body}</p>}
          </li>)}
        </ul>}
      </div>
      <form className="stack comment-form" onSubmit={submit}>
        <label>Kommentar<textarea rows={3} value={body} maxLength={2000} disabled={busy}
          onChange={(event) => setBody(event.target.value)} /></label>
        <div className="comment-upload">
          <input id="comment-photo-input" className="comment-upload-input" ref={fileInput} type="file"
            accept={photoTypes.join(",")} disabled={busy}
            onChange={(event) => choose(event.target.files?.[0] ?? null)} />
          <label className="button comment-upload-button" htmlFor="comment-photo-input">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 16V4m-4 4 4-4 4 4M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4" />
            </svg>
            Foto hinzufügen
          </label>
          {file && <span className="comment-upload-name" title={file.name}>{file.name}</span>}
        </div>
        {preview && <div className="comment-preview">
          <img className="comment-photo" src={preview} alt="Vorschau des Fotos" />
          <button type="button" className="button" disabled={busy} onClick={() => {
            if (fileInput.current) fileInput.current.value = "";
            choose(null);
          }}>Foto entfernen</button>
        </div>}
        {formError && <p role="alert" className="error">{formError}</p>}
        <button className="button primary" disabled={busy || (!body.trim() && !file)}>Kommentar senden</button>
      </form>
    </section>
  );
}
