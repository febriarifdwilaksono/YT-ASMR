import fs from "fs";
import { cleanTitle, cleanDescription, cleanTags } from "@/lib/youtube-meta";
import { checkStop } from "./job-context";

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

export class YtScopeError extends Error {}

/** Change title/description/tags of an uploaded video. Needs the youtube.force-ssl scope (granted on Connect). */
export async function updateVideoMeta(c: YtCreds, videoId: string, meta: { title: string; description: string; tags: string[] }) {
  const tok = await accessToken(c);
  const H = { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" };
  const cur = await fetch(`${G.yt}/videos?part=snippet&id=${encodeURIComponent(videoId)}`, { headers: H });
  if (cur.status === 403) throw new YtScopeError("YouTube did not allow reading this video. Reconnect the channel (Settings → YouTube Accounts) to grant edit access.");
  const item = (await cur.json()).items?.[0];
  if (!item) throw new Error(`Video ${videoId} not found on this channel (deleted on YouTube?).`);
  const snippet = { ...item.snippet, title: meta.title, description: meta.description, tags: meta.tags };
  delete snippet.thumbnails; delete snippet.localized; delete snippet.publishedAt; delete snippet.channelId; delete snippet.channelTitle; delete snippet.liveBroadcastContent;
  const r = await fetch(`${G.yt}/videos?part=snippet`, { method: "PUT", headers: H, body: JSON.stringify({ id: videoId, snippet }) });
  if (r.status === 403) {
    const t = await r.text();
    if (/insufficient|scope|permission/i.test(t)) throw new YtScopeError("Saved in AuraFlow, but YouTube needs edit permission: reconnect the channel once (Settings → YouTube Accounts → Connect with Google), then save again.");
    throw new Error(`YouTube update 403: ${t.slice(0, 200)}`);
  }
  if (!r.ok) throw new Error(`YouTube update ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

export { nextPrimeTime } from "@/lib/schedule";

/** Replace the thumbnail of an uploaded video (custom thumbnails need a phone-verified channel). */
export async function setThumbnail(c: YtCreds, videoId: string, file: string) {
  const r = await fetch(`${process.env.YT_UPLOAD_BASE || "https://www.googleapis.com/upload/youtube/v3"}/thumbnails/set?videoId=${encodeURIComponent(videoId)}`, { method: "POST", headers: { Authorization: `Bearer ${await accessToken(c)}`, "Content-Type": file.endsWith(".png") ? "image/png" : "image/jpeg" }, body: fs.readFileSync(file) });
  if (!r.ok) {
    const t = (await r.text()).slice(0, 200);
    throw new Error(r.status === 403 ? `YouTube refused the thumbnail (403): the channel must be phone-verified for custom thumbnails (youtube.com/verify). ${t}` : `YouTube thumbnail ${r.status}: ${t}`);
  }
}

/**
 * Publish now (public), schedule (private + publishAt) or make private again. videos.update replaces the whole
 * status part, so the current status is read first and only privacy/publishAt are changed (keeps made-for-kids,
 * synthetic-media disclosure, license...). Needs the youtube.force-ssl scope.
 */
export async function setVideoStatus(c: YtCreds, videoId: string, to: { privacy: "public" | "private" | "unlisted"; publishAt?: Date }) {
  const tok = await accessToken(c);
  const H = { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" };
  const cur = await fetch(`${G.yt}/videos?part=status&id=${encodeURIComponent(videoId)}`, { headers: H });
  if (cur.status === 403) throw new YtScopeError("YouTube did not allow reading this video. Reconnect the channel (Settings → YouTube Accounts) to grant edit access.");
  const item = (await cur.json()).items?.[0];
  if (!item) throw new Error(`Video ${videoId} not found on this channel (deleted on YouTube?).`);
  // send back only the writable status fields (read-only ones like uploadStatus or madeForKids can make the update fail)
  const cur0 = item.status || {};
  const status: Record<string, unknown> = { privacyStatus: to.privacy };
  for (const k of ["license", "embeddable", "publicStatsViewable", "selfDeclaredMadeForKids", "containsSyntheticMedia"]) if (cur0[k] !== undefined) status[k] = cur0[k];
  if (to.publishAt) {
    if (to.publishAt.getTime() < Date.now() + 15 * 60e3) throw new Error("Pick a time at least 15 minutes from now.");
    status.privacyStatus = "private"; status.publishAt = to.publishAt.toISOString();
  }
  const r = await fetch(`${G.yt}/videos?part=status`, { method: "PUT", headers: H, body: JSON.stringify({ id: videoId, status }) });
  if (r.status === 403) {
    const t = await r.text();
    if (/insufficient|scope|permission/i.test(t)) throw new YtScopeError("YouTube needs edit permission: reconnect the channel once (Settings → YouTube Accounts → Connect with Google), then try again.");
    throw new Error(`YouTube status update 403: ${t.slice(0, 200)}`);
  }
  if (!r.ok) throw new Error(`YouTube status update ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return (await r.json()).status as { privacyStatus: string; publishAt?: string };
}

/** Where an interrupted upload can continue: Google's resumable session URL (valid about a week) for this file size. */
export interface UploadSession { get(): { url: string; size: number } | undefined; set(v: { url: string; size: number } | undefined): void }

const UPLOAD_BASE = () => process.env.YT_UPLOAD_BASE || "https://www.googleapis.com/upload/youtube/v3";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Google's 308 "Range: bytes=0-N" header → next byte to send. */
const nextByte = (r: Response) => { const m = r.headers.get("range")?.match(/bytes=0-(\d+)/); return m ? Number(m[1]) + 1 : 0; };

/**
 * Resumable upload. Network errors and 5xx are retried with backoff; after each error Google is asked how much
 * it has, so the upload continues from there instead of from byte 0. The session URL is stored (session.set) so a
 * job Resume after a crash or restart continues the same upload too.
 */
export async function upload(opts: {
  creds: YtCreds; file: string; thumb?: string; title: string; description: string; tags: string[];
  publishAt?: Date; synthetic: boolean; categoryId?: string; language?: string; session?: UploadSession;
}, log: (m: string) => void, progress: (p: number) => void) {
  const c = opts.creds;
  if (!c.refreshToken || !c.clientId || !c.clientSecret) {
    log("youtube   ⚠ channel not connected → skipped upload (file kept locally)");
    progress(100);
    return null;
  }
  const size = fs.statSync(opts.file).size;
  const title = cleanTitle(opts.title), description = cleanDescription(opts.description), tags = cleanTags(opts.tags);
  let url = opts.session?.get()?.size === size ? opts.session.get()!.url : "";
  let sent = 0, videoId = "";

  // ask Google how many bytes of this session it already has (also tells us when it is complete)
  const status = async () => {
    const r = await fetch(url, { method: "PUT", headers: { "Content-Length": "0", "Content-Range": `bytes */${size}` } });
    if (r.status === 308) return { next: nextByte(r) };
    if (r.ok) return { id: (await r.json()).id as string };
    if (r.status === 404 || r.status === 410) return { expired: true };
    throw new Error(`YouTube upload status ${r.status}`);
  };
  if (url) {
    const st = await status().catch(() => ({ expired: true } as { expired?: boolean; next?: number; id?: string }));
    if (st.id) videoId = st.id;
    else if (st.expired) { url = ""; opts.session?.set(undefined); }
    else { sent = st.next ?? 0; log(`youtube   ↻ continuing upload at ${(sent / 1048576).toFixed(0)} of ${(size / 1048576).toFixed(0)} MB`); }
  }
  if (!url && !videoId) {
    const token = await accessToken(c);
    const meta = {
      snippet: { title, description, tags, categoryId: opts.categoryId ?? "22", defaultLanguage: opts.language, defaultAudioLanguage: opts.language },
      status: {
        privacyStatus: "private", selfDeclaredMadeForKids: false, containsSyntheticMedia: opts.synthetic,
        ...(opts.publishAt ? { publishAt: opts.publishAt.toISOString() } : {}),
      },
    };
    const init = await fetch(`${UPLOAD_BASE()}/videos?uploadType=resumable&part=snippet,status`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Length": String(size), "X-Upload-Content-Type": "video/mp4" },
      body: JSON.stringify(meta),
    });
    if (!init.ok) {
      const t = (await init.text()).slice(0, 300);
      if (init.status === 403 && /quota/i.test(t)) throw new Error("YouTube upload quota for today is used up. It resets at midnight Pacific time: press Resume after that (the render is kept).");
      throw new Error(`YouTube init ${init.status}: ${t}`);
    }
    url = init.headers.get("location")!;
    opts.session?.set({ url, size });
  }

  // 32 MB chunks (a multiple of 256 KB, as Google requires) so 10 GB+ files never sit in memory
  const CHUNK = 32 * 1024 * 1024;
  const fd = fs.openSync(opts.file, "r");
  let fails = 0;
  try {
    while (!videoId && sent < size) {
      checkStop();
      const len = Math.min(CHUNK, size - sent);
      const buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, sent);
      try {
        const r = await fetch(url, { method: "PUT", headers: { "Content-Length": String(len), "Content-Range": `bytes ${sent}-${sent + len - 1}/${size}` }, body: buf });
        // 308 without a Range header = Google kept nothing yet: start again from byte 0
        if (r.status === 308) { sent = r.headers.get("range") ? nextByte(r) : 0; fails = 0; progress((sent / size) * 95); continue; }
        if (r.ok) { videoId = (await r.json()).id; break; }
        if (r.status === 404 || r.status === 410) { opts.session?.set(undefined); throw Object.assign(new Error("YouTube upload session expired. Press Resume to start the upload again."), { fatal: true }); }
        if (r.status < 500) throw Object.assign(new Error(`YouTube upload ${r.status}: ${(await r.text()).slice(0, 200)}`), { fatal: true });
        throw new Error(`YouTube upload ${r.status}`);
      } catch (e) {
        if ((e as { fatal?: boolean }).fatal || ++fails > 8) throw e;
        const wait = Math.min(120e3, 2000 * 2 ** fails);
        log(`youtube   ⚠ upload interrupted (${(e as Error).message.slice(0, 80)}), retry ${fails}/8 in ${Math.round(wait / 1000)}s`);
        await sleep(wait);
        const st = await status().catch(() => null); // where did Google stop?
        if (st && "id" in st && st.id) videoId = st.id;
        else if (st && "next" in st && st.next !== undefined) sent = st.next;
      }
    }
  } finally { fs.closeSync(fd); }
  // The session is NOT cleared here: the caller clears it after it has saved the video id. If anything fails before
  // that, a Resume asks Google about the same session, gets the finished video id back and never uploads twice.
  log(`youtube   ✓ uploaded id=${videoId}${opts.publishAt ? ` · scheduled ${opts.publishAt.toISOString()}` : " · private draft"}`);

  if (opts.thumb) {
    // fresh token: a big upload can take longer than the 1-hour lifetime of the first one. Never fails the upload.
    for (let attempt = 0; attempt < 3; attempt++) {
      let t: Response | null = null;
      try { t = await fetch(`${UPLOAD_BASE()}/thumbnails/set?videoId=${videoId}`, { method: "POST", headers: { Authorization: `Bearer ${await accessToken(c)}`, "Content-Type": "image/jpeg" }, body: fs.readFileSync(opts.thumb) }); }
      catch { t = null; }
      if (t?.ok) { log("youtube   ✓ custom thumbnail set"); break; }
      if (t && t.status < 500 && t.status !== 429) { log(`youtube   ⚠ thumbnail failed (${t.status}): custom thumbnails need a phone-verified channel (youtube.com/verify)`); break; }
      if (attempt === 2) log("youtube   ⚠ thumbnail failed after 3 tries: change it later in the job panel or YouTube Studio");
      else await sleep(5000);
    }
  }
  progress(100);
  return videoId;
}
