import { findNiche, categorize, type Category } from "./niches";

/** Category of a listed niche, or inferred from keywords for custom niche text. */
const categoryOf = (niche: string): Category => findNiche(niche)?.category ?? categorize(niche);

/**
 * Sound-design knowledge used to write audio prompts that sound like a real, high-end ASMR/field recording.
 * Two uses: (1) a brief for the AI Director so it writes prompts like a sound engineer,
 * (2) enhanceSoundPrompt() which appends the missing technical descriptors to every generated prompt.
 * Background and sources: docs/SOUND-DESIGN.md.
 */

/** The vocabulary, with what each term does for the listener. Used in the director brief and the docs. */
export const GLOSSARY: { term: string; fn: string }[] = [
  { term: "Proximity effect", fn: "Bass/low-mid boost when a directional mic is very close (2–15 cm). Makes whispers, brushes and mouth sounds warm, full and intimate, as if right at your ear." },
  { term: "Ultra-low noise floor", fn: "No hiss, hum or preamp noise under the sound (silence below about -90 dBFS). Quiet ASMR detail stays clean; no fatigue over 1–2 hours." },
  { term: "High detail & transient response", fn: "Fast, sharp attack of each tap, crunch, droplet or click is preserved (no smearing). Gives the crisp, tingly 'you can almost touch it' quality." },
  { term: "Binaural recording (dummy head, HRTF)", fn: "Recorded with mics inside a model head's ears so timing, level and ear-shape cues are captured. On headphones the sound is outside your head: left/right, front/back, near/far." },
  { term: "Stereo separation / wide stereo image", fn: "Clear, different content in left and right (decorrelated). Makes the space feel wide and enveloping instead of a flat sound in the middle." },
  { term: "ORTF / XY / spaced-pair (AB) stereo", fn: "Classic stereo mic setups. ORTF = natural width for field recordings, XY = tight and mono-safe for close objects, AB = very spacious for rooms, rain and music." },
  { term: "Close-miking vs. perspective", fn: "Distance of the mic. Close = intimate texture, dry. Mid/far = the sound sits in a place with air. Mixing a close detail layer over a distant bed gives depth." },
  { term: "Room tone / early reflections", fn: "The first echoes from walls, roof and floor. They tell the brain the size and material of the place (wooden cabin, tiled kitchen, cave)." },
  { term: "Reverb tail / RT60 / natural decay", fn: "How long a sound rings out in the space. Long decay for singing bowls and halls, short and dry for whispers and tapping." },
  { term: "Air absorption / distance cues", fn: "Far sounds lose high frequencies and get softer and more reverberant. Used to put thunder far away and drips close by." },
  { term: "Spectral balance (pink / brown tilt)", fn: "How energy is spread from low to high. Brown/pink-tilted ambience feels warm and sleepy; too much 3–6 kHz feels harsh." },
  { term: "Sub-bass / low-frequency extension", fn: "Deep rumble below 60 Hz (thunder, ocean, engines). Felt as much as heard; makes big sounds physical." },
  { term: "Dynamic range (natural, not over-compressed)", fn: "Difference between soft and loud moments. Natural variation sounds real; squashed audio sounds artificial and tiring." },
  { term: "Textural detail / material specificity", fn: "Naming the exact surface (tin roof, pine needles, ceramic mug, kraft paper). Material decides the timbre and is the biggest realism cue." },
  { term: "Contact mic / hydrophone", fn: "Mics that pick up vibration through solids or water. Give the inside-the-object sound of purring, ice cracking, underwater bubbles." },
  { term: "Seamless loop (no gaps, no fades)", fn: "Beginning and end match so a bed can repeat for hours without an audible seam or level jump." },
  { term: "Sibilance / plosive control (de-essing, pop filter)", fn: "Removes sharp 's' hiss and 'p' bursts so whispers stay soft and pleasant at high volume." },
  { term: "Phase coherence / mono compatibility", fn: "Left and right don't cancel each other; the sound stays full on phone speakers and mono." },
  { term: "Movement / 3D panning", fn: "Sources that slowly move around the listener (left to right, behind, closer). Strong 'someone is here with me' and tingle effect." },
  { term: "No clipping, no artifacts", fn: "No distortion, digital crackle, metallic AI artifacts or sudden cuts that break immersion." },
];

