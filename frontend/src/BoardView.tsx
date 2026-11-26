import {
  DndContext, PointerSensor, pointerWithin, useDraggable, useDroppable,
  useSensor, useSensors, type CollisionDetection, type DragEndEvent,
} from "@dnd-kit/core";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { ApiError, errorMessage, request } from "./api";
import { CardDetails } from "./CardDetails";
import { SubcardPage, type SubcardRoute } from "./SubcardPage";
import { CardComments } from "./CardComments";
import { BoardMembers } from "./BoardMembers";
import { useBoardEvents } from "./useBoardEvents";
import type { Board, Card, Column, Member } from "./types";

type Editor =
  | { kind: "board" }
  | { kind: "column"; column?: Column }
  | { kind: "card"; columnId: number; card?: Card }
  | { kind: "delete"; resource: "Board" | "Spalte" | "Karte"; title: string; path: string };
type Props = {
  board: Board;
  userId: number;
  token: string;
  route: SubcardRoute | null;
  api: typeof request;
  onRename: (board: Board) => void;
  onDelete: (id: number) => void;
};
type DragData = { kind: "column"; column: Column } | { kind: "card"; card: Card };

const collisionDetection: CollisionDetection = (args) => {
  const kind = args.active.data.current?.kind;
  const columns = args.droppableContainers.filter((item) => item.data.current?.kind === "column");
  if (kind === "column") {
    return pointerWithin({ ...args, droppableContainers: columns.filter((item) => item.id !== args.active.id) });
  }
  const cards = args.droppableContainers.filter((item) => item.data.current?.kind === "card");
  const hits = pointerWithin({ ...args, droppableContainers: cards });
  return hits.length ? hits : pointerWithin({ ...args, droppableContainers: columns });
};

function draggableStyle(transform: { x: number; y: number } | null): CSSProperties | undefined {
  return transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined;
}

function BoardCard({ card, busy, edit }: { card: Card; busy: boolean; edit: () => void }) {
  const id = `card-${card.id}`;
  const data: DragData = { kind: "card", card };
  const drag = useDraggable({ id, data, disabled: busy });
  const drop = useDroppable({ id, data });
  return (
    <article ref={drop.setNodeRef} className={drop.isOver ? "card-slot is-over" : "card-slot"}>
      <div ref={drag.setNodeRef} style={draggableStyle(drag.transform)} className={drag.isDragging ? "task is-dragging" : "task"}>
        <div className="task-heading">
          <button className="task-title" disabled={busy} onClick={edit} title={card.title}>{card.title}</button>
          <button type="button" className="drag-handle" ref={drag.setActivatorNodeRef}
            {...drag.attributes} {...drag.listeners} tabIndex={-1} aria-label={`Karte ${card.title} ziehen`}
            disabled={busy}>⠿</button>
        </div>
        {card.description && <p className="task-summary">{card.description}</p>}
        <div className="task-footer">
          <span className="task-count"><span aria-hidden="true">▤</span> Unterkarten <strong>{card.subcard_count}</strong></span>
        </div>
      </div>
    </article>
  );
}

function Lane({ column, cards, busy, open }: { column: Column; cards: Card[]; busy: boolean; open: (editor: Editor) => void }) {
  const id = `column-${column.id}`;
  const data: DragData = { kind: "column", column };
  const drag = useDraggable({ id, data, disabled: busy });
  const drop = useDroppable({ id, data });
  const style = { ...draggableStyle(drag.transform), "--lane-color": ["#9b6bf2", "#ee9c56", "#43aa8b", "#588cdd"][column.position % 4] } as CSSProperties;
  return (
    <section ref={drop.setNodeRef} className={drop.isOver ? "lane-slot is-over" : "lane-slot"} aria-label={column.title}>
      <div ref={drag.setNodeRef} className={drag.isDragging ? "lane is-dragging" : "lane"} style={style}>
        <header className="lane-heading">
          <button type="button" className="drag-handle" ref={drag.setActivatorNodeRef}
            {...drag.attributes} {...drag.listeners} tabIndex={-1} aria-label={`Spalte ${column.title} ziehen`}
            disabled={busy}>⠿</button>
          <span className="lane-dot" aria-hidden="true" />
          <h2>{column.title}</h2><span className="lane-count" aria-label={`${cards.length} Karten`}>{cards.length}</span>
          <button className="icon-button edit-lane" aria-label={`Spalte ${column.title} bearbeiten`}
            disabled={busy} onClick={() => open({ kind: "column", column })}>⋯</button>
        </header>
        <div className="task-list">
          {cards.map((card) => <BoardCard key={card.id} card={card} busy={busy}
            edit={() => open({ kind: "card", columnId: column.id, card })} />)}
        </div>
        <button className="add-card" disabled={busy} onClick={() => open({ kind: "card", columnId: column.id })}>
          <span aria-hidden="true">+</span> Karte hinzufügen
        </button>
      </div>
    </section>
  );
}

