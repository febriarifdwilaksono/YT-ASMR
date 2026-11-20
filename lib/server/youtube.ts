import fs from "fs";

// Overridable for testing against a local fake; defaults are Google's real endpoints.
export const G = {
  token: process.env.GOOGLE_TOKEN_URL || "https://oauth2.googleapis.com/token",
  yt: process.env.YT_API_BASE || "https://www.googleapis.com/youtube/v3",
  yta: process.env.YTA_API_BASE || "https://youtubeanalytics.googleapis.com/v2",
};
export interface YtCreds { refreshToken?: string; clientId?: string; clientSecret?: string }

export async function accessToken(c: YtCreds) {
  const r = await fetch(G.token, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: c.clientId!, client_secret: c.clientSecret!, refresh_token: c.refreshToken!, grant_type: "refresh_token" }),
  });
  if (!r.ok) throw new Error(`Google OAuth ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return (await r.json()).access_token as string;
}

/** Next prime-time slot (default 21:00 America/New_York), at least 1h from now. */
export function nextPrimeTime(hour = 21, tz = "America/New_York") {
  const now = new Date();
  for (let d = 0; d < 3; d++) {
    const day = new Date(now.getTime() + d * 864e5);
    const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(day);
    // find the UTC instant whose wall-clock in tz is ymd hour:00
    const guess = new Date(`${ymd}T${String(hour).padStart(2, "0")}:00:00Z`);
    const offH = Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(guess)) - hour;
    const at = new Date(guess.getTime() - offH * 36e5);
    if (at.getTime() - now.getTime() > 36e5) return at;
  }
  return new Date(now.getTime() + 864e5);
}

export async function upload(opts: {
  creds: YtCreds; file: string; thumb?: string; title: string; description: string; tags: string[];
  publishAt?: Date; synthetic: boolean; categoryId?: string; language?: string;
}, log: (m: string) => void, progress: (p: number) => void) {
  const c = opts.creds;
  if (!c.refreshToken || !c.clientId || !c.clientSecret) {
    log("youtube   ⚠ channel not connected → skipped upload (file kept locally)");
    progress(100);
    return null;
  }
  const token = await accessToken(c);
  const size = fs.statSync(opts.file).size;
  const meta = {
    snippet: { title: opts.title, description: opts.description, tags: opts.tags, categoryId: opts.categoryId ?? "22", defaultLanguage: opts.language, defaultAudioLanguage: opts.language },
    status: {
      privacyStatus: "private", selfDeclaredMadeForKids: false, containsSyntheticMedia: opts.synthetic,
      ...(opts.publishAt ? { publishAt: opts.publishAt.toISOString() } : {}),
    },
  };
  const init = await fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Length": String(size), "X-Upload-Content-Type": "video/mp4" },
    body: JSON.stringify(meta),
  });
  if (!init.ok) throw new Error(`YouTube init ${init.status}: ${(await init.text()).slice(0, 300)}`);
  const url = init.headers.get("location")!;

  // upload in 32MB chunks so 2h 4K files (10GB+) don't need to sit in memory
  const CHUNK = 32 * 1024 * 1024;
  const fd = fs.openSync(opts.file, "r");
  let sent = 0, videoId = "";
  try {
    while (sent < size) {
      const len = Math.min(CHUNK, size - sent);
      const buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, sent);
      const r = await fetch(url, { method: "PUT", headers: { "Content-Length": String(len), "Content-Range": `bytes ${sent}-${sent + len - 1}/${size}` }, body: buf });
      if (r.status === 308) { sent += len; progress((sent / size) * 95); continue; }
      if (!r.ok) throw new Error(`YouTube upload ${r.status}: ${(await r.text()).slice(0, 200)}`);
      videoId = (await r.json()).id; sent = size;
    }
  } finally { fs.closeSync(fd); }
  log(`youtube   ✓ uploaded id=${videoId}${opts.publishAt ? ` · scheduled ${opts.publishAt.toISOString()}` : " · private draft"}`);

  if (opts.thumb) {
    const t = await fetch(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${videoId}`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "image/jpeg" }, body: fs.readFileSync(opts.thumb) });
    log(t.ok ? "youtube   ✓ custom thumbnail set" : `youtube   ⚠ thumbnail failed (${t.status}) — channel may need phone verification`);
  }
  progress(100);
  return videoId;
}
