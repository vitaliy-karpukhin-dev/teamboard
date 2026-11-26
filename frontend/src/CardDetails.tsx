import { useEffect, useState } from "react";
import { errorMessage, request } from "./api";
import { subcardLink } from "./SubcardPage";
import type { Subcard } from "./types";

export function CardDetails({ boardId, cardId, api, version }: {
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
