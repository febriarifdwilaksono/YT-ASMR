import { findNiche, categorize, type Category } from "./niches";

/**
 * Offline concept generator (used when no AI provider answers). Always built around the niche name,
 * with a random place / time / atmosphere so consecutive videos differ.
 */
const pick = <T,>(a: T[], r: () => number) => a[Math.floor(r() * a.length)];

const SETTINGS: Partial<Record<Category, { places: string[]; scenes: string[] }>> = {
  "Nature & Weather": {
    places: ["a secluded pine cabin", "a mossy rainforest lodge", "a lighthouse keeper's cottage", "a mountain hut above the clouds", "a Japanese ryokan by a river", "a stone farmhouse in the highlands", "a canvas tent in an old-growth forest"],
    scenes: ["close-up of the window glass", "the covered porch", "the forest canopy", "a cozy bed by the window", "the path outside", "the roof edge and gutter", "the view across the valley"],
  },
  "Ambience & Noise": {
    places: ["a quiet night train cabin", "an empty late-night library", "a cozy attic study", "a spaceship sleeping quarters", "a warm laundromat at midnight", "a small café after closing"],
    scenes: ["wide view of the room", "close-up of the main source of the sound", "a desk lamp corner", "the window at night", "a soft armchair"],
  },
  "Sound Healing & Music": {
    places: ["a candle-lit meditation room", "a wooden temple hall", "a stone cave with natural reverb", "a sunrise terrace above the sea", "a glass dome in a snowy forest"],
    scenes: ["the instrument close-up", "the whole room in soft light", "hands playing gently", "light beams through incense smoke", "the view outside"],
  },
};
const GENERIC = {
  places: ["a calm, softly lit studio", "a cozy wooden room at night", "a minimalist desk by a rainy window", "a warm vintage workshop"],
  scenes: ["a wide establishing shot", "an intimate close-up", "a detail macro shot", "an overhead top-down view", "a low-angle cozy corner", "a window-light side angle"],
};
const TIMES = ["at midnight", "at blue hour", "just before dawn", "on a slow Sunday morning", "late in the evening", "in deep winter", "in late autumn"];
const MOODS = ["warm amber light against cold blue outside", "soft candle glow", "misty and muted colors", "moonlight and lamp light", "golden low sun"];

export function templateConcept(niche: string, scenes: number, seed = Date.now()): string {
  let x = seed % 2147483647 || 1;
  const r = () => ((x = (x * 16807) % 2147483647) / 2147483647);
  const cat = findNiche(niche)?.category ?? categorize(niche);
  const set = SETTINGS[cat] ?? GENERIC;
  const shots = [...set.scenes].sort(() => r() - 0.5).slice(0, scenes);
  while (shots.length < scenes) shots.push(pick(GENERIC.scenes, r));
  return `${niche} in ${pick(set.places, r)} ${pick(TIMES, r)}, ${pick(MOODS, r)}. The sound is the star: rich, realistic ${niche.toLowerCase()} layers that make the listener feel physically there. ${scenes} scenes: ${shots.join(", ")}.`;
}

/** True when the concept clearly stays on the niche (mentions one of its meaningful words). */
export function onNiche(concept: string, niche: string): boolean {
  const words = niche.toLowerCase().replace(/asmr/g, "").split(/[^a-z]+/).filter((w) => w.length > 3 && !["sounds", "sound", "with", "from", "into", "hours"].includes(w));
  const c = concept.toLowerCase();
  const stem = (w: string) => { const x = w.replace(/(ing|ers|er|es|ed|s)$/, ""); return x.length >= 4 ? x : w; };
  return words.length === 0 || words.some((w) => c.includes(stem(w)));
}
