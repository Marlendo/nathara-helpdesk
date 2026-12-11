/**
 * Verifikasi JWT RS256 prod via JWKS + cache (tanpa dependency baru —
 * `node:crypto` saja, tanpa approval supply-chain).
 *
 * Model B FINAL (0008):
 * - RS256 wajib; tolak `none`/HS256/alg lain.
 * - JWKS di-cache 10 menit di memori proses (HANYA kunci, bukan decision user).
 * - 1x retry refresh JWKS bila `kid` tak dikenal (rotasi kunci).
 * - Cek `iss` exact + `expiry` dengan skew ±60 dtk. TIDAK ADA validasi AUD.
 * - Guard exact `role == admin && scope == HELPDESK` → default deny 403 + audit.
 * - Label `sso-auth-reject` TANPA token/code/verifier/key/email/state mentah.
 */

import { createPublicKey, createVerify } from "node:crypto";
import {
  CLOCK_SKEW_S,
  SSO_REQUIRED_ROLE,
  SSO_REQUIRED_SCOPE,
  getSsoConfig,
  requireSsoConfig,
  type SsoConfig,
} from "./config";
import { ssoAuthReject, type RejectLabel } from "./reject-log";

export class SsoJwtError extends Error {
  /** Kode stabil untuk label log — bukan pesan upstream yang bebas. */
  readonly code: string;
  constructor(reason: string, code = "jwt-invalid") {
    super(`[sso] token SSO tidak valid: ${reason}`);
    this.name = "SsoJwtError";
    this.code = code;
  }
}

/**
 * Alasan deny yang STABIL dan aman untuk log/query (regex `safeCode` di reject-log).
 * BUKAN pesan bebas dari IdP — tidak ada email/sub/token di sini.
 */
export type SsoDenyReason =
  | "sub-missing"
  | "email-missing"
  | "role-mismatch"
  | "scope-missing"
  | "claim-shape"
  | "tenant-missing"
  | "account-disabled"
  | "email-bound"
  | "provision-failed"
  | "unspecified";

/** Copy user-facing = SAMA PERSIS dengan Next lama (EN), bukan campuran ID/EN. */
export const SSO_FORBIDDEN_MESSAGE =
  "Your account has no HelpDesk access — contact the HelpDesk admin.";

/**
 * Revisi human 0012: email asli wajib. Bila Lapis A+B tetap kosong, 403
 * `email-missing` fail-closed dengan petunjuk jelas (tanpa PII di log/body).
 */
export const SSO_EMAIL_MISSING_MESSAGE =
  "Your SSO account has no email — contact the HelpDesk admin to complete your SSO email.";

export class SsoAccessDeniedError extends Error {
  readonly reason: SsoDenyReason;
  readonly sub?: string;
  /** Sudah ada satu baris sso-auth-reject di titik asal (elak duplikat log). */
  logged = false;
  constructor(reason: SsoDenyReason = "unspecified", sub?: string) {
    super(`[sso] ${SSO_FORBIDDEN_MESSAGE} (${reason})`);
    this.name = "SsoAccessDeniedError";
    this.reason = reason;
    this.sub = sub;
  }
}

/**
 * Satu pintu untuk SEMUA jalur forbidden: catat `sso-auth-reject` + reason lalu
 * lempar. Dipakai verify maupun provision supaya tidak ada cabang 403 sunyi.
 */
export function denySsoAccess(
  reason: SsoDenyReason,
  sub?: string,
  label: RejectLabel = "provision-reject",
): never {
  const err = new SsoAccessDeniedError(reason, sub);
  err.logged = true;
  ssoAuthReject(label, { status: 403, reason });
  throw err;
}

export type VerifiedClaims = {
  sub: string;
  email: string;
  name: string | null;
  role: string;
  scope: string;
  iat: number;
  exp: number;
};

/* ---------- JWKS fetch + cache (hanya kunci) ---------- */

type JwksKey = {
  kty: string;
  kid?: string;
  use?: string;
  alg?: string;
  [k: string]: unknown;
};

type JwksCache = { keys: JwksKey[]; fetchedAt: number };

let jwksCache: JwksCache | null = null;
let jwksUrlCached = "";

/** Reset cache JWKS (untuk test). */
export function __testResetJwksCache(): void {
  jwksCache = null;
  jwksUrlCached = "";
}

