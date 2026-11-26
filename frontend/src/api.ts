import type { Session } from "./types";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function request<T>(
  path: string,
  options: { token?: string; method?: string; body?: object; signal?: AbortSignal; responseType?: "blob" } = {},
): Promise<T> {
  const { token, method, body, signal, responseType } = options;
  const headers = new Headers();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const form = body instanceof FormData;
  if (body && !form) headers.set("Content-Type", "application/json");

  const response = await fetch(`/api${path}`, {
    method,
    headers,
    signal,
    body: form ? body : body && JSON.stringify(body),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    const messages: Record<string, string> = {
      "Email is already registered": "Diese E-Mail-Adresse ist bereits registriert.",
      "Invalid credentials": token ? "Deine Sitzung ist abgelaufen." : "E-Mail-Adresse oder Passwort ist falsch.",
      "User not found": "Für diese E-Mail-Adresse gibt es noch kein Konto.",
      "User is already a board member": "Diese Person ist bereits Mitglied.",
    };
    const fallback: Record<number, string> = {
      403: "Du hast keine Berechtigung für diese Aktion.",
      404: "Der Eintrag ist nicht verfügbar.",
      413: "Das Foto darf höchstens 5 MB groß sein.",
      415: "Bitte wähle ein gültiges Foto im Format JPG, PNG oder WebP.",
      422: "Bitte überprüfe deine Eingaben.",
    };
    throw new ApiError(response.status, messages[error?.detail] ?? fallback[response.status] ?? "Die Anfrage ist fehlgeschlagen.");
  }
  if (response.status === 204) return undefined as T;
  if (responseType === "blob") return (await response.blob()) as T;
  return response.json();
}

export function errorMessage(error: unknown) {
  return error instanceof ApiError ? error.message : "Die Verbindung zum Server ist fehlgeschlagen.";
}

const sessionKey = "teamboard.session";

export function readSession(): Session | null {
  try {
    const stored = sessionStorage.getItem(sessionKey);
    return stored ? JSON.parse(stored) : null;
  } catch {
    return null;
  }
}

export function saveSession(session: Session | null) {
  if (session) sessionStorage.setItem(sessionKey, JSON.stringify(session));
  else sessionStorage.removeItem(sessionKey);
}

export async function authenticate(email: string, password: string, register: boolean): Promise<Session> {
  const body = { email, password };
  if (register) await request("/auth/register", { method: "POST", body });
  const { access_token: token } = await request<{ access_token: string }>("/auth/login", {
    method: "POST",
    body,
  });
  const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  const { sub } = JSON.parse(atob(payload));
  return { token, userId: Number(sub), email };
}
