/** Word-overlap similarity (Jaccard on meaningful words), 0..1. Used to catch look-alike titles and concepts. */
const STOP = new Set(["a", "an", "the", "of", "on", "in", "at", "for", "and", "to", "with", "by", "hour", "hours", "hrs", "hr", "sleep", "sounds", "sound", "deep", "asmr", "relax", "relaxing", "2", "1", "3", "10", "s"]);
const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w)).map((w) => w.replace(/s$/, "")));
export function similarity(a: string, b: string) {
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / (A.size + B.size - n);
}
/** The most similar earlier text and its score. */
export function mostSimilar(text: string, others: string[]) {
  let best = { text: "", score: 0 };
  for (const o of others) { const s = similarity(text, o); if (s > best.score) best = { text: o, score: s }; }
  return best;
}
