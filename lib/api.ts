let WS = "";
export const setWorkspace = (id: string) => { WS = id; };

export async function api<T = unknown>(path: string, init: RequestInit & { body?: string } = {}): Promise<T> {
  const r = await fetch(path, { ...init, headers: { "Content-Type": "application/json", ...(WS ? { "x-workspace": WS } : {}), ...(init.headers || {}) }, cache: "no-store" });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && typeof window !== "undefined") { window.location.href = "/login"; }
  if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
  return d as T;
}
export const post = <T,>(p: string, body: unknown, method = "POST") => api<T>(p, { method, body: JSON.stringify(body) });