function EditorDialog({ title, error, busy, close, submit, children, details, comments }: {
  title: string; error: string; busy: boolean; close: () => void;
  submit: (event: FormEvent<HTMLFormElement>) => void; children: ReactNode; details?: ReactNode; comments?: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return (
    <dialog ref={dialog} className={comments ? "editor editor-with-comments" : "editor"} aria-labelledby="editor-title"
      onCancel={(event) => { event.preventDefault(); if (!busy) close(); }}>
      <h2 id="editor-title">{title}</h2>
      {details}
      <form className="stack" onSubmit={submit}>
        {error && <p className="error" role="alert">{error}</p>}
        {children}
      </form>
      {comments}
    </dialog>
  );
}

function EditorForm({ editor, board, columns, cards, error, busy, close, open, save, api, commentVersion }: {
  editor: Editor; board: Board; columns: Column[]; cards: Card[]; error: string; busy: boolean;
  close: () => void; open: (editor: Editor) => void;
  api: typeof request; commentVersion: number;
  save: (path: string, method: string, body?: object) => Promise<boolean>;
}) {
  const [columnId, setColumnId] = useState(editor.kind === "card" ? editor.columnId : null);
  const [position, setPosition] = useState(editor.kind === "card" ? editor.card?.position : undefined);
  const prefix = `/boards/${board.id}`;
  const remainingCards = cards.filter((card) => card.column_id === columnId && (editor.kind !== "card" || card.id !== editor.card?.id));
  const title = editor.kind === "board" ? "Board umbenennen"
    : editor.kind === "column" ? editor.column ? "Spalte bearbeiten" : "Spalte hinzufügen"
    : editor.kind === "card" ? editor.card ? "Karte bearbeiten" : "Karte hinzufügen"
    : `${editor.resource} löschen`;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const title = String(data.get("title") ?? "").trim();
    if (editor.kind !== "delete" && !title) return;
    let saved: boolean;
    if (editor.kind === "delete") {
      saved = await save(editor.path, "DELETE");
    } else if (editor.kind === "board") {
      saved = await save(prefix, "PUT", { title });
    } else if (editor.kind === "column") {
      saved = await save(`${prefix}/columns${editor.column ? `/${editor.column.id}` : ""}`,
        editor.column ? "PUT" : "POST", { title, position: editor.column ? Number(data.get("position")) : columns.length });
    } else {
      saved = await save(`${prefix}/cards${editor.card ? `/${editor.card.id}` : ""}`,
        editor.card ? "PUT" : "POST", {
          title, description: String(data.get("description")), column_id: columnId, position: position ?? remainingCards.length,
        });
    }
    if (saved) close();
  }

  const remove = editor.kind === "column" && editor.column
    ? { resource: "Spalte", title: editor.column.title, path: `${prefix}/columns/${editor.column.id}` } as const
    : editor.kind === "card" && editor.card
      ? { resource: "Karte", title: editor.card.title, path: `${prefix}/cards/${editor.card.id}` } as const
      : null;

  return (
    <EditorDialog title={title} busy={busy} error={error} close={close} submit={submit}
      details={editor.kind === "card" && editor.card ? <CardDetails
        boardId={board.id} cardId={editor.card.id} api={api} version={commentVersion} /> : undefined}
      comments={editor.kind === "card" && editor.card ? <CardComments
        key={editor.card.id} path={`${prefix}/cards/${editor.card.id}/comments`}
        api={api} version={commentVersion} /> : undefined}>
      {editor.kind === "delete" ? <p className="delete-copy">„{editor.title}“ wird dauerhaft gelöscht.
        {editor.resource === "Spalte" && " Alle Karten in dieser Spalte werden ebenfalls gelöscht."}
      </p> : <label>{editor.kind === "board" ? "Boardname" : "Titel"}
        <input name="title" required autoFocus maxLength={200}
          defaultValue={editor.kind === "board" ? board.title : editor.kind === "column" ? editor.column?.title : editor.card?.title}
          onChange={(event) => event.currentTarget.setCustomValidity(event.currentTarget.value.trim() ? "" : "Bitte einen Namen eingeben.")} />
      </label>}
      {editor.kind === "column" && editor.column && <label>Position
        <select name="position" defaultValue={editor.column.position}>
          {columns.map((column, index) => <option key={column.id} value={index}>{index + 1}</option>)}
        </select>
      </label>}
      {editor.kind === "card" && <>
        <label>Beschreibung<textarea name="description" rows={4} defaultValue={editor.card?.description} /></label>
        {editor.card && <div className="form-row">
          <label>Spalte<select value={columnId ?? ""} onChange={(event) => {
            setColumnId(Number(event.target.value)); setPosition(undefined);
          }}>
            {columns.map((column) => <option key={column.id} value={column.id}>{column.title}</option>)}
          </select></label>
          <label>Position<select value={position ?? remainingCards.length} onChange={(event) => setPosition(Number(event.target.value))}>
            {Array.from({ length: remainingCards.length + 1 }, (_, index) => <option key={index} value={index}>{index + 1}</option>)}
          </select></label>
        </div>}
      </>}
      <div className="editor-actions">
        {remove && <button type="button" className="button danger editor-remove" disabled={busy}
          onClick={() => open({ kind: "delete", ...remove })}>Löschen</button>}
        <button type="button" className="button" disabled={busy} onClick={close}>Abbrechen</button>
        <button className={editor.kind === "delete" ? "button destructive" : "button primary"} disabled={busy}>
          {editor.kind === "delete" ? "Löschen" : "Speichern"}
        </button>
      </div>
    </EditorDialog>
  );
}