export interface SoundProfile {
  label: string;
  mic: string;          // recording technique
  perspective: string;  // distance / placement
  space: string;        // the acoustic space
  spectrum: string;     // frequency focus
  dynamics: string;
  stereo: string;
  avoid: string;        // what ruins realism for this niche
  bed: string[];        // descriptors appended to continuous bed prompts
  trigger: string[];    // descriptors appended to one-shot trigger prompts
  mix: { bedDb: [number, number]; triggerDb: [number, number] };
}
export interface Master {
  /** high-pass (Hz): removes inaudible rumble/DC; low for sub-bass niches */
  hp: number;
  /** cut (dB, negative) around 3.5-5 kHz where long listening gets harsh */
  deharsh: number;
  /** stereo width for the mix: 1 = unchanged, 1.2 = wider */
  width: number;
  /** gentle low-pass (Hz) for warm, sleepy niches; 0 = off */
  lp: number;
  /** air absorption on far triggers: share of trigger hits placed far away (0-1) */
  farShare: number;
  /** slow natural rise and fall of each ambience bed (± dB over 15-110 s, like real rain or wind); 0 = constant */
  drift: number;
}
export const DEFAULT_MASTER: Master = { hp: 30, deharsh: -2, width: 1.15, lp: 0, farShare: 0.4, drift: 1 };
const MASTER: Partial<Record<Category, Partial<Master>>> = {
  "Nature & Weather": { hp: 20, width: 1.25, farShare: 0.55, drift: 2 },
  "Ambience & Noise": { hp: 20, deharsh: -3, width: 1.2, lp: 14000, farShare: 0.5, drift: 0 },
  "Whisper & Vocal": { hp: 60, deharsh: -3, width: 1.0, farShare: 0, drift: 0 },
  Roleplay: { hp: 50, deharsh: -2.5, width: 1.05, farShare: 0.1, drift: 0.5 },
  "Food & Mukbang": { hp: 50, deharsh: -1.5, width: 1.05, farShare: 0, drift: 0 },
  "Tapping & Tactile": { hp: 40, deharsh: -1, width: 1.1, farShare: 0, drift: 0 },
  "Beauty & Body Care": { hp: 50, deharsh: -3, width: 1.05, farShare: 0, drift: 0 },
  "Sound Healing & Music": { hp: 25, deharsh: -1.5, width: 1.25, farShare: 0.3 },
  "Animals & Pets": { hp: 25, width: 1.1, farShare: 0.3, drift: 1.5 },
};
/** Mastering settings for a niche (category defaults + overrides). */
export const masterFor = (niche: string): Master => ({ ...DEFAULT_MASTER, ...(MASTER[categoryOf(niche)] || {}) });

/** ffmpeg audio filter chain for the final master (EQ part; stereo in stereoStage, loudness at the end of render). */
export function masterFilter(m: Master): string {
  const f = [`highpass=f=${m.hp}:p=2`];
  if (m.deharsh < 0) f.push(`equalizer=f=4200:t=q:w=1.1:g=${m.deharsh}`);
  if (m.lp > 0) f.push(`lowpass=f=${m.lp}:p=1`);
  return f.join(",");
}

/**
 * Stereo like a real field recording (measured on a reference recording: left/right correlation 0.99 below 200 Hz,
 * about 0 above 5 kHz). The mix is split in 3 bands that add back up exactly (Linkwitz-Riley crossover):
 *  - below 150 Hz: mono (both ears hear the same bass; panned or phasey bass sounds fake and tiring)
 *  - 150 Hz - 2.5 kHz: width as set for the niche
 *  - above 2.5 kHz: width + decorrelated left/right (open, airy space) for wide niches
 */
export function stereoStage(m: Master, input: string, output: string): string {
  const wide = m.width !== 1 ? `extrastereo=m=${m.width}:c=false` : "anull";
  const air = m.width >= 1.15 ? `adecorrelate=stages=6:seed=7,${wide}` : wide;
  return [
    `[${input}]acrossover=split='150 2500':order=4th[xlo][xmid][xhi]`,
    `[xlo]pan=stereo|c0=0.5*c0+0.5*c1|c1=0.5*c0+0.5*c1[xlo2]`,
    `[xmid]${wide}[xmid2]`,
    `[xhi]${air}[xhi2]`,
    `[xlo2][xmid2][xhi2]amix=inputs=3:normalize=0[${output}]`,
  ].join(";");
}

