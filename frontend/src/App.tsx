import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ApiError, authenticate, errorMessage, readSession, request, saveSession } from "./api";
import { BoardView } from "./BoardView";
import { readSubcardRoute } from "./SubcardPage";
import type { Board, Session } from "./types";

function Brand() {
  return <div className="brand"><span className="brand-mark" aria-hidden="true"><i /><i /><i /></span>TeamBoard</div>;
}

function SignIn({ onSignIn }: { onSignIn: (session: Session) => void }) {
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      onSignIn(await authenticate(String(data.get("email")), String(data.get("password")), register));
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <div className="auth-main">
        <Brand />
        <section className="auth-form">
          <h1>{register ? "Konto erstellen" : "Anmelden"}</h1>
          <form className="stack" onSubmit={submit}>
            <label>E-Mail-Adresse<input name="email" type="email" autoComplete="email" required /></label>
            <label>Passwort<input name="password" type="password" minLength={8} maxLength={128}
              autoComplete={register ? "new-password" : "current-password"} required /></label>
            {register && <small>Mindestens 8 Zeichen.</small>}
            {error && <p role="alert" className="error">{error}</p>}
            <button className="button primary" disabled={busy}>
              {busy ? "Bitte warten …" : register ? "Konto erstellen" : "Anmelden"}
            </button>
          </form>
          <p className="auth-switch">
            {register ? "Schon ein Konto?" : "Noch kein Konto?"}{" "}
            <button className="text-button" disabled={busy} onClick={() => { setRegister(!register); setError(""); }}>
              {register ? "Zur Anmeldung" : "Registrieren"}
            </button>
          </p>
        </section>
      </div>
      <aside className="auth-art" aria-hidden="true">
        <div className="art-board">
          <div className="art-top"><span /><span /><span /></div>
          <div className="art-lanes">
            {[3, 2, 1].map((count, index) => (
              <div className="art-lane" key={count}>
                <div className="art-lane-title"><i />{["Offen", "In Arbeit", "Erledigt"][index]}</div>
                {Array.from({ length: count }, (_, card) => <div className="art-card" key={card}><b /><span /><i /></div>)}
              </div>
            ))}
          </div>
        </div>
      </aside>
    </main>
  );
}

function Workspace({ session, signOut }: { session: Session; signOut: () => void }) {
  const [boards, setBoards] = useState<Board[]>([]);
  const [selected, setSelected] = useState<number | null>(() => readSubcardRoute()?.boardId ?? null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [route, setRoute] = useState(readSubcardRoute);
  const board = boards.find((item) => item.id === route?.boardId)
    ?? boards.find((item) => item.id === selected) ?? boards[0];

  useEffect(() => {
    function onNavigate() {
      const next = readSubcardRoute();
      if (next) setSelected(next.boardId);
      setRoute(next);
    }
    window.addEventListener("hashchange", onNavigate);
    return () => window.removeEventListener("hashchange", onNavigate);
  }, []);

  function selectBoard(id: number) {
    if (route) window.location.hash = "";
    setSelected(id);
  }

  const api = useCallback(async <T,>(path: string, options: Parameters<typeof request>[1] = {}) => {
    try {
      return await request<T>(path, { ...options, token: session.token });
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) signOut();
      throw failure;
    }
  }, [session.token, signOut]);

  const loadBoards = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const items = await api<Board[]>("/boards", { signal });
      setBoards(items);
      setSelected((current) => items.some((item) => item.id === current) ? current : items[0]?.id ?? null);
    } catch (failure) {
      if (!signal?.aborted) setError(errorMessage(failure));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    const controller = new AbortController();
    void loadBoards(controller.signal);
    return () => controller.abort();
  }, [loadBoards]);

  async function createBoard(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = String(new FormData(event.currentTarget).get("title")).trim();
    if (!title || busy) return;
    setBusy(true);
    setError("");
    try {
      const created = await api<Board>("/boards", { method: "POST", body: { title } });
      setBoards((items) => [...items, created]);
      selectBoard(created.id);
      setCreating(false);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  const removeBoard = useCallback((id: number) => {
    setBoards((items) => items.filter((item) => item.id !== id));
    setSelected((current) => current === id ? null : current);
  }, []);

  return (
    <div className="workspace">
      <header className="workspace-header">
        <Brand />
        <div className="account">
          <span className="avatar" aria-hidden="true">{session.email.charAt(0).toUpperCase()}</span>
          <span className="account-email">{session.email}</span>
          <button className="button quiet" onClick={signOut}>Abmelden</button>
        </div>
      </header>
      <aside className="sidebar">
        <div className="sidebar-heading">
          <h2>Meine Boards</h2>
          <button className="icon-button" aria-label="Board erstellen" onClick={() => setCreating(!creating)} disabled={busy}>+</button>
        </div>
        {creating && <form className="stack sidebar-form" onSubmit={createBoard}>
          <label>Boardname<input name="title" maxLength={200} autoFocus required /></label>
          <button className="button primary" disabled={busy}>Erstellen</button>
        </form>}
        {error && <p role="alert" className="error">{error}</p>}
        <nav aria-label="Boards">
          {boards.map((item) => <button key={item.id}
            className={item.id === board?.id ? "nav-board active" : "nav-board"}
            aria-current={item.id === board?.id ? "page" : undefined}
            onClick={() => selectBoard(item.id)}>
            <span className="board-glyph" aria-hidden="true">▥</span>{item.title}
          </button>)}
        </nav>
      </aside>
      <main className="workspace-main">
        {board ? <BoardView key={board.id} board={board} userId={session.userId} token={session.token} api={api}
          route={route?.boardId === board.id ? route : null}
          onRename={(updated) => setBoards((items) => items.map((item) => item.id === updated.id ? updated : item))}
          onDelete={removeBoard}
        /> : <section className="empty-workspace">
          {loading ? <p role="status">Boards werden geladen …</p> :
            error && !boards.length && !creating ? <button className="button" onClick={() => void loadBoards()}>Erneut laden</button> :
            <><span className="empty-icon" aria-hidden="true">▥</span><h1>Noch kein Board</h1>
              <button className="button primary" onClick={() => setCreating(true)}>Board erstellen</button></>}
        </section>}
      </main>
    </div>
  );
}

export function App() {
  const [session, setSession] = useState(readSession);
  const updateSession = useCallback((next: Session | null) => {
    saveSession(next);
    setSession(next);
  }, []);
  const signOut = useCallback(() => updateSession(null), [updateSession]);
  return session ? <Workspace session={session} signOut={signOut} /> : <SignIn onSignIn={updateSession} />;
}
