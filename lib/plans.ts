/**
 * Plan catalogue (shared by server + UI). Prices here are DISPLAY PLACEHOLDERS — the amount actually charged
 * is whatever the Stripe Price (STRIPE_PRICE_<PLAN>) is set to. Keep both in sync when you change pricing.
 */
export type PlanId = "free" | "starter" | "pro" | "agency";
export interface Plan {
  id: PlanId; name: string; priceUsd: number; tagline: string;
  limits: { channels: number; videosPerMonth: number; members: number; maxResolution: "1080p" | "4k"; maxDurationMin: number; parallelJobs: number };
  features: string[];
}

export const PLANS: Plan[] = [
  { id: "free", name: "Free", priceUsd: 0, tagline: "Try the full pipeline",
    limits: { channels: 1, videosPerMonth: 3, members: 1, maxResolution: "1080p", maxDurationMin: 60, parallelJobs: 1 },
    features: ["1 channel project", "3 videos / month", "1080p, up to 1 hour", "AI Growth Insights"] },
  { id: "starter", name: "Starter", priceUsd: 29, tagline: "For a first monetized channel",
    limits: { channels: 3, videosPerMonth: 30, members: 2, maxResolution: "1080p", maxDurationMin: 120, parallelJobs: 1 },
    features: ["3 channel projects", "30 videos / month", "1080p, up to 2 hours", "Telegram & email alerts", "2 team seats"] },
  { id: "pro", name: "Pro", priceUsd: 79, tagline: "Daily uploads on several channels",
    limits: { channels: 10, videosPerMonth: 120, members: 5, maxResolution: "4k", maxDurationMin: 120, parallelJobs: 2 },
    features: ["10 channel projects", "120 videos / month", "4K, up to 2 hours", "Priority render queue", "5 team seats"] },
  { id: "agency", name: "Agency", priceUsd: 199, tagline: "Dozens of channels, a whole team",
    limits: { channels: 50, videosPerMonth: 500, members: 20, maxResolution: "4k", maxDurationMin: 120, parallelJobs: 4 },
    features: ["50 channel projects", "500 videos / month", "4K, up to 2 hours", "20 team seats", "Client workspaces"] },
];
export const planById = (id?: string) => PLANS.find((p) => p.id === id) ?? PLANS[0];

/** Self-hosted / unlimited mode, used when BILLING_ENABLED is not set. */
export const UNLIMITED: Plan = { id: "agency", name: "Unlimited (self-hosted)", priceUsd: 0, tagline: "Billing disabled",
  limits: { channels: Infinity, videosPerMonth: Infinity, members: Infinity, maxResolution: "4k", maxDurationMin: 540, parallelJobs: Infinity }, features: [] };

/** Video length choices: whole hours, 1 to 9. */
export const DURATION_HOURS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
/** Scene (chapter) counts the studio offers. 1-2 scenes = one look for the whole video (YouTube needs 3+ chapters, so none are listed). */
export const SCENE_COUNTS = [1, 2, 4, 6];
export function sceneCount(v: unknown) {
  const n = Number(v);
  return SCENE_COUNTS.includes(n) ? n : 4;
}
/** Any requested length → minutes (60-540, whole hours); anything else falls back to 2 hours. */
export function videoDurationMin(v: unknown) {
  const n = Number(v);
  return Number.isInteger(n) && n % 60 === 0 && n >= 60 && n <= 540 ? n : 120;
}
