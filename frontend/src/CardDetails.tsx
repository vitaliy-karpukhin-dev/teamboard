import { useEffect, useRef, useState } from "react";
import { errorMessage, request } from "./api";
import { CardComments } from "./CardComments";
import { subcardLink } from "./SubcardPage";
import type { Card, Subcard } from "./types";

function SubcardList({ boardId, cardId, api, version }: {
  boardId: number; cardId: number; api: typeof request; version: number;
}) {
  const [items, setItems] = useState<Subcard[] | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void api<Subcard[]>(`/boards/${boardId}/cards/${cardId}/subcards`, { signal: controller.signal })
      .then((next) => {
        if (controller.signal.aborted) return;
        setItems(next);
        setError("");
      }).catch((failure) => {
        if (!controller.signal.aborted) setError(errorMessage(failure));
      });
    return () => controller.abort();
  }, [api, boardId, cardId, version, retry]);

  return (
    <section className="subcard-section" aria-labelledby="subcard-heading">
      <div className="subcard-section-header">
        <h3 id="subcard-heading">Unterkarten</h3>
        <a className="button" href={subcardLink(boardId, cardId, "new")}>Unterkarte hinzufügen</a>
      </div>
      {error ? <div className="stack">
        <p className="error" role="alert">{error}</p>
        <button className="button" onClick={() => setRetry((value) => value + 1)}>Erneut laden</button>
      </div> : items === null ? <small role="status">Unterkarten werden geladen …</small>
        : items.length === 0 ? <small>Noch keine Unterkarten.</small>
        : <ul className="subcard-list">
          {items.map((item) => <li key={item.id}>
            <a href={subcardLink(boardId, cardId, item.id)}>
              <span className="subcard-list-title">{item.title}</span>
              {item.has_photo && <small>Foto</small>}
            </a>
          </li>)}
        </ul>}
    </section>
  );
}

export function CardDetails({ boardId, card, columnTitle, api, version, close, edit }: {
  boardId: number; card: Card; columnTitle?: string; api: typeof request; version: number;
  close: () => void; edit: () => void;
}) {
  const [pane, setPane] = useState<"details" | "comments">("details");
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
    heading.current?.focus();
  }, []);

  return <dialog ref={dialog} className="card-detail-dialog" aria-labelledby="card-detail-title"
    onCancel={(event) => { event.preventDefault(); close(); }}>
    <header className="card-detail-header">
      <div>
        {columnTitle && <p className="card-detail-column">{columnTitle}</p>}
        <h2 id="card-detail-title" ref={heading} tabIndex={-1}>{card.title}</h2>
      </div>
      <div className="card-detail-actions">
        <button className="button" onClick={edit}>Bearbeiten</button>
        <button className="icon-button" aria-label="Karte schließen" onClick={close}>×</button>
      </div>
    </header>
    <div className="card-detail-switch view-picker" role="group" aria-label="Kartenansicht">
      <button aria-pressed={pane === "details"} onClick={() => setPane("details")}>Details</button>
      <button aria-pressed={pane === "comments"} onClick={() => setPane("comments")}>Kommentare</button>
    </div>
    <div className="card-detail-body" data-pane={pane}>
      <div className="card-detail-info">
        {card.description.trim() && <section className="card-description" aria-labelledby="card-description-title">
          <h3 id="card-description-title">Beschreibung</h3>
          <p>{card.description}</p>
        </section>}
        <SubcardList boardId={boardId} cardId={card.id} api={api} version={version} />
      </div>
      <CardComments path={`/boards/${boardId}/cards/${card.id}/comments`} api={api} version={version} />
    </div>
  </dialog>;
}
