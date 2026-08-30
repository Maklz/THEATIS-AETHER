import { safeStorage } from './storage';

function getToken(): string | null {
  return safeStorage.getItem('aetherflow_token');
}

export function storeToken(token: string): void {
  safeStorage.setItem('aetherflow_token', token);
}

export function clearToken(): void {
  safeStorage.removeItem('aetherflow_token');
}

// Fired when the server rejects our session (expired/invalid token). The root
// App listens for this to bounce the operator back to the login screen.
export const UNAUTHORIZED_EVENT = 'aetherflow:unauthorized';
function signalUnauthorized(): void {
  try {
    clearToken();
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  } catch {
    /* no-op */
  }
}

export async function authFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const token = getToken();
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> || {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
  const res = await fetch(url, { ...options, headers });
  if (res.status === 401) signalUnauthorized();
  return res;
}
