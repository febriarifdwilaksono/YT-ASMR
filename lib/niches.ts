import { RAW } from "./niche-raw";

export type Category = "Whisper & Vocal" | "Roleplay" | "Food & Mukbang" | "Cooking & Drinks" | "Nature & Weather" | "Ambience & Noise" | "Tapping & Tactile" | "Satisfying & Crafts" | "Cleaning & Restoration" | "Beauty & Body Care" | "Sound Healing & Music" | "Animals & Pets" | "Retro Tech & Objects" | "Visual & Style";

export interface Niche { name: string; category: Category; rpm: [number, number]; competition: "Low" | "Medium" | "High"; longForm: boolean; voice: boolean; native: boolean }

const RULES: [Category, RegExp][] = [
  ["Roleplay", /\broleplay|\bpersonal attention|\breading$|\btest$/i],
  ["Animals & Pets", /\bcat |\bdog |\bpuppy|\bbunny|\bhamster|\bturtle|\bdragon|\bsnake|\bgecko|\bsnail|\bfish nibbling|\bshrimp|\bhorse|\bcow|\bsheep|\balpaca|\bcapybara|\bpanda|\bkoala|\bsloth|\bhedgehog|\bferret|\bguinea|\bchinchilla|\bbird|\bbees|\bbutterfly|\bowl|\bfrogs|\bcicadas|\breptile|\bbeekeeping|\bfarrier|\bpet/i],
  ["Sound Healing & Music", /\bsinging bowl|\btibetan|\btuning fork|\bsound bath|\bgong|\bchimes|\bkalimba|\brainstick|\bocean drum|\bhandpan|\bguitar|\bpiano|\blullaby|\bdidgeridoo|\bthroat singing|\bchoir|\bhumming|\bsinging asmr|\bwhispered singing|\bmeditation|\bhypnosis|\baffirmation|\breiki|\bchakra|\baura|\bcrystal healing|\btarot|\bastrology|\bpalm/i],
  ["Whisper & Vocal", /\bwhisper|\bsoft spoken|\bmouth|\bear eating|\bear blowing|\bear cupping|\blip smack|\btongue|\bbreathing|\bstorytelling|\breading books|\bcounting|\btrigger words|\bfollow my|\bfocus and/i],
  ["Food & Mukbang", /\bmukbang|\beating|\bcrunchy food|\bchewing|\bslurping|\bice eating|\bcandy asmr|\bseafood|\bsushi and|\bcrispy|\bfried chicken|\bpopsicle/i],
  ["Cooking & Drinks", /\bcooking|\bcoffee|\bbarista|\bbaking|\bbeverage|\btea|\bmatcha|\bcocktail|\bsugar pulling|\bchocolate|\bcheese|\bbread|\begg|\bchopping|\bespresso|\blatte|\bice cream|\bsoup|\bnoodle pulling|\bsushi rolling|\bbakery|\bsnow cone|\bcotton candy spinning|\bbubble tea|\bice cube clinking|\bstreet vendor/i],
  ["Nature & Weather", /\brain|\bthunder|\bocean|\bbeach|\bforest|\bfireplace|\bcampfire|\bwind |\bleaves|\bsnow|\bgravel|\bunderwater sounds|\bwaterfall|\briver|\bcrickets|\bhail|\bsleet|\bblizzard|\bglacier|\bvolcano|\bgeyser|\bhot spring|\bmud pot|\bdune|\bcanyon|\brainforest|\bbamboo forest|\bpine|\bdesert|\bice on lake|\bdew|\bicicle|\bstalactite|\bdock|\bkayak|\browing|\bcanoe|\bfoghorn|\bbuoy|\bsailboat|\bhiking|\bautumn/i],
  ["Ambience & Noise", /\bambience|\bwhite noise|\bbrown noise|\bstudy with me|\bhum$|\bwhirring|\bcompressor|\bdishwasher|\bdryer|\bsump|\bradiator|\bsteam pipe|\bclock|\bticking|\bmetronome|\bwashing machine|\bvacuum|\bheartbeat|\bwomb|\bcabin living|\bmorning routine|\bonsen|\bzen garden|\bserver room/i],
  ["Beauty & Body Care", /\bmassage|\bscalp|\bear|\bblackhead|\bingrown|\bpedicure|\bcallus|\bbeard|\bhair|\bface|\bbody painting|\bgua sha|\bjade|\bsheet mask|\bpeel-off|\blip gloss|\bpowder brush|\bperfume|\blotion|\brazor|\bshaving|\bnail|\bmakeup|\blipstick|\beyeshadow|\bcupping|\bdry brushing|\bchiropractic|\bskincare|\bspoolie|\bmascara|\btweezers|\bfeather|\bcotton swab|\bheel/i],
  ["Cleaning & Restoration", /\bclean|\brestoration|\brestocking|\borganiz|\blaundry|\bdetailing|\bpressure washing|\brepair|\bdecluttering|\brestock|\brefilling|\bironing|\bfolding|\bpolish|\bsqueegee|\bmowing|\braking|\bshoveling|\btinting|\bwrapping cars|\bprotection film|\bupholstery|\bboot blacking|\bpacking|\bsorting|\blubing|\bmodding|\bbuilding asmr|\bpc building|\bcable/i],
  ["Retro Tech & Objects", /\btypewriter|\bvinyl|\bcassette|\bvhs|\bfloppy|\bdial-up|\brotary|\btelegraph|\bmorse|\bham radio|\bwalkie|\bgeiger|\bdetector|\bbarcode|\bcash register|\breceipt|\bcredit card|\bchip reader|\batm|\bcounter machine|\bkeyboard|\bmouse|\bswitch|\bkeycap|\bretro|\bvintage tech|\bprojector|\bcamera|\blens|\btripod|\bgimbal|\bdrone|\brc car|\bslot car|\bpinball|\barcade|\bmultimeter|\boscilloscope|\babacus|\bcalculator|\bmicrofiche|\bcard catalog/i],
  ["Tapping & Tactile", /\btapping|\bscratching|\bbrushing|\bcrinkl|\bpage turning|\bripping|\bwater sounds|\bspray bottle|\bfizz|\bbubble wrap|\bwriting|\bpen|\bchalk|\bscissors|\bgloves|\bvelcro|\bzipper|\bbrush sounds|\bmic |\bfluffy|\bsquishing|\bpumping|\bcovering|\bears|\btupperware|\bfoil|\bparchment|\benvelope|\bstapl|\bhole punch|\bpaperclip|\bbinder|\bmarker|\beraser|\bpencil|\bsticker|\btape/i],
  ["Visual & Style", /\bvisual|\bhand movements|\blight|\btracing|\bplucking negative|\bpulling and snipping|\bpendulum and|\bfast and|\bslow and|\bchaotic|\bno talking|\blayered|\bbinaural|\b8d|\bunintentional|\bbob ross/i],
];

