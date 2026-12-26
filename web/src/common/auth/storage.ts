const AUTH_STORAGE_KEY = 'cheanota.auth';

export interface StoredSession {
  token: string;
  expiresAtUtc: string;
}

function isTokenExpired(expiresAtUtc: string): boolean {
  const expiresMs = Date.parse(expiresAtUtc);
  if (Number.isNaN(expiresMs)) return true;
  return expiresMs <= Date.now();
}

export function readStoredSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (typeof parsed.token !== 'string' || typeof parsed.expiresAtUtc !== 'string') {
      clearStoredSession();
      return null;
    }
    if (parsed.token.trim().length === 0 || isTokenExpired(parsed.expiresAtUtc)) {
      clearStoredSession();
      return null;
    }
    return { token: parsed.token, expiresAtUtc: parsed.expiresAtUtc };
  } catch {
    clearStoredSession();
    return null;
  }
}

export function saveStoredSession(session: StoredSession): void {
  localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
}

export function clearStoredSession(): void {
  try {
    localStorage.removeItem(AUTH_STORAGE_KEY);
  } catch {
    // Ignora errores si el almacenamiento no está disponible.
  }
}