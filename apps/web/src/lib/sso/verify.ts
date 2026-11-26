/**
 * Verifikasi JWT RS256 prod via JWKS + cache (tanpa dependency baru —
 * memakai `node:crypto` saja agar tidak menambah approval supply-chain).
 *
 * Spesifikasi (SA §4):
 * - Algoritma RS256 wajib; tolak `none`/HS256/alg lain.
 * - JWKS di-cache 10 menit di memori proses (bukan cache decision user).
 * - 1x retry refresh JWKS bila `kid` tak dikenal (rotasi kunci).
 * - Cek `iss` + `aud` + `expiry` exact; skew ≤ 60 detik.
 * - Klaim role/scope: exact match `admin` + `HELPDESK`.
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

export class SsoJwtError extends Error {
  constructor(reason: string) {
    super(`[sso] token SSO tidak valid: ${reason}`);
    this.name = "SsoJwtError";
  }
}

export class SsoAccessDeniedError extends Error {
  readonly sub?: string;
  constructor(reason?: string, sub?: string) {
    super(
      `[sso] Akun Anda tidak memiliki akses HelpDesk — hubungi admin HelpDesk.${reason ? ` (${reason})` : ""}`,
    );
    this.name = "SsoAccessDeniedError";
    this.sub = sub;
  }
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
  const res = await fetch(jwksUrl, { headers: { accept: "application/json" } });
  if (!res.ok) throw new SsoJwtError(`JWKS prod HTTP ${res.status}`);
  const data = (await res.json()) as { keys?: unknown };
  if (!data || !Array.isArray(data.keys) || data.keys.length === 0) {
    throw new SsoJwtError("JWKS prod kosong");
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
    throw new SsoJwtError(`${label} JWT tidak dapat diparse`);
  }
}

/* ---------- Verifikasi signature RS256 ---------- */

function verifyRs256(
  signingInput: string,
  signature: Buffer,
  key: JwksKey,
): boolean {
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
    if (exact.length > 0) return exact;
    return []; // kid tak dikenal → pemanggil me-refresh sekali
  }
  return rsa;
}

/* ---------- Klaim role/scope — EXACT, tanpa normalisasi ---------- */

function extractStringList(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === "string");
  if (typeof value === "string") return value.split(/[\s,]+/).filter(Boolean);
  return [];
}

function checkRoleScope(
  payload: Record<string, unknown>,
  roleClaim: string,
  scopeClaim: string,
): { role: string; scope: string } | null {
  const role = payload[roleClaim];
  if (typeof role !== "string" || role !== SSO_REQUIRED_ROLE) return null;
  const scopeList = extractStringList(payload[scopeClaim]);
  if (!scopeList.includes(SSO_REQUIRED_SCOPE)) return null;
  return { role: SSO_REQUIRED_ROLE, scope: SSO_REQUIRED_SCOPE };
}

function checkTimeClaims(payload: Record<string, unknown>): { iat: number; exp: number } {
  const nowS = Math.floor(Date.now() / 1000);
  const exp = payload.exp;
  const nbf = payload.nbf;
  const iat = payload.iat;
  if (typeof exp !== "number") throw new SsoJwtError("klaim exp hilang");
  if (exp + CLOCK_SKEW_S <= nowS) throw new SsoJwtError("token kedaluwarsa");
  if (typeof nbf === "number" && nbf - CLOCK_SKEW_S > nowS) {
    throw new SsoJwtError("token belum berlaku (nbf)");
  }
  if (typeof iat === "number" && iat - CLOCK_SKEW_S > nowS) {
    throw new SsoJwtError("token dari masa depan (iat)");
  }
  return { iat: typeof iat === "number" ? iat : 0, exp };
}

function checkIssuerAudience(
  payload: Record<string, unknown>,
  config: SsoConfig,
): void {
  if (payload.iss !== config.issuer) {
    throw new SsoJwtError("issuer tidak cocok");
  }
  // `aud` string atau array — exact match salah satunya.
  const aud = payload.aud;
  const ok = typeof aud === "string" ? aud === config.audience : Array.isArray(aud) && aud.includes(config.audience);
  if (!ok) throw new SsoJwtError("audience tidak cocok");
}

/**
 * Verifikasi penuh JWT Supabase prod: signature RS256 via JWKS prod (cache +
 * 1x retry kid tak dikenal) → cek `iss` + `aud` + `expiry` (skew ≤ 60 dtk) →
 * guard exact `admin` + `HELPDESK`.
 */
export async function verifySupabaseJwt(token: string): Promise<VerifiedClaims> {
  const config = getSsoConfig();
  requireSsoConfig(config);

  const parts = token.split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    throw new SsoJwtError("format token bukan JWT");
  }
  const [hB64, pB64, sB64] = parts as [string, string, string];
  const header = parseSegment<{ alg?: unknown; kid?: unknown }>(hB64, "header");
  if (header.alg !== "RS256") {
    throw new SsoJwtError(`algoritma ditolak: ${String(header.alg ?? "?")} (wajib RS256)`);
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
    // kid tak dikenal (rotasi) → refresh sekali lalu coba lagi.
    const keys = await getJwksKeys(config, true);
    const candidates = pickCandidates(keys, undefined);
    for (const key of candidates) {
      if (verifyRs256(signingInput, signature, key)) {
        ok = true;
        break;
      }
    }
  }
  if (!ok) throw new SsoJwtError("signature tidak valid");

  const payload = parseSegment<Record<string, unknown>>(pB64, "payload");
  if (typeof payload.sub !== "string" || !payload.sub) {
    throw new SsoJwtError("klaim sub hilang");
  }
  checkIssuerAudience(payload, config);
  const { iat, exp } = checkTimeClaims(payload);
  const mapped = checkRoleScope(payload, config.roleClaim, config.scopeClaim);
  if (!mapped) {
    throw new SsoAccessDeniedError("klaim role/scope bukan admin+HELPDESK exact", payload.sub);
  }
  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const name =
    (typeof payload.name === "string" && payload.name.trim()) ||
    (typeof payload.preferred_username === "string" && payload.preferred_username.trim()) ||
    null;
  return { sub: payload.sub, email, name, role: mapped.role, scope: mapped.scope, iat, exp };
}