export function BoardView({ board, userId, token, route, api, onRename, onDelete }: Props) {
  const [columns, setColumns] = useState<Column[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [view, setView] = useState<"board" | "members">("board");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const refreshVersion = useRef(0);
  const [commentVersion, syncComments] = useState(0);
  const [error, setError] = useState("");
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const prefix = `/boards/${board.id}`;
  const isOwner = members.some((member) => member.user_id === userId && member.role === "owner");

  const refresh = useCallback(async (signal?: AbortSignal) => {
    const version = ++refreshVersion.current;
    const [nextColumns, nextCards, nextMembers] = await Promise.all([
      api<Column[]>(`${prefix}/columns`, { signal }),
      api<Card[]>(`${prefix}/cards`, { signal }),
      api<Member[]>(`${prefix}/members`, { signal }),
    ]);
    if (signal?.aborted || version !== refreshVersion.current) return;
    setColumns(nextColumns);
    setCards(nextCards);
    setMembers(nextMembers);
    setReady(true);
  }, [api, prefix]);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      await refresh(signal);
    } catch (failure) {
      if (!signal?.aborted) setError(errorMessage(failure));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [refresh]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const synchronize = useCallback(() => {
    void refresh().then(() => syncComments((version) => version + 1)).catch((failure) => {
      if (failure instanceof ApiError && failure.status === 404) onDelete(board.id);
    });
  }, [refresh, onDelete, board.id]);

  useBoardEvents(board.id, token, synchronize);

  function open(next: Editor | null) {
    setError("");
    setEditor(next);
  }

  async function save(path: string, method: string, body?: object) {
    if (pending.current) return false;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await api<Board>(path, { method, body });
      if (path === prefix && method === "DELETE") onDelete(board.id);
      else if (path === prefix) onRename(result);
      else {
        try {
          await refresh();
        } catch (failure) {
          setReady(false);
          setError(errorMessage(failure));
        }
      }
      return true;
    } catch (failure) {
      setError(errorMessage(failure));
      return false;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const source = active.data.current as DragData | undefined;
    const target = over.data.current as DragData | undefined;
    if (source?.kind === "column" && target?.kind === "column") {
      void save(`${prefix}/columns/${source.column.id}`, "PUT", {
        title: source.column.title, position: target.column.position,
      });
    }
    if (source?.kind !== "card" || !target) return;
    const card = source.card;
    const columnId = target.kind === "column" ? target.column.id : target.card.column_id;
    const sameColumn = card.column_id === columnId;
    let position = cards.filter((item) => item.column_id === columnId && item.id !== card.id).length;
    if (target.kind === "card") {
      const rect = active.rect.current.translated;
      const after = rect && rect.top + rect.height / 2 > over.rect.top + over.rect.height / 2;
      position = target.card.position + (after ? 1 : 0);
      if (sameColumn && card.position < position) position--;
    }
    if (!sameColumn || position !== card.position) {
      void save(`${prefix}/cards/${card.id}`, "PUT", {
        title: card.title, description: card.description, column_id: columnId, position,
      });
    }
  }

  if (route) {
    const parent = cards.find((card) => card.id === route.cardId);
    function backToCard() {
      if (parent) open({ kind: "card", columnId: parent.column_id, card: parent });
      else open(null);
      window.location.hash = "";
    }

    if (parent) {
      return <SubcardPage key={`${route.cardId}/${route.subcardId}`} route={route} card={parent}
        api={api} version={commentVersion} back={backToCard} changed={synchronize} />;
    }
    return <section className="subcard-page">
      {loading ? <p role="status">Karte wird geladen …</p> :
        <><p className="error" role="alert">{error || "Diese Karte ist nicht verfügbar."}</p>
          <button className="button" onClick={backToCard}>Zur Boardübersicht</button></>}
    </section>;
  }

  return (
    <section className="board-view">
      <div className="board-header">
        <div className="board-title-row">
          <h1>{board.title}</h1>
          {isOwner && ready && <>
            <button className="button" disabled={busy} onClick={() => open({ kind: "board" })}>Umbenennen</button>
            <button className="button danger" disabled={busy} onClick={() =>
              open({ kind: "delete", resource: "Board", title: board.title, path: prefix })}>Board löschen</button>
          </>}
        </div>
        <div className="board-toolbar">
          <div className="view-picker" role="group" aria-label="Boardansicht">
            <button aria-pressed={view === "board"} onClick={() => setView("board")}>Übersicht</button>
            <button aria-pressed={view === "members"} onClick={() => setView("members")}>Mitglieder{ready && <span>{members.length}</span>}</button>
          </div>
          {ready && view === "board" && <button className="button primary" disabled={busy}
            onClick={() => open({ kind: "column" })}><span aria-hidden="true">+</span> Spalte hinzufügen</button>}
        </div>
      </div>
      {!editor && error && <p className="error board-error" role="alert">{error}</p>}
      {loading ? <p className="board-state" role="status">Board wird geladen …</p>
        : !ready ? <div className="board-state"><button className="button" onClick={() => void load()}>Erneut laden</button></div>
        : view === "members" ? <BoardMembers members={members} isOwner={isOwner} busy={busy}
          add={(email) => save(`${prefix}/members`, "POST", { email })}
          remove={(id) => void save(`${prefix}/members/${id}`, "DELETE")} />
        : !columns.length ? <div className="empty-board"><span className="empty-icon" aria-hidden="true">▥</span><h2>Noch keine Spalten</h2>
          <p>Füge eine Spalte hinzu, um Karten anzulegen.</p></div>
        : <DndContext sensors={sensors} collisionDetection={collisionDetection} onDragEnd={onDragEnd}
          accessibility={{
            screenReaderInstructions: { draggable: "Über Bearbeiten kannst du die Position ändern." },
            announcements: {
              onDragStart: () => "Eintrag aufgenommen.",
              onDragOver: ({ over }) => over ? "Ziel ausgewählt." : undefined,
              onDragEnd: ({ over }) => over ? "Eintrag losgelassen." : "Kein Ziel ausgewählt.",
              onDragCancel: () => "Verschieben abgebrochen.",
            },
          }}>
          <div className="lanes">
            {columns.map((column) => <Lane key={column.id} column={column}
              cards={cards.filter((card) => card.column_id === column.id)} busy={busy} open={open} />)}
          </div>
        </DndContext>}
      {editor && <EditorForm key={editor.kind} editor={editor} board={board} columns={columns} cards={cards}
        error={error} busy={busy} close={() => setEditor(null)} open={open} save={save}
        api={api} commentVersion={commentVersion} />}
    </section>
  );
}