export function categorize(name: string): Category {
  for (const [c, re] of RULES) if (re.test(name)) return c;
  return "Satisfying & Crafts";
}

const META: Record<Category, { rpm: [number, number]; comp: Niche["competition"]; voice: boolean; native: boolean }> = {
  "Whisper & Vocal": { rpm: [3, 7], comp: "High", voice: true, native: false },
  Roleplay: { rpm: [3.5, 8], comp: "Medium", voice: true, native: false },
  "Food & Mukbang": { rpm: [2, 5], comp: "High", voice: false, native: true },
  "Cooking & Drinks": { rpm: [4, 9], comp: "Medium", voice: false, native: true },
  "Nature & Weather": { rpm: [5, 12], comp: "High", voice: false, native: false },
  "Ambience & Noise": { rpm: [6, 14], comp: "Medium", voice: false, native: false },
  "Tapping & Tactile": { rpm: [2.5, 6], comp: "Medium", voice: false, native: true },
  "Satisfying & Crafts": { rpm: [3, 8], comp: "Low", voice: false, native: true },
  "Cleaning & Restoration": { rpm: [4, 10], comp: "Low", voice: false, native: true },
  "Beauty & Body Care": { rpm: [3, 7], comp: "Medium", voice: true, native: true },
  "Sound Healing & Music": { rpm: [6, 13], comp: "Low", voice: false, native: false },
  "Animals & Pets": { rpm: [2.5, 6], comp: "Low", voice: false, native: true },
  "Retro Tech & Objects": { rpm: [4, 9], comp: "Low", voice: false, native: true },
  "Visual & Style": { rpm: [2.5, 6], comp: "Medium", voice: false, native: false },
};

export const NICHES: Niche[] = Array.from(new Set(RAW.split(",").map((s) => s.trim()).filter(Boolean))).map((name) => {
  const category = categorize(name);
  const m = META[category];
  return { name, category, rpm: m.rpm, competition: m.comp, longForm: ["Nature & Weather", "Ambience & Noise", "Sound Healing & Music"].includes(category), voice: m.voice, native: m.native };
});

export const CATEGORIES = Array.from(new Set(NICHES.map((n) => n.category))) as Category[];
export const findNiche = (name: string) => NICHES.find((n) => n.name === name);
