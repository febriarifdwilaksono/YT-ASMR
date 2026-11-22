import { similarity } from "./similar";

/**
 * Micro-niche angles and title formulas, so every video on a channel targets a different long-tail search
 * (who listens, why, when) instead of reworded copies of one title. Each new video gets an angle + formula
 * the channel's recent titles have not used yet.
 */
export type TitleAngle = { key: string; audience: string; words: string[] };

export const ANGLES: TitleAngle[] = [
  { key: "insomnia", audience: "people who can't fall asleep / insomnia nights", words: ["insomnia", "can't sleep", "cant sleep"] },
  { key: "study", audience: "studying and deep focus sessions", words: ["study", "studying", "focus"] },
  { key: "anxiety", audience: "calming anxiety and an overthinking mind at night", words: ["anxiety", "overthinking", "stress"] },
  { key: "baby", audience: "babies and toddlers falling asleep (parents' search)", words: ["baby", "babies", "toddler", "newborn"] },
  { key: "tinnitus", audience: "masking tinnitus / ringing ears", words: ["tinnitus", "ringing"] },
  { key: "noise", audience: "blocking noisy neighbors, traffic or a snoring partner", words: ["block", "noisy", "neighbor", "snoring", "masking"] },
  { key: "reading", audience: "reading a book with cozy background ambience", words: ["reading", "read"] },
  { key: "work", audience: "work-from-home productivity background", words: ["work", "productivity", "office"] },
  { key: "meditation", audience: "meditation, breathing and mindfulness", words: ["meditation", "meditate", "mindful", "breath"] },
  { key: "nap", audience: "a short power nap / afternoon rest", words: ["nap", "rest"] },
  { key: "dayshift", audience: "night-shift workers sleeping during the day", words: ["night shift", "daytime sleep", "day sleep"] },
  { key: "adhd", audience: "ADHD focus and calming a busy brain", words: ["adhd", "busy brain"] },
  { key: "relax", audience: "unwinding after a long day / evening wind-down", words: ["unwind", "wind down", "long day", "after work"] },
  { key: "cozy", audience: "cozy-vibes / hygge ambience lovers", words: ["cozy", "hygge", "comfy"] },
  { key: "travel", audience: "escaping to a far-away place in sound (armchair travel)", words: ["escape", "getaway", "travel", "journey"] },
  { key: "fastsleep", audience: "falling asleep fast / within minutes", words: ["fall asleep fast", "in minutes", "instantly", "fast"] },
];

export const FORMULAS = [
  "{Sound} in/at {Place} | {Audience benefit} ({Duration})",
  "{Audience hook}: {Sound} at {Place} · {Duration}",
  "{Emotional promise}… {Sound} on {Place} ({Duration})",
  "{Duration} {Sound} | {Place} at {Time of day / season}",
  "{Question to the listener}? {Sound} at {Place}",
  "{Place} {Sound} Ambience for {Audience benefit}",
];

const has = (t: string, w: string) => t.toLowerCase().includes(w);

/** An angle and formula the recent titles have not used (random among the unused ones, so channels don't all match). */
export function pickAngle(recentTitles: string[], rand: () => number = Math.random) {
  const recent = recentTitles.slice(0, 12);
  const unused = ANGLES.filter((a) => !recent.some((t) => a.words.some((w) => has(t, w))));
  const pool = unused.length ? unused : ANGLES;
  const angle = pool[Math.floor(rand() * pool.length)];
  const formula = FORMULAS[(recent.length + Math.floor(rand() * FORMULAS.length)) % FORMULAS.length];
  return { angle, formula };
}

/** First 3 meaningful words, lowercased: two titles that open the same way look like copies in search results. */
export function opening(t: string) {
  return t.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !["the", "and", "for", "with", "from", "into"].includes(w)).slice(0, 3).join(" ");
}

/** Why a title is too close to the channel's existing ones, or null when it is distinct enough. */
export function titleClash(title: string, others: string[]): string | null {
  const op = opening(title);
  for (const o of others) {
    const s = similarity(title, o);
    if (s >= 0.4) return `${Math.round(s * 100)}% same words as "${o}"`;
    if (op && op === opening(o)) return `opens like "${o}"`;
  }
  return null;
}

export const TITLE_MAX = 70, TITLE_MIN = 55;
/** Fit to ≤70 chars at a word boundary (no "…": a cut-off title looks cheap in search), dangling separators removed. */
export function fitTitle(t: string, max = TITLE_MAX) {
  let s = t.replace(/\s+/g, " ").trim();
  if (s.length > max) { s = s.slice(0, max + 1); s = s.slice(0, s.lastIndexOf(" ") > 30 ? s.lastIndexOf(" ") : max); }
  return s.replace(/[\s|·:\-–—,(&]+$/, "").replace(/\(([^)]*)$/, "$1").trim();
}

/** A few unused angles to choose from: the Director keeps only one that honestly fits the concept (no "for babies" on a thunderstorm). */
export function angleChoices(recentTitles: string[], n = 3, rand: () => number = Math.random) {
  const recent = recentTitles.slice(0, 12);
  const unused = ANGLES.filter((a) => !recent.some((t) => a.words.some((w) => has(t, w))));
  const pool = [...(unused.length >= n ? unused : ANGLES)];
  const out: TitleAngle[] = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  return out;
}

// words any honest sleep-ambience title may use without them appearing in the concept
const GENERIC = new Set(("a an the of on in at for and to with by from into under over near inside outside while you your can't cant can sleep sleeping asleep fall falling fast deep relax relaxing relaxation calm calming soothing gentle soft peaceful cozy cosy comfy ambience ambient atmosphere sound sounds noise white brown pink asmr hour hours hr hrs minute minutes min night nights evening morning day study studying focus work reading read meditation meditate nap rest stress anxiety insomnia baby babies toddler tinnitus block blocking noisy neighbor neighbors adhd unwind wind down long after escape getaway journey travel instantly minutes background mind brain overthinking productivity mindful breathing better quiet heavy light steady soft real ultimate perfect best").split(" "));
const stem = (w: string) => w.replace(/(ing|es|s)$/, "");

/** Content words of the title (place, sound, object) that appear nowhere in the concept/scenes: the title would promise something the video doesn't show. */
export function offConcept(title: string, source: string) {
  const src = source.toLowerCase();
  return title.toLowerCase().replace(/[^a-z\s']/g, " ").split(/\s+/)
    .filter((w) => w.length > 2 && !GENERIC.has(w) && !src.includes(stem(w)));
}