/** Slow natural rise and fall of a bed (two slow waves, seeded per bed so beds move independently). "" when off. */
export function bedDrift(db: number, seed: number): string {
  if (!(db > 0)) return "";
  const r = (k: number) => { const x = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
  const p1 = (40 + r(1) * 70).toFixed(1), p2 = (15 + r(2) * 22).toFixed(1), f1 = (r(3) * 6.283).toFixed(2), f2 = (r(4) * 6.283).toFixed(2);
  return `,volume=eval=frame:volume='pow(10,${db}*(0.6*sin(2*PI*t/${p1}+${f1})+0.4*sin(2*PI*t/${p2}+${f2}))/20)'`;
}

/** One profile per niche category (14 categories cover all 728 niches). */
export const CATEGORY_PROFILES: Record<Category, SoundProfile> = {
  "Nature & Weather": {
    label: "Outdoor field recording", mic: "binaural dummy head or ORTF pair, field recording with wind protection", perspective: "close detail layer (1-3 m) over a mid-distance bed", space: "real outdoor space with natural reflections from terrain, trees or buildings",
    spectrum: "full range, natural sub-bass for thunder/surf, soft high-frequency air, tamed harsh 3-6 kHz", dynamics: "natural, uncompressed variation in intensity", stereo: "very wide, decorrelated left/right, enveloping 360° field",
    avoid: "music, human voices, traffic, mic wind rumble, birds unless requested, looping seams",
    bed: ["binaural field recording", "wide immersive stereo", "natural depth and distance cues", "uncompressed natural dynamics", "seamless loop"],
    trigger: ["realistic one-shot", "natural distance and air absorption", "crisp transient", "natural decay into the space"],
    mix: { bedDb: [-14, -4], triggerDb: [-16, -4] },
  },
  "Ambience & Noise": {
    label: "Steady-state ambience / noise", mic: "high-end omni or AB pair, steady-state capture", perspective: "listener in the middle of the space", space: "the actual room or machine environment, consistent room tone",
    spectrum: "smooth spectral balance, warm pink/brown tilt, no tonal whistles or peaks", dynamics: "constant level, no sudden events", stereo: "wide and decorrelated, no phasing",
    avoid: "sudden loud events, tonal beeps, voices, music, level pumping",
    bed: ["steady constant level", "smooth warm spectrum", "decorrelated wide stereo", "no tonal peaks", "seamless loop"],
    trigger: ["subtle", "soft attack", "blends into the room tone"],
    mix: { bedDb: [-12, -3], triggerDb: [-22, -12] },
  },
  "Whisper & Vocal": {
    label: "Intimate binaural vocal", mic: "Neumann KU100-style binaural dummy head, 5-15 cm from the ear", perspective: "very close, right at the listener's ear", space: "small acoustically treated room, almost dry",
    spectrum: "warm proximity effect, crisp breath and mouth detail, de-essed sibilance", dynamics: "soft and gentle, no sudden peaks", stereo: "precise left/right ear placement, slow side-to-side movement",
    avoid: "room echo, sibilant hiss, plosive pops, background noise, music",
    bed: ["close-miked binaural", "warm proximity effect", "dry treated room", "ultra-detailed"],
    trigger: ["binaural close to the ear", "proximity warmth", "crisp delicate detail", "soft attack"],
    mix: { bedDb: [-20, -10], triggerDb: [-14, -4] },
  },
  Roleplay: {
    label: "Binaural roleplay scene", mic: "binaural dummy head with the performer moving around it", perspective: "close personal attention, 10-50 cm, moving around the listener", space: "the scenario's room (clinic, shop, library) with its subtle room tone",
    spectrum: "warm and clear, proximity effect on close moments, soft room air", dynamics: "gentle", stereo: "3D movement left, right and behind the listener",
    avoid: "harsh sibilance, loud room echo, music, background chatter",
    bed: ["binaural room tone of the scene", "subtle realistic environment", "low noise floor"],
    trigger: ["binaural 3D movement around the listener", "close personal attention", "realistic handling sounds"],
    mix: { bedDb: [-24, -14], triggerDb: [-14, -4] },
  },
  "Food & Mukbang": {
    label: "Close-miked eating foley", mic: "close condenser or binaural pair 10-20 cm from the mouth/food", perspective: "close and intimate", space: "dry, quiet room",
    spectrum: "crisp high-frequency crunch detail with warm body, no harshness", dynamics: "natural crunch peaks without clipping", stereo: "centered with gentle stereo width",
    avoid: "talking, music, room echo, clipping on crunches, excessive lip smacking",
    bed: ["quiet dry room tone", "low noise floor"],
    trigger: ["close-miked", "crisp high-detail crunch transients", "dry", "no clipping"],
    mix: { bedDb: [-28, -18], triggerDb: [-10, -2] },
  },
  "Cooking & Drinks": {
    label: "Kitchen foley", mic: "close condenser on the source plus a room pair", perspective: "close detail with light kitchen ambience", space: "real kitchen or café with natural early reflections from tiles and wood",
    spectrum: "sizzle and pour detail in the highs, warm low-mids for simmering", dynamics: "natural", stereo: "moderate width, source near center",
    avoid: "music, talking, harsh extractor-fan hum, clipping",
    bed: ["realistic kitchen ambience", "natural early reflections", "warm and detailed"],
    trigger: ["close-miked foley", "crisp transient detail", "material-specific (ceramic, glass, steel, wood)"],
    mix: { bedDb: [-20, -10], triggerDb: [-12, -3] },
  },
  "Tapping & Tactile": {
    label: "Binaural tactile ASMR", mic: "binaural (3Dio / KU100) or matched small-diaphragm pair 5-20 cm away", perspective: "very close, moving between left and right ear", space: "dry quiet room",
    spectrum: "extreme high-frequency texture detail, hollow resonance of the object", dynamics: "soft to medium taps, natural", stereo: "strong left/right separation, alternating sides",
    avoid: "room echo, background noise, music, clipping on taps",
    bed: ["very quiet dry room tone", "low noise floor"],
    trigger: ["binaural close-up", "high-detail fast transients", "material texture and resonance", "left/right alternation"],
    mix: { bedDb: [-30, -20], triggerDb: [-10, -2] },
  },
  "Satisfying & Crafts": {
    label: "Close craft foley", mic: "close condenser plus contact mic on the material", perspective: "close-up on the hands and material", space: "quiet workshop with a little natural room",
    spectrum: "crisp textures, material resonance, gentle low end", dynamics: "natural", stereo: "moderate width",
    avoid: "music, talking, harsh tool whine, clipping",
    bed: ["quiet workshop room tone", "low noise floor"],
    trigger: ["close-miked", "satisfying crisp texture", "material resonance", "clean transient"],
    mix: { bedDb: [-26, -16], triggerDb: [-10, -2] },
  },
  "Cleaning & Restoration": {
    label: "Cleaning foley", mic: "close condenser on the surface, medium room pair", perspective: "close to medium", space: "realistic room, garage or bathroom with natural reflections",
    spectrum: "scrubbing and water textures, soft highs, controlled 2-5 kHz harshness", dynamics: "rhythmic and steady", stereo: "moderate width",
    avoid: "loud motor whine, music, talking, harshness",
    bed: ["realistic room ambience", "soft steady texture"],
    trigger: ["close foley", "satisfying texture", "clean transient", "not harsh"],
    mix: { bedDb: [-20, -10], triggerDb: [-12, -4] },
  },
  "Beauty & Body Care": {
    label: "Binaural personal care", mic: "binaural dummy head, 3-10 cm", perspective: "very close, at the ear or scalp", space: "quiet treated room, nearly dry",
    spectrum: "soft brush and skin textures, warm proximity effect, silky highs", dynamics: "very gentle", stereo: "precise ear-to-ear placement, slow movement",
    avoid: "harsh scratching, sibilance, room echo, music",
    bed: ["very quiet room tone", "ultra-low noise floor"],
    trigger: ["binaural very close", "soft silky texture", "warm proximity effect", "gentle attack"],
    mix: { bedDb: [-30, -20], triggerDb: [-14, -4] },
  },
  "Sound Healing & Music": {
    label: "Resonant acoustic instruments", mic: "spaced pair (AB) or ORTF in a resonant room, close spot mic", perspective: "1-2 m from the instrument", space: "resonant wooden or stone room with a long natural reverb tail (3-6 s)",
    spectrum: "pure harmonic overtones, rich fundamentals, smooth highs", dynamics: "natural swells and long decays, no compression", stereo: "wide, spacious, enveloping",
    avoid: "percussion hits that startle, distortion, electronic artifacts, sudden loud strikes",
    bed: ["long natural sustain and decay", "rich harmonic overtones", "spacious wide stereo", "natural reverb tail"],
    trigger: ["gentle strike", "long ringing decay", "pure overtones", "natural room reverb"],
    mix: { bedDb: [-14, -4], triggerDb: [-16, -6] },
  },
  "Animals & Pets": {
    label: "Close animal recording", mic: "close condenser, contact mic for purring", perspective: "close and intimate", space: "quiet home or natural habitat",
    spectrum: "warm low-mids (purring), natural detail", dynamics: "natural", stereo: "moderate width",
    avoid: "barking or sudden loud calls in a sleep video, music, human talking",
    bed: ["close warm recording", "natural habitat ambience", "low noise floor"],
    trigger: ["close-miked", "soft natural", "gentle"],
    mix: { bedDb: [-18, -8], triggerDb: [-18, -8] },
  },
  "Retro Tech & Objects": {
    label: "Mechanical object foley", mic: "close condenser plus a little room", perspective: "close-up", space: "quiet room or vintage office with short natural reflections",
    spectrum: "crisp mechanical clicks and springs, body resonance", dynamics: "natural rhythm", stereo: "moderate width, source centered",
    avoid: "electrical hum, music, talking, clipping",
    bed: ["quiet vintage room tone", "low noise floor"],
    trigger: ["close-miked mechanical detail", "crisp transient", "authentic mechanism resonance"],
    mix: { bedDb: [-24, -14], triggerDb: [-12, -3] },
  },
  "Visual & Style": {
    label: "Layered binaural ASMR", mic: "binaural dummy head", perspective: "close, moving", space: "dry quiet room",
    spectrum: "soft detailed textures", dynamics: "gentle", stereo: "3D movement, 8D-style slow rotation",
    avoid: "music, talking, harshness",
    bed: ["soft binaural room tone", "low noise floor"],
    trigger: ["binaural 3D movement", "soft detailed texture"],
    mix: { bedDb: [-26, -16], triggerDb: [-14, -4] },
  },
};

/** Sub-niche refinements matched by keyword on the niche name or the layer prompt. First match wins. */
export const SOURCE_PROFILES: { match: RegExp; label: string; bed: string[]; trigger: string[] }[] = [
  { match: /thunder|storm/i, label: "Thunderstorm", bed: ["steady heavy rain field", "distant rolling thunder with deep sub-bass", "rain on roof and foliage at different distances"], trigger: ["distant thunder rumble rolling across the sky", "deep sub-bass", "long natural decay", "no sharp crack too close"] },
  { match: /rain/i, label: "Rain", bed: ["dense rain with individual droplet detail", "rain on specific surfaces (roof, window glass, leaves, puddles)", "close drips over a distant rain wash"], trigger: ["close water drip from a gutter", "crisp droplet transient", "natural splash"] },
  { match: /fire|campfire|fireplace|hearth/i, label: "Fire", bed: ["warm crackling wood fire", "low roaring flame body", "close crackle detail with soft room"], trigger: ["single sharp wood crackle and pop", "ember settle", "log shifting"] },
  { match: /ocean|beach|wave|surf|sea\b/i, label: "Ocean", bed: ["slow rolling ocean waves", "deep sub-bass surf impact", "foam fizz and pebble wash in the highs", "wide stereo shoreline"], trigger: ["single wave washing over pebbles", "gentle foam retreat"] },
  { match: /river|stream|creek|brook|waterfall/i, label: "Flowing water", bed: ["babbling stream over rocks", "close water detail with wide flow behind", "natural ever-changing pattern"], trigger: ["small water splash", "stone plop into water"] },
  { match: /wind|blizzard|snow/i, label: "Wind & snow", bed: ["soft wind through trees or around a cabin", "gusts that swell and fade naturally", "no mic wind rumble"], trigger: ["single gust whistling past", "snow sliding off a branch"] },
  { match: /forest|jungle|rainforest|woods/i, label: "Forest", bed: ["deep forest air with distant layered life", "leaf rustle at different distances", "wide 3D canopy"], trigger: ["twig snap in the distance", "leaves rustling close by"] },
  { match: /cricket|night|cicada|frog/i, label: "Night insects", bed: ["night insects spread across a wide field", "soft and even, no single loud insect at the ear"], trigger: ["owl hoot far away", "single cricket nearby"] },
  { match: /caf[eé]|coffee shop|restaurant|library|city|street|train|airplane|cabin noise/i, label: "Public space ambience", bed: ["realistic room tone of the place", "distant unintelligible murmur only if suited", "no clear words", "natural early reflections"], trigger: ["cup set on a saucer", "page turn", "distant soft door"] },
  { match: /white noise|brown noise|pink noise|fans?|hum|air ?conditioner|dryer|washing machine|vacuum|server room|engine/i, label: "Steady noise", bed: ["perfectly steady broadband noise", "no tonal whine or beeps", "smooth warm spectral tilt", "decorrelated stereo"], trigger: ["very subtle change in airflow"] },
  { match: /heartbeat|womb/i, label: "Heartbeat / womb", bed: ["slow steady muffled heartbeat", "warm low-frequency whoosh like inside the womb", "no high frequencies"], trigger: ["soft muffled movement"] },
  { match: /singing bowl|tibetan|gong|chime|tuning fork|crystal/i, label: "Resonant instruments", bed: ["sustained resonant tones", "beating overtones slowly shimmering", "long reverb tail"], trigger: ["single soft mallet strike", "ringing decay of 10+ seconds"] },
  { match: /whisper|soft spoken|ears?|mouth|breath/i, label: "Ear-close vocal", bed: ["almost silent treated room"], trigger: ["delicate breath and soft mouth detail", "alternating left and right ear"] },
  { match: /tapping|nails?|scratch/i, label: "Tapping", bed: ["almost silent dry room"], trigger: ["fingernail tapping on the exact material", "hollow resonant body", "fast crisp transients"] },
  { match: /crinkl|paper|plastic|foil|bubble wrap|page/i, label: "Crinkle & paper", bed: ["almost silent dry room"], trigger: ["crisp crinkle texture", "fine high-frequency detail", "material-specific (kraft paper, cellophane, foil)"] },
  { match: /eating|crunch|chew|mukbang|crispy|ice eating/i, label: "Eating", bed: ["quiet dry room"], trigger: ["close crunchy bite", "crisp transient", "satisfying texture without clipping"] },
  { match: /keyboard|typing|typewriter|switch|click/i, label: "Mechanical typing", bed: ["quiet room tone"], trigger: ["mechanical key clicks with spring and thock body", "steady natural typing rhythm"] },
  { match: /massage|brush|scalp|hair|makeup|skin/i, label: "Brushing & skin", bed: ["near-silent treated room"], trigger: ["soft brush bristles at the ear", "silky skin friction", "warm proximity effect"] },
  { match: /purr|cats?|kitten/i, label: "Purring", bed: ["close warm cat purring captured with a contact mic", "steady low-frequency rumble"], trigger: ["soft content chirp"] },
];

export const profileFor = (niche: string) => CATEGORY_PROFILES[categoryOf(niche)];
const sourceFor = (text: string) => SOURCE_PROFILES.find((s) => s.match.test(text));

/** Prompt-length budget: kie/Suno Sounds accepts up to 500 characters. */
export const SOUND_PROMPT_MAX = 480;

// Recording/engineering jargon: sound generators (Suno Sounds) ignore it, and it pushes the words that make this
// place sound unique (slate roof, bamboo thatch, pond) out of the prompt's attention.
const JARGON = [
  /\b(?:binaural|stereo)?\s*dummy[- ]head(?:\s*\(?KU ?100\)?)?(?: recording)?/gi, /\bKU ?100\b/gi, /\bORTF(?: pair| stereo)?\b/gi, /\bspaced[- ]pair(?: \(?AB\)?)?\b/gi,
  /\bHRTF(?: cues)?\b/gi, /\bRT60\b/gi, /\bproximity effect\b/gi, /\bclose[- ]mik(?:ed|ing)(?: pair)?\b/gi, /\bhydrophones?\b/gi, /\bcontact mics?\b/gi,
  /\blow[- ]self[- ]noise(?: mics?)?\b/gi, /\bwind protection\b/gi, /\bbinaural recording\b/gi, /\bearly reflections\b/gi, /\bnatural air absorption\b/gi,
  /\b(?:mid[- ])?distance(?: bed)?\b(?=\s*[,.]|\s+\d)/gi, /\b\d+(?:[.,]\d+)?\s*(?:-|to)?\s*(?:\d+(?:[.,]\d+)?\s*)?(?:m|km|metres?|meters?)\b(?:\s+(?:away|from(?: the)? listener|in front of(?: the)? listener|overhead))?/gi,
  /\b(?:with )?(?:an )?ultra-low noise floor\b/gi, /\bphase-coherent\b/gi, /\bsub layer below \d+ ?Hz\b/gi, /\bbelow \d+ ?Hz\b/gi,
];

/** Plain-language prompt for the sound generator: jargon removed, the concept's own words first, and the layer type said once. */
export function enhanceSoundPrompt(prompt: string, _niche: string, kind: "bed" | "trigger", max = SOUND_PROMPT_MAX): string {
  let base = prompt;
  for (const r of JARGON) base = base.replace(r, "");
  base = base.replace(/\(\s*\)/g, "").replace(/\s+,/g, ",").replace(/(,\s*){2,}/g, ", ").replace(/\s{2,}/g, " ").replace(/^[\s,.;]+|[\s,.;]+$/g, "");
  const lower = base.toLowerCase();
  const tail = (kind === "bed"
    ? ["steady and seamless", "natural irregular detail like a real field recording", "realistic high fidelity", "no music", "no voices"]
    : ["one single natural event with uneven texture and a natural decay", "realistic high fidelity", "no music", "no voices"])
    .filter((t) => !lower.includes(t.split(" ").slice(-1)[0] === "decay" ? "decay" : t));
  const end = tail.length ? ", " + tail.join(", ") : "";
  return (base.slice(0, Math.max(0, max - end.length)).replace(/[\s,.;]+$/, "") + end).slice(0, max);
}

// words that say nothing about THIS place: every rain/ambience concept has them
const COMMON = new Set("the and with from into onto over under that this their there where while very soft gentle steady heavy light calm cozy cosy warm deep sleep sleeping relax relaxing sound sounds soundscape ambience ambient asmr binaural night evening morning dusk dawn rain rainy raining rainfall storm thunder thunderstorm wind breeze distant close quiet peaceful long hours hour scenes scene listener drops droplets water falling fall falls".split(" "));

/** The concept's own words (places, materials, objects): the signature a soundscape must be built from. */
export function signatureWords(concept: string, niche: string) {
  const nicheWords = new Set(niche.toLowerCase().split(/\W+/));
  const body = concept.replace(/\d+\s+scenes?:.*$/is, ""); // camera locations list is visual, not sound
  return Array.from(new Set(body.toLowerCase().replace(/[^a-z\s-]/g, " ").split(/[\s-]+/)
    .filter((w) => w.length > 3 && !COMMON.has(w) && !nicheWords.has(w)).map((w) => w.replace(/s$/, ""))));
}

/**
 * The loudest bed must be the concept's own sound (rain on a slate roof), not a generic rain wash every video has.
 * If the model put a generic layer on top, the volumes of the two beds are swapped.
 */
export function signatureFirst<B extends { elevenlabs_sfx_prompt: string; volume_db: number; layer_name?: string }>(beds: B[], concept: string, niche: string) {
  if (beds.length < 2) return null;
  const sig = signatureWords(concept, niche);
  const score = (b: B) => sig.filter((w) => `${b.layer_name || ""} ${b.elevenlabs_sfx_prompt}`.toLowerCase().includes(w)).length;
  const top = beds.reduce((a, b) => (b.volume_db > a.volume_db ? b : a));
  if (score(top) > 0) return null;
  const best = beds.filter((b) => b !== top).sort((a, b) => score(b) - score(a))[0];
  if (!best || score(best) === 0) return null;
  [top.volume_db, best.volume_db] = [best.volume_db, top.volume_db];
  return { from: top.layer_name || "bed", to: best.layer_name || "bed" };
}

/** Section appended to the AI Director's system prompt for this niche. */
export function directorSoundBrief(niche: string): string {
  const p = profileFor(niche);
  const src = sourceFor(niche);
  return `
# SOUND DESIGN BRIEF (most important part: every video must SOUND different and match its own concept)
Niche profile: ${p.label}${src ? ` · source: ${src.label}` : ""}
- Perspective / distance: ${p.perspective}
- Acoustic space: ${p.space}
- Dynamics: ${p.dynamics}
- Avoid: ${p.avoid}
SOUND IDENTITY:
- Build the soundscape from THIS concept, not from a generic ${src?.label || p.label} template. Use what makes this exact place sound unique: the surface materials (slate, corrugated tin, bamboo thatch, canvas, glass, stone, leaves of a specific plant), water (pond, stream, puddles, sea), objects in the scene, the intensity (drizzle / steady / downpour), the rhythm, the season, and where the listener is (indoors and muffled, under a roof, in the open).
- continuous_bed[0] has the highest volume_db and is the SIGNATURE sound only this concept has (e.g. "rain drumming on a corrugated tin roof", "rain pattering on a thatched palm-leaf roof"), never a generic rain or wind wash.
- At least half of the random_triggers are sounds that only this concept has. Stock layers (gutter drips, wood creaks, wind through pines, distant thunder, fireplace crackle) only when the concept itself names them.
- Character must follow the concept: a drizzle is light, sparse and bright; a downpour is dense and loud; indoors is muffled and warm; open air is wide and airy.
- elevenlabs_sfx_prompt: plain words a sound generator understands, 12-35 words, English: the sound source + the surface/material + where the listener is + intensity/rhythm + texture. NO microphone or engineering terms (binaural, ORTF, KU100, HRTF, RT60, proximity effect, metres): the generator ignores them. Beds steady and loopable; triggers single 3-8 s events with a natural decay.
- REALISM (what makes a real recording sound real): nothing is perfectly even. A bed has small irregular details inside it (single drops, tiny crackles, leaves moving) on top of a steady wash. A trigger rises out of the ambience with uneven intensity inside it (small crackles, a second swell) and a long natural fade back into the background, never a clean isolated sample. Describe that texture in the prompt (e.g. "uneven", "irregular", "rolling", "scattered").
- Layer count: follow [SOUND_LAYER_BUDGET] in the request exactly (every layer is a paid generation). Bed volume_db between ${p.mix.bedDb[0]} and ${p.mix.bedDb[1]}, trigger volume_db between ${p.mix.triggerDb[0]} and ${p.mix.triggerDb[1]}.`;
}

/** Paid sound generations per video (beds + triggers), chosen per video in Studio: 1-4. */
export const MAX_SOUND_LAYERS = 4;
export const DEFAULT_SOUND_LAYERS = 2;
export const soundLayerCount = (n: unknown) => { const v = Math.round(Number(n)); return v >= 1 && v <= MAX_SOUND_LAYERS ? v : DEFAULT_SOUND_LAYERS; };

/**
 * How a budget of n generations is split. Accents matter more than extra beds: one bed is a ~22 s clip looped for
 * hours, so variety comes from triggers placed at random times (each hit varied in pitch, level, pan and distance).
 */
export function soundPlan(n: number) {
  const c = soundLayerCount(n);
  return c === 4 ? { beds: 2, triggers: 2 } : { beds: 1, triggers: c - 1 };
}

/** Extra Director instructions for this video's layer budget (appended to the user message). */
export function soundPlanBrief(n: number) {
  const { beds, triggers } = soundPlan(n);
  const bed = beds === 1
    ? `continuous_bed: exactly 1 layer that is COMPLETE on its own: the signature sound of this concept blended with its space and air (e.g. "heavy rain drumming on a slate roof with soft rain on the garden beyond, low wind, cozy and enveloping"). Even, dense texture with no single loud standout event: it loops every 22 seconds, so a standout would repeat audibly.`
    : `continuous_bed: exactly 2 layers: [0] the signature sound of this concept (loudest), [1] the wider space/air around it, quieter. Both even and dense, no standout events (they loop every 22 seconds).`;
  const trig = triggers === 0
    ? "random_triggers: none (empty array)."
    : `random_triggers: exactly ${triggers}: the ${triggers === 1 ? "single most characteristic accent" : "most characteristic accents"} of this concept (e.g. a drop falling into the pond, bamboo stalks knocking together), each one clean, isolated, 3-8 s with a natural decay. Every hit is replayed at random times with its own pitch, level, pan and distance, so one good clean accent is enough.`;
  return `
[SOUND_LAYER_BUDGET]: exactly ${beds + triggers} paid sound generation(s) for this video, no more:
- ${bed}
- ${trig}`;
}

/**
 * Enforce the plan: the loudest beds are kept (so the signature bed stays), then the first triggers (the model lists
 * the most important first). If the model wrote fewer beds than planned, triggers fill the budget. Returns how many were dropped.
 */
export function capSoundLayers<B extends { volume_db: number }, T>(aa: { continuous_bed: B[]; random_triggers: T[] }, n = MAX_SOUND_LAYERS) {
  const plan = soundPlan(n), total = plan.beds + plan.triggers;
  const before = aa.continuous_bed.length + aa.random_triggers.length;
  const keep = [...aa.continuous_bed].sort((a, b) => b.volume_db - a.volume_db).slice(0, plan.beds);
  aa.continuous_bed = aa.continuous_bed.filter((b) => keep.includes(b)); // keep the model's order
  aa.random_triggers = aa.random_triggers.slice(0, Math.max(0, total - aa.continuous_bed.length));
  return before - aa.continuous_bed.length - aa.random_triggers.length;
}
