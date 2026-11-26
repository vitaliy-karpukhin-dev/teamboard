import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent } from "react";
import { errorMessage, request } from "./api";
import { PhotoUpload } from "./PhotoUpload";

type Comment = {
  id: number;
  author_email: string;
  body: string;
  created_at: string;
  has_photo: boolean;
};

const dateFormat = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" });

function compactBlankLines(text: string) {
  return text.replace(/\r\n?/g, "\n").replace(/\n(?:(?:[^\S\n]|\u200B)*\n){2,}/g, "\n\n");
}

export function Photo({ path, api, alt = "Foto zum Kommentar", className, expandable = false }: {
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
  if (!expandable) return <img className={className ?? "comment-photo"} src={source} alt={alt} />;

  return <>
    <button type="button" className="comment-photo-button" aria-label="Foto vergrößern"
      onClick={() => lightbox.current?.showModal()}>
      <img className={className} src={source} alt={alt} />
    </button>
    <dialog ref={lightbox} className="comment-photo-lightbox" aria-label={alt}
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

  function pasteComment(event: ClipboardEvent<HTMLTextAreaElement>) {
    const original = event.clipboardData.getData("text/plain");
    const compact = compactBlankLines(original);
    if (compact === original) return;

    event.preventDefault();
    const field = event.currentTarget;
    const available = field.maxLength - field.value.length + field.selectionEnd - field.selectionStart;
    field.setRangeText(compact.slice(0, Math.max(0, available)), field.selectionStart, field.selectionEnd, "end");
    setBody(field.value);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || (!body.trim() && !file)) return;
    const data = new FormData();
    data.append("body", compactBlankLines(body).trim());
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
            {comment.body && <p>{compactBlankLines(comment.body)}</p>}
          </li>)}
        </ul>}
      </div>
      <form className="stack comment-form" onSubmit={submit}>
        <label>Kommentar<textarea rows={3} value={body} maxLength={2000} disabled={busy}
          onPaste={pasteComment} onChange={(event) => setBody(event.target.value)} /></label>
        <PhotoUpload inputRef={fileInput} file={file} disabled={busy} onChange={(next, error) => {
          setFile(next);
          setFormError(error);
        }} />
        {preview && <div className="comment-preview">
          <img className="comment-photo" src={preview} alt="Vorschau des Fotos" />
          <button type="button" className="button" disabled={busy} onClick={() => {
            if (fileInput.current) fileInput.current.value = "";
            setFile(null);
            setFormError("");
          }}>Foto entfernen</button>
        </div>}
        {formError && <p role="alert" className="error">{formError}</p>}
        <button className="button primary" disabled={busy || (!body.trim() && !file)}>Kommentar senden</button>
      </form>
    </section>
  );
}
