/**
 * YouTube metadata rules (Data API v3, videos resource): title ≤ 100 characters, description ≤ 5000 bytes,
 * no "<" or ">" in either, tags ≤ 500 characters in total (commas count, a tag with spaces counts its quotes).
 * Breaking any of them makes YouTube reject the upload with HTTP 400 after a full render, so everything is cleaned here.
 */
const strip = (s: string) => s.replace(/[<>]/g, "").replace(/\s+\n/g, "\n");

export function cleanTitle(t: string) {
  const s = strip(t).replace(/\s+/g, " ").trim();
  return Array.from(s).slice(0, 100).join("").trim() || "Ambient sounds";
}

/** Cut to `max` UTF-8 bytes without splitting a character; prefers cutting at a line break. */
export function cutBytes(s: string, max: number) {
  if (Buffer.byteLength(s, "utf8") <= max) return s;
  let out = "";
  for (const ch of s) { if (Buffer.byteLength(out + ch, "utf8") > max) break; out += ch; }
  const nl = out.lastIndexOf("\n");
  return (nl > max * 0.8 ? out.slice(0, nl) : out).trimEnd();
}

export function cleanDescription(d: string) { return cutBytes(strip(d).trim(), 5000); }

/** Dedupe, drop empty/invalid tags and keep adding while the 500-character budget allows. */
export function cleanTags(tags: string[]) {
  const out: string[] = [];
  const seen = new Set<string>();
  let used = 0;
  for (const raw of tags) {
    const t = strip(String(raw)).replace(/[,"]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
    if (!t || seen.has(t.toLowerCase())) continue;
    const cost = t.length + (t.includes(" ") ? 2 : 0) + (out.length ? 1 : 0);
    if (used + cost > 500) continue;
    out.push(t); seen.add(t.toLowerCase()); used += cost;
  }
  return out;
}

const stamp = (sec: number) => {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = Math.floor(sec % 60);
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
};

/**
 * Chapter list for the description ("00:00 Title" lines). YouTube shows chapters when the first is 00:00,
 * there are at least 3, they ascend and each lasts at least 10 s. Returns "" when that can't be met.
 */
export function chapterBlock(chapters: { title: string; seconds: number }[]) {
  if (chapters.length < 3 || chapters.some((c) => c.seconds < 10)) return "";
  let at = 0;
  const lines = chapters.map((c, i) => { const l = `${stamp(at)} ${cleanTitle(c.title || `Part ${i + 1}`)}`; at += c.seconds; return l; });
  return "Chapters\n" + lines.join("\n");
}

/** Replace any timestamps the AI wrote (often wrong) with exact chapters computed from the real scene lengths. */
export function withChapters(description: string, chapters: { title: string; seconds: number }[]) {
  const block = chapterBlock(chapters);
  if (!block) return description;
  const kept = description.split("\n").filter((l) => !/^\s*\(?\d{1,2}:\d{2}(:\d{2})?\)?(\s|$)/.test(l) && !/^\s*(chapters?|timestamps?)\s*:?\s*$/i.test(l));
  const text = cutBytes(kept.join("\n").replace(/\n{3,}/g, "\n\n").trim(), 5000 - Buffer.byteLength(block, "utf8") - 2);
  return `${text}\n\n${block}`;
}
