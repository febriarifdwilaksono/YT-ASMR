import { jsonStore } from "./db-json";
import { pgStore } from "./db-pg";
import type { Store } from "./db-types";

export * from "./db-types";

/** Postgres when DATABASE_URL is set (production / multi-server), otherwise the local JSON file (dev). */
export const db: Store = process.env.DATABASE_URL ? pgStore : jsonStore;
