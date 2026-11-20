import crypto from "crypto";
import fs from "fs";
import path from "path";
import type { Settings } from "./db-types";

/**
 * Encryption at rest for secrets stored in the database (API keys, OAuth refresh tokens, bot tokens).
 * AES-256-GCM, format: "enc:v1:<iv>:<tag>:<ciphertext>" (base64url). GCM authenticates, so tampering is detected.
 *
 * Key: SECRETS_KEY (64 hex chars or any 32+ char string, hashed to 32 bytes). Falls back to a key derived
 * (HKDF) from AUTH_SECRET / the dev auth secret file, which means rotating AUTH_SECRET would make stored
 * secrets unreadable: set SECRETS_KEY in production. Rotation: move the old value to SECRETS_KEY_PREVIOUS.
 */
const PREFIX = "enc:v1:";

function toKey(material: string, label: string) {
  if (/^[0-9a-f]{64}$/i.test(material)) return Buffer.from(material, "hex");
  return Buffer.from(crypto.hkdfSync("sha256", Buffer.from(material), Buffer.from("auraflow"), Buffer.from(label), 32));
}
function authSecretMaterial() {
  if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET;
  const f = path.join(process.cwd(), "data", ".auth_secret");
  if (!fs.existsSync(f)) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, crypto.randomBytes(32).toString("hex"), { mode: 0o600 }); }
  return fs.readFileSync(f, "utf8").trim();
}
let keys: { current: Buffer; previous?: Buffer } | null = null;
function getKeys() {
  if (!keys) {
    keys = {
      current: process.env.SECRETS_KEY ? toKey(process.env.SECRETS_KEY, "secrets-key") : toKey(authSecretMaterial(), "secrets-from-auth-secret-v1"),
      previous: process.env.SECRETS_KEY_PREVIOUS ? toKey(process.env.SECRETS_KEY_PREVIOUS, "secrets-key") : undefined,
    };
  }
  return keys;
}

export const isEncrypted = (v: unknown): v is string => typeof v === "string" && v.startsWith(PREFIX);

export function encrypt(plain: string) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", getKeys().current, iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `${PREFIX}${iv.toString("base64url")}:${c.getAuthTag().toString("base64url")}:${ct.toString("base64url")}`;
}

/** Plain (legacy) values pass through unchanged. Undecryptable values return undefined and are logged, never thrown. */
export function decrypt(v: string | undefined): string | undefined {
  if (!isEncrypted(v)) return v;
  const [iv, tag, ct] = v.slice(PREFIX.length).split(":").map((x) => Buffer.from(x, "base64url"));
  for (const key of [getKeys().current, getKeys().previous].filter(Boolean) as Buffer[]) {
    try {
      const d = crypto.createDecipheriv("aes-256-gcm", key, iv);
      d.setAuthTag(tag);
      return Buffer.concat([d.update(ct), d.final()]).toString("utf8");
    } catch { /* try the previous key */ }
  }
  console.error("[secrets] could not decrypt a stored secret (wrong SECRETS_KEY or tampered data); treating it as not set");
  return undefined;
}

/** True if a value was encrypted with an older key (or not at all) and should be re-written. */
export function needsRewrite(v: unknown) {
  if (typeof v !== "string" || !v) return false;
  if (!isEncrypted(v)) return true;
  const [iv, tag, ct] = v.slice(PREFIX.length).split(":").map((x) => Buffer.from(x, "base64url"));
  try { const d = crypto.createDecipheriv("aes-256-gcm", getKeys().current, iv); d.setAuthTag(tag); Buffer.concat([d.update(ct), d.final()]); return false; }
  catch { return true; }
}

/* ---------- which Settings fields are secret ---------- */
const TOP = ["geminiKey", "openaiKey", "falKey", "elevenKey", "kieKey", "anthropicKey", "metaKey", "googleClientSecret"] as const;

/** Apply `fn` to every secret field in a (partial) Settings object, returning a new object. */
export function mapSecrets(s: Partial<Settings>, fn: (v: string | undefined) => string | undefined): Partial<Settings> {
  const out: Partial<Settings> = { ...s };
  for (const k of TOP) if (k in out && out[k] !== undefined) (out as Record<string, unknown>)[k] = fn(out[k]);
  if (out.notify?.telegramToken !== undefined) out.notify = { ...out.notify, telegramToken: fn(out.notify.telegramToken) };
  if (out.youtube) {
    out.youtube = Object.fromEntries(Object.entries(out.youtube).map(([id, y]) => [id, {
      ...y,
      ...(y.refreshToken !== undefined ? { refreshToken: fn(y.refreshToken) } : {}),
      ...(y.clientSecret !== undefined ? { clientSecret: fn(y.clientSecret) } : {}),
    }]));
  }
  return out;
}
export const encryptSettings = (s: Partial<Settings>) => mapSecrets(s, (v) => (v && !isEncrypted(v) ? encrypt(v) : v));
export const decryptSettings = (s: Settings) => mapSecrets(s, decrypt) as Settings;
/** Does this stored settings object contain plaintext or old-key secrets? */
export function settingsNeedRewrite(s: Settings) {
  let need = false;
  mapSecrets(s, (v) => { if (needsRewrite(v)) need = true; return v; });
  return need;
}