async function fetchJwksKeys(jwksUrl: string): Promise<JwksKey[]> {
  let res: Response;
  try {
    res = await fetch(jwksUrl, { headers: { accept: "application/json" } });
  } catch {
    throw new SsoJwtError("JWKS prod tidak dapat dihubungi", "jwks-network");
  }
  if (!res.ok) throw new SsoJwtError(`JWKS prod HTTP ${res.status}`, "jwks-http");
  const data = (await res.json()) as { keys?: unknown };
  if (!data || !Array.isArray(data.keys) || data.keys.length === 0) {
    throw new SsoJwtError("JWKS prod kosong", "jwks-empty");
  }
  return data.keys as JwksKey[];
}

async function getJwksKeys(config: SsoConfig, forceRefresh: boolean): Promise<JwksKey[]> {
  const fresh =
    jwksCache &&
    jwksUrlCached === config.jwksUrl &&
    Date.now() - jwksCache.fetchedAt < config.jwksTtlMs;
  if (fresh && !forceRefresh) return jwksCache!.keys;
  const keys = await fetchJwksKeys(config.jwksUrl);
  jwksCache = { keys, fetchedAt: Date.now() };
  jwksUrlCached = config.jwksUrl;
  return keys;
}

/* ---------- Util base64url ---------- */

function b64urlDecode(input: string): Buffer {
  return Buffer.from(input, "base64url");
}

function parseSegment<T>(segment: string, label: string): T {
  try {
    return JSON.parse(b64urlDecode(segment).toString("utf8")) as T;
  } catch {
    throw new SsoJwtError(`${label} JWT tidak dapat diparse`, `${label}-parse`);
  }
}

/* ---------- Verifikasi signature RS256 ---------- */

function verifyRs256(signingInput: string, signature: Buffer, key: JwksKey): boolean {
  try {
    const publicKey = createPublicKey({ key: key as object, format: "jwk" });
    return createVerify("RSA-SHA256").update(signingInput).verify(publicKey, signature);
  } catch {
    return false;
  }
}

function pickCandidates(keys: JwksKey[], kid: string | undefined): JwksKey[] {
  const rsa = keys.filter((k) => k.kty === "RSA");
  if (kid) {
    const exact = rsa.filter((k) => k.kid === kid);
    return exact; // kid tak dikenal → pemanggil me-refresh sekali
  }
  return rsa;
}

/* ---------- Klaim role/scope — ekstraksi luas, normalisasi sesi ---------- */
/*
 * SA-HelpDesk 0011 §4.2. Single-akses sudah lolos lewat jalur lama; user
 * multi-akses (`CMS,SIMRS,HELPDESK`, array, `scopes`, nested metadata, `;`/`|`)
 * dulu jatuh ke `role-scope` buta. Sekarang EKSTRAKSI yang diperluas, tetapi
 * guard hilir TETAP exact: sesi hanya pernah menyimpan nilai ternormalisasi
 * `{role:"admin", scope:"HELPDESK"}` — tidak pernah string multi mentah.
 */

/** Kandidat tambahan setelah nama klaim dari env (env tetap prioritas pertama). */
const ROLE_CLAIM_FALLBACKS = ["role", "app_metadata.role", "user_metadata.role"];
const SCOPE_CLAIM_FALLBACKS = [
  "scope",
  "scopes",
  "app_metadata.scope",
  "user_metadata.scope",
  "user_metadata.scopes",
  "app_metadata.scopes",
];

type RejectReason = "role-mismatch" | "scope-missing" | "claim-shape";

export type ClaimCheck =
  | { ok: true; role: string; scope: string }
  | { ok: false; reason: RejectReason };

function claimCandidates(configured: string, fallbacks: string[]): string[] {
  return [configured, ...fallbacks].filter((v, i, all) => v && all.indexOf(v) === i);
}

