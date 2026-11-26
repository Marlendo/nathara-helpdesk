/**
 * Encryption of application secrets at rest (AES-256-GCM).
 *
 * Used by the email sending credentials (SMTP passwords, API keys) and by the SSO
 * connection secrets of organizations. The key comes from `ENCRYPTION_KEY` ONLY
 * (32 bytes in base64 or hex, or any long string) — fallback ke secret lama
 * DIMATIKAN (Nathara HelpDesk, diganti SSO): tanpa `ENCRYPTION_KEY` ≥16 char
 * app FAIL-FAST (refuse start) kecuali `NODE_ENV=development`.
 *
 * Stored format: `v1.<iv base64url>.<tag base64url>.<ciphertext base64url>` — the
 * version prefix will allow rotating the key without guessing the format.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const VERSION = "v1";
const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;

function keyMaterial(): string {
  const explicit = process.env.ENCRYPTION_KEY;
  if (explicit && explicit.length >= 16) return explicit;
  // Migrasi: fallback BETTER_AUTH_SECRET/dev-key DIMATIKAN — diganti SSO.
  // Tanpa ENCRYPTION_KEY resmi: throw (FAIL-FAST) kecuali development.
  if (process.env.NODE_ENV === "development") return "openhelpdesk-dev-encryption-key";
  throw new Error("[crypto] ENCRYPTION_KEY (≥16 char) wajib diisi via file VPS");
}

/** 32-byte key derived from the available material (SHA-256: guaranteed length). */
function key(): Buffer {
  return createHash("sha256").update(keyMaterial()).digest();
}

export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    VERSION,
    iv.toString("base64url"),
    tag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

/** Decrypts, or returns null if the value is unreadable (key changed, corrupted data). */
export function decryptSecret(payload: string | null | undefined): string | null {
  if (!payload) return null;
  const parts = payload.split(".");
  if (parts.length !== 4 || parts[0] !== VERSION) return null;
  try {
    const decipher = createDecipheriv(ALGORITHM, key(), Buffer.from(parts[1]!, "base64url"));
    decipher.setAuthTag(Buffer.from(parts[2]!, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(parts[3]!, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}

/** Encrypts an object of secrets (several keys: Mailjet has a key and a secret). */
export function encryptSecrets(secrets: Record<string, string>): string {
  return encryptSecret(JSON.stringify(secrets));
}

export function decryptSecrets(payload: string | null | undefined): Record<string, string> {
  const raw = decryptSecret(payload);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/** Displayable suffix of a secret: "••••••••1a2b" (never the whole secret). */
export function secretHint(secret: string): string {
  const tail = secret.slice(-4);
  return `${"•".repeat(Math.min(20, Math.max(4, secret.length - 4)))}${tail}`;
}

/** True if the instance still runs on the development key (warning banner). */
export function usingDevEncryptionKey(): boolean {
  return !process.env.ENCRYPTION_KEY;
}

/**
 * Provenance of the key material — an exact mirror of keyMaterial(), so that the
 * diagnostics (ST-01) can qualify the installation without duplicating the
 * thresholds: `explicit` = dedicated ENCRYPTION_KEY · `derived` = DIMATIKAN
 * (warisan Better Auth, diganti SSO) · `dev` = development key (never in
 * production; production FAIL-FAST).
 */
export function encryptionKeySource(): "explicit" | "derived" | "dev" {
  const explicit = process.env.ENCRYPTION_KEY;
  if (explicit && explicit.length >= 16) return "explicit";
  return "dev";
}
