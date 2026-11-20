import { jsonStore } from "./db-json";
import { pgStore } from "./db-pg";
import type { Store, Settings } from "./db-types";
import { encryptSettings, decryptSettings, settingsNeedRewrite, decrypt } from "./secrets";

export * from "./db-types";

/** Postgres when DATABASE_URL is set (production / multi-server), otherwise the local JSON file (dev). */
const raw: Store = process.env.DATABASE_URL ? pgStore : jsonStore;

/**
 * Every settings read/write goes through here: secrets are encrypted before they reach the database
 * and decrypted when read, so no feature can store a key in plaintext by accident.
 */
export const db: Store = {
  ...raw,
  async settings(ws) { return decryptSettings(await raw.settings(ws)); },
  async saveSettings(ws, s) { return decryptSettings(await raw.saveSettings(ws, encryptSettings(s))); },
};

/** Startup: encrypt any plaintext (or old-key) secrets left from before encryption existed / a key rotation. */
export async function migrateSecrets() {
  let rewritten = 0;
  for (const w of await raw.workspaces()) {
    const stored = await raw.settings(w.id);
    if (!settingsNeedRewrite(stored)) continue;
    // Only the secret fields are re-saved (decrypted here, re-encrypted with the current key by db.saveSettings).
    // A value that cannot be decrypted (wrong/missing key) is left exactly as stored, never overwritten,
    // so starting once with the wrong SECRETS_KEY cannot wipe anything.
    const secretsOnly: Partial<Settings> = {};
    let skipped = 0;
    const ok = (v: string | undefined) => { const d = decrypt(v); if (d === undefined) skipped++; return d; };
    for (const k of ["geminiKey", "openaiKey", "falKey", "elevenKey", "kieKey", "anthropicKey", "metaKey", "googleClientSecret"] as const) {
      if (stored[k]) { const d = ok(stored[k]); if (d !== undefined) secretsOnly[k] = d; }
    }
    if (stored.notify?.telegramToken) { const d = ok(stored.notify.telegramToken); if (d !== undefined) secretsOnly.notify = { ...stored.notify, telegramToken: d }; }
    if (stored.youtube && Object.keys(stored.youtube).length) {
      const yt: NonNullable<Settings["youtube"]> = {};
      for (const [id, y] of Object.entries(stored.youtube)) {
        const rt = y.refreshToken ? decrypt(y.refreshToken) : undefined, cs = y.clientSecret ? decrypt(y.clientSecret) : undefined;
        if ((y.refreshToken && rt === undefined) || (y.clientSecret && cs === undefined)) { skipped++; yt[id] = y; continue; } // keep as stored
        yt[id] = { ...y, ...(rt !== undefined ? { refreshToken: rt } : {}), ...(cs !== undefined ? { clientSecret: cs } : {}) };
      }
      secretsOnly.youtube = yt; // encryptSettings leaves already-encrypted (kept) values unchanged
    }
    if (skipped) console.error(`[secrets] workspace ${w.id}: ${skipped} secret(s) could not be decrypted with the current SECRETS_KEY; left untouched`);
    await db.saveSettings(w.id, secretsOnly);
    rewritten++;
  }
  if (rewritten) console.log(`[secrets] encrypted stored secrets for ${rewritten} workspace(s)`);
  return rewritten;
}
