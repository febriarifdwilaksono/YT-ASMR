let WS = "";
export const setWorkspace = (id: string) => { WS = id; };
/** URL of an uploaded image of the current workspace (for <img>, which cannot send the workspace header). */
export const uploadUrl = (id: string) => `/api/uploads?id=${encodeURIComponent(id)}${WS ? `&ws=${encodeURIComponent(WS)}` : ""}`;

export async function api<T = unknown>(path: string, init: RequestInit & { body?: string } = {}): Promise<T> {
  const r = await fetch(path, { ...init, headers: { "Content-Type": "application/json", ...(WS ? { "x-workspace": WS } : {}), ...(init.headers || {}) }, cache: "no-store" });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && typeof window !== "undefined") { window.location.href = "/login"; }
  if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
  return d as T;
}
export const post = <T,>(p: string, body: unknown, method = "POST") => api<T>(p, { method, body: JSON.stringify(body) });

export type Upload = { id: string; kind: "video" | "image" | "audio"; name: string; size: number; duration?: number };
/** Manual mode: stream a file to /api/uploads (raw body, XHR for progress). */
export function uploadFile(file: File, onProgress?: (pct: number) => void): Promise<Upload> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("POST", "/api/uploads");
    x.setRequestHeader("x-filename", encodeURIComponent(file.name));
    if (WS) x.setRequestHeader("x-workspace", WS);
    x.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.round((e.loaded / e.total) * 100));
    x.onload = () => {
      let d: Record<string, unknown> = {};
      try { d = JSON.parse(x.responseText); } catch { /* non-JSON error page */ }
      if (x.status >= 200 && x.status < 300) resolve(d as Upload); else reject(new Error((d.error as string) || `Upload failed (HTTP ${x.status})`));
    };
    x.onerror = () => reject(new Error("Upload failed (network)"));
    x.send(file);
  });
}
