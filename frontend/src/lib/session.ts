/**
 * Token handling strategy
 * -----------------------
 * The API authenticates with a short-lived (1 hour) bearer token and has no
 * refresh tokens or cookies. The browser keeps the token in sessionStorage:
 *
 * - It survives a page refresh, so the session is restored and re-checked
 *   against GET /auth/me on load.
 * - It is scoped to one tab and removed when the tab closes, so it is not
 *   shared with other tabs or left behind on a shared computer.
 * - It is never put in a URL, rendered, or logged. Socket.IO receives it in
 *   the handshake `auth` payload, not the query string.
 * - It is cleared on logout, on any 401 from the API, when the server reports
 *   `session_expired`, and by a timer at the token's expiry time.
 *
 * Trade-off: any script running on the page can read sessionStorage, so the
 * app relies on React's output escaping and on not loading third-party
 * scripts. An httpOnly cookie would need backend changes (cookie auth + CSRF
 * protection) and is out of scope.
 */

export interface Session {
  token: string;
  /** Epoch milliseconds at which the token expires. */
  expiresAt: number;
}

export type SessionEndReason = "logout" | "expired";

const STORAGE_KEY = "salesflow.session";

type Listener = () => void;
const listeners = new Set<Listener>();

// undefined = not read yet; null = signed out.
let current: Session | null | undefined;
let lastEndReason: SessionEndReason | null = null;

function isSession(value: unknown): value is Session {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as Session).token === "string" &&
    typeof (value as Session).expiresAt === "number"
  );
}

function load(): Session | null {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (isSession(parsed) && parsed.expiresAt > Date.now()) return parsed;
  } catch {
    // Storage unavailable or corrupted: treat as signed out.
  }
  window.sessionStorage.removeItem(STORAGE_KEY);
  return null;
}

function emit() {
  listeners.forEach((listener) => listener());
}

export const sessionStore = {
  subscribe(listener: Listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  /** Browser snapshot. Stable between changes, as useSyncExternalStore needs. */
  getSnapshot(): Session | null {
    if (current === undefined) current = load();
    return current;
  },

  /** During server rendering the session is unknown. */
  getServerSnapshot(): Session | null | undefined {
    return undefined;
  },

  /** The current token, or null. Used by the API client. */
  getToken(): string | null {
    if (typeof window === "undefined") return null;
    return sessionStore.getSnapshot()?.token ?? null;
  },

  start(token: string, expiresInSeconds: number) {
    current = { token, expiresAt: Date.now() + expiresInSeconds * 1000 };
    lastEndReason = null;
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(current));
    emit();
  },

  end(reason: SessionEndReason) {
    if (current === null) return;
    current = null;
    lastEndReason = reason;
    window.sessionStorage.removeItem(STORAGE_KEY);
    emit();
  },

  /** Why the last session ended; shown once on the login page. */
  takeEndReason(): SessionEndReason | null {
    const reason = lastEndReason;
    lastEndReason = null;
    return reason;
  },
};