/** Baca jalur bertitik (`app_metadata.role`) tanpa mengikuti array/prototipe. */
function readClaim(payload: Record<string, unknown>, path: string): unknown {
  let current: unknown = payload;
  for (const part of path.split(".")) {
    if (current === null || typeof current !== "object" || Array.isArray(current)) {
      return undefined;
    }
    if (!Object.prototype.hasOwnProperty.call(current, part)) return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

/**
 * Pemisah diperluas `/[\s,;|]+/` — `,` `;` `|` dan spasi. Array tiap elemen
 * boleh berisi multi nilai (`["CMS,SIMRS","HELPDESK"]`) → gabung lalu split.
 */
export function extractStringList(value: unknown): string[] {
  const parts = Array.isArray(value)
    ? value.filter((v): v is string => typeof v === "string")
    : typeof value === "string"
      ? [value]
      : [];
  return parts.flatMap((v) => v.split(/[\s,;|]+/)).filter(Boolean);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

/* ---------- Email — Lapis A (SA-HelpDesk 0012 §4.2) ---------- */

/** Batas panjang alamat email (≤ 320). */
const EMAIL_MAX_LEN = 320;
/** Satu `@` + domain bertitik. Regex ini juga memaksa `preferred_username` berbentuk email. */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Normalisasi + validasi satu kandidat email: `trim().toLowerCase()`, tolak
 * panjang > 320 dan bentuk bukan email. Kandidat tak valid → `""` (lanjut ke
 * kandidat berikutnya). TIDAK pernah mencatat nilai kandidat — PII.
 */
export function normalizeEmail(value: unknown): string {
  if (typeof value !== "string") return "";
  const email = value.trim().toLowerCase();
  if (!email || email.length > EMAIL_MAX_LEN) return "";
  return EMAIL_RE.test(email) ? email : "";
}

/**
 * Lapis A (§4.2): kandidat email berurutan, PERTAMA yang valid menang.
 * Sumber = JWT terverifikasi (`payload`) lalu body edge (`data`), tanpa network.
 * 1 `payload.email` · 2 `user_metadata.email`/`app_metadata.email` · 3 `emails[]`
 * · 4 `upn` · 5 `preferred_username` (wajib mengandung `@`) · 6 `data.user.email`.
 */
export function extractEmail(payload: Record<string, unknown>, data?: unknown): string {
  const candidates: Array<() => string> = [
    () => normalizeEmail(payload.email),
    () => normalizeEmail(readClaim(payload, "user_metadata.email")),
    () => normalizeEmail(readClaim(payload, "app_metadata.email")),
    () => {
      const emails = payload.emails;
      if (!Array.isArray(emails)) return "";
      for (const item of emails) {
        const email = normalizeEmail(item);
        if (email) return email;
      }
      return "";
    },
    () => normalizeEmail(payload.upn),
    () => normalizeEmail(payload.preferred_username),
    () => {
      const obj = data && typeof data === "object" ? (data as Record<string, unknown>) : null;
      const user = obj?.user;
      return user && typeof user === "object"
        ? normalizeEmail((user as Record<string, unknown>).email)
        : "";
    },
  ];
  for (const candidate of candidates) {
    const email = candidate();
    if (email) return email;
  }
  return "";
}

/**
 * SA-HelpDesk 0013 (P1): baca role/scope APA ADANYA untuk portal — tanpa guard
 * `admin/HELPDESK`. Masih memakai urutan kandidat + path bertitik yang sama
 * dengan jalur agen, tetapi TIDAK pernah menormalkan menjadi `admin/HELPDESK`.
 * Bentuk tak dikenal → string kosong (fail-closed di guard A1, bukan di sini).
 * NILAI klaim tidak pernah dicatat (PII/sensitif).
 */
function readClaimString(payload: Record<string, unknown>, paths: string[]): string {
  for (const path of paths) {
    const raw = readClaim(payload, path);
    if (raw === undefined) continue;
    if (typeof raw === "string") return raw.trim();
    if (Array.isArray(raw)) return extractStringList(raw).join(",");
    return "";
  }
  return "";
}

export function extractRoleScope(
  payload: Record<string, unknown>,
  roleClaim: string,
  scopeClaim: string,
): { role: string; scope: string } {
  return {
    role: readClaimString(payload, claimCandidates(roleClaim, ROLE_CLAIM_FALLBACKS)),
    scope: readClaimString(payload, claimCandidates(scopeClaim, SCOPE_CLAIM_FALLBACKS)),
  };
}

/**
 * SA-HelpDesk 0014 (fix regresi admin multi-akses) — cabang detect-role memakai
 * verifier portal yang mengembalikan role/scope MENTAH. Untuk user dengan
 * `scope: "CMS,SIMRS,HELPDESK"` (atau array/`;`/`|`/`scopes` plural), nilai itu
 * TIDAK sama dengan `"HELPDESK"` sehingga `isSsoAdmin` exact mengira non-admin.
 *
 * Helper ini menormalkan klaim menjadi `{role:"admin", scope:"HELPDESK"}` dengan
 * token-boundary exact (split-then-`===`, BUKAN `includes` substring — kontrak
 * SA 0011 §4.1/§4.2). Dipakai HANYA di cabang generik untuk memutus provision,
 * menulis sesi, dan memilih dashboard. Guard A1/P1 (`isSsoAdmin`) TETAP exact
 * dan TIDAK diubah; helper ini tidak pernah dipakai sebagai pengganti guard.
 */
export function normalizeAdminClaims(
  role: unknown,
  scope: unknown,
): { role: string; scope: string } | null {
  if (typeof role !== "string" || role.trim() !== SSO_REQUIRED_ROLE) return null;
  if (!extractStringList(scope).some((token) => token === SSO_REQUIRED_SCOPE)) return null;
  return { role: SSO_REQUIRED_ROLE, scope: SSO_REQUIRED_SCOPE };
}

/**
 * Scope (jalur AGEN): kandidat berurutan, PERTAMA yang "ada" menang. Terima
 * string | string[]; token hasil split dibandingkan per-token `=== "HELPDESK"`
 * (BUKAN substring). Null / angka / object → `claim-shape`; token ada tapi tanpa
 * HELPDESK → `scope-missing`.
 */
function checkScope(payload: Record<string, unknown>, scopeClaim: string): RejectReason | null {
  for (const path of claimCandidates(scopeClaim, SCOPE_CLAIM_FALLBACKS)) {
    const raw = readClaim(payload, path);
    if (raw === undefined) continue;
    if (typeof raw !== "string" && !isStringArray(raw)) return "claim-shape";
    if (!extractStringList(raw).some((token) => token === SSO_REQUIRED_SCOPE)) {
      return "scope-missing";
    }
    return null;
  }
  return "claim-shape";
}

/**
 * Kandidat berurutan; PERTAMA yang "ada" (bukan undefined) menang — termasuk
 * bila bentuknya salah → tolak, jangan lanjut ke kandidat berikutnya (anti-bypass).
 * Role wajib string trim exact `admin` (case-sensitive); array/object → `claim-shape`,
 * string lain → `role-mismatch`, tidak ada sama sekali → `role-mismatch`.
 * Hasil selalu dinormalisasi `{role:"admin", scope:"HELPDESK"}`.
 */
export function checkRoleScope(
  payload: Record<string, unknown>,
  roleClaim: string,
  scopeClaim: string,
): ClaimCheck {
  for (const path of claimCandidates(roleClaim, ROLE_CLAIM_FALLBACKS)) {
    const raw = readClaim(payload, path);
    if (raw === undefined) continue;
    if (typeof raw !== "string") return { ok: false, reason: "claim-shape" };
    if (raw.trim() !== SSO_REQUIRED_ROLE) return { ok: false, reason: "role-mismatch" };
    const scopeReason = checkScope(payload, scopeClaim);
    if (scopeReason) return { ok: false, reason: scopeReason };
    return { ok: true, role: SSO_REQUIRED_ROLE, scope: SSO_REQUIRED_SCOPE };
  }
  return { ok: false, reason: "role-mismatch" };
}

function checkTimeClaims(payload: Record<string, unknown>): { iat: number; exp: number } {
  const nowS = Math.floor(Date.now() / 1000);
  const exp = payload.exp;
  const nbf = payload.nbf;
  const iat = payload.iat;
  if (typeof exp !== "number") throw new SsoJwtError("klaim exp hilang", "exp-missing");
  if (exp + CLOCK_SKEW_S <= nowS) throw new SsoJwtError("token kedaluwarsa", "expired");
  if (typeof nbf === "number" && nbf - CLOCK_SKEW_S > nowS) {
    throw new SsoJwtError("token belum berlaku (nbf)", "nbf");
  }
  if (typeof iat === "number" && iat - CLOCK_SKEW_S > nowS) {
    throw new SsoJwtError("token dari masa depan (iat)", "iat");
  }
  return { iat: typeof iat === "number" ? iat : 0, exp };
}

/** Model B FINAL: `iss` exact WAJIB; AUD SENGAJA TIDAK DIVALIDASI. */
function checkIssuer(payload: Record<string, unknown>, config: SsoConfig): void {
  if (payload.iss !== config.issuer) {
    throw new SsoJwtError("issuer tidak cocok", "issuer");
  }
}

async function verifyInner(
  token: string,
  enforceRoleScope: boolean,
): Promise<VerifiedClaims> {
  const config = getSsoConfig();
  requireSsoConfig(config);

  const parts = token.split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    throw new SsoJwtError("format token bukan JWT", "format");
  }
  const [hB64, pB64, sB64] = parts as [string, string, string];
  const header = parseSegment<{ alg?: unknown; kid?: unknown }>(hB64, "header");
  if (header.alg !== "RS256") {
    throw new SsoJwtError(
      `algoritma ditolak: ${String(header.alg ?? "?")} (wajib RS256)`,
      "algorithm",
    );
  }
  const kid = typeof header.kid === "string" ? header.kid : undefined;
  const signingInput = `${hB64}.${pB64}`;
  const signature = b64urlDecode(sB64);

  const tryKeys = async (forceRefresh: boolean): Promise<boolean> => {
    const keys = await getJwksKeys(config, forceRefresh);
    for (const key of pickCandidates(keys, kid)) {
      if (verifyRs256(signingInput, signature, key)) return true;
    }
    return false;
  };

  let ok = await tryKeys(false);
  if (!ok) {
    // kid tak dikenal (rotasi) → refresh sekali lalu coba semua RSA key.
    const keys = await getJwksKeys(config, true);
    for (const key of pickCandidates(keys, undefined)) {
      if (verifyRs256(signingInput, signature, key)) {
        ok = true;
        break;
      }
    }
  }
  if (!ok) throw new SsoJwtError("signature tidak valid", "signature");

  const payload = parseSegment<Record<string, unknown>>(pB64, "payload");
  if (typeof payload.sub !== "string" || !payload.sub) {
    throw new SsoJwtError("klaim sub hilang", "sub-missing");
  }
  checkIssuer(payload, config);
  const { iat, exp } = checkTimeClaims(payload);
  // Agen = guard exact TIDAK berubah. Portal = baca klaim asli, TANPA guard role.
  let role: string;
  let scope: string;
  if (enforceRoleScope) {
    const mapped = checkRoleScope(payload, config.roleClaim, config.scopeClaim);
    if (!mapped.ok) {
      // reason berkode saja — JANGAN log nilai klaim/email/sub/token (SA-0011 §4.2.5).
      denySsoAccess(mapped.reason, payload.sub, "role-scope");
    }
    // mapped.ok memastikan nilai ternormalisasi (tunggal) — guard hilir exact aman.
    role = mapped.role;
    scope = mapped.scope;
  } else {
    const raw = extractRoleScope(payload, config.roleClaim, config.scopeClaim);
    role = raw.role;
    scope = raw.scope;
  }
  // Lapis A: ekstraksi luas dari klaim terverifikasi (§4.2). NOL network di sini.
  const email = extractEmail(payload);
  const name =
    (typeof payload.name === "string" && payload.name.trim()) ||
    (typeof payload.preferred_username === "string" && payload.preferred_username.trim()) ||
    null;
  return { sub: payload.sub, email, name, role, scope, iat, exp };
}

async function runVerify(token: string, enforceRoleScope: boolean): Promise<VerifiedClaims> {
  try {
    return await verifyInner(token, enforceRoleScope);
  } catch (err) {
    if (err instanceof SsoJwtError) {
      ssoAuthReject("jwt-invalid", { reason: err.code });
    }
    throw err;
  }
}

/**
 * Verifikasi penuh JWT: RS256 via JWKS prod (cache + 1x retry kid) → iss + expiry
 * (skew 60 dtk) → guard exact. TANPA validasi AUD. Satu baris reject log per
 * kegagalan, tanpa nilai sensitif. Dipakai agen (`/app/*`).
 */
export async function verifySupabaseJwt(token: string): Promise<VerifiedClaims> {
  return runVerify(token, true);
}

/**
 * SA-HelpDesk 0013 — verifikasi kriptografi IDENTIK (RS256/JWKS/iss/exp/skew),
 * TANPA guard role/scope. Dipakai portal (`/help/*`, `/desk/*`): role/scope asli
 * ikut ke sesi supaya guard A1 tetap bisa menolak di `/app/*`.
 */
export async function verifySupabaseJwtForPortal(token: string): Promise<VerifiedClaims> {
  return runVerify(token, false);
}
