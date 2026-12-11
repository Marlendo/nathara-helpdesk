/**
 * Sesi aplikasi SSO — cookie HMAC-SHA256 `ohd-sso` (httpOnly, SameSite=Lax,
 * Secure bila APP_URL https). Sliding expiry maks 24 jam; refresh di midpoint,
 * BUKAN tiap request; tanpa sesi tamu.
 *
 * Format: `v1.<body base64url>.<sig base64url>` — body = {userId, supabaseSub,
 * email, name, role, scope, iat, exp}. Pembacaan: verifikasi signature + expiry.
 * Secret HANYA `SSO_SESSION_SECRET` ≥32 char via file VPS (tanpa fallback).
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import {
  SSO_SESSION_MAX_AGE_S,
  SSO_SESSION_SECRET_MIN,
  getSsoConfig,
  requireSsoConfig,
} from "./config";

export const SSO_SESSION_COOKIE = "ohd-sso";
export const SSO_STATE_COOKIE = "ohd-sso-state";
export const SSO_VERIFIER_COOKIE = "ohd-sso-verifier";
export const SSO_NEXT_COOKIE = "ohd-sso-next";

/**
 * SA-HelpDesk 0014 §3.2 opsi-1 — sentinel untuk `next` generik/detect-role.
 * BUKAN path: tidak tabrakan dengan deep-link agen `/app/tickets/42`, dan
 * ikut ditandatangani + diikat `state` bersama 3 cookie flow yang sudah ada.
 */
export const SSO_DETECT_NEXT = "__detect__";

/** Dashboard kanonik pasca-exchange (konstanta, bukan gema input user). */
export const SSO_ADMIN_DASHBOARD = "/app/tickets";
/** SA-0016: dashboard non-admin generik kini `/user` (menggantikan `/help`). */
export const SSO_PORTAL_DASHBOARD = "/user";

/** Refresh sliding hanya bila sisa umur < setengah maks (12 jam), bukan tiap request. */
export const SSO_SLIDING_THRESHOLD_S = Math.floor(SSO_SESSION_MAX_AGE_S / 2);

export type SsoSession = {
  userId: string;
  supabaseSub: string;
  email: string;
  name: string;
  role: string;
  scope: string;
};

type SessionPayload = SsoSession & { iat: number; exp: number };

function secret(): string {
  const s = getSsoConfig().sessionSecret;
  if (!s || s.length < SSO_SESSION_SECRET_MIN) {
    throw new Error(`[sso] SSO_SESSION_SECRET wajib ≥${SSO_SESSION_SECRET_MIN} char via file VPS`);
  }
  return s;
}

function b64url(bytes: Uint8Array | string): string {
  return Buffer.from(bytes).toString("base64url");
}

function sign(bodyB64: string): string {
  return b64url(createHmac("sha256", secret()).update(bodyB64).digest());
}

function encode(payload: Record<string, unknown>): string {
  const body = b64url(JSON.stringify(payload));
  return `v1.${body}.${sign(body)}`;
}

function decode<T>(signed: string): T | null {
  const parts = signed.split(".");
  if (parts.length !== 3 || parts[0] !== "v1" || !parts[1] || !parts[2]) return null;
  let sig: Buffer;
  let expected: Buffer;
  try {
    sig = Buffer.from(parts[2], "base64url");
    expected = Buffer.from(sign(parts[1]), "base64url");
  } catch {
    return null;
  }
  if (sig.length !== expected.length || !timingSafeEqual(sig, expected)) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}

function useSecureCookies(): boolean {
  const appUrl = process.env.APP_URL ?? "";
  if (appUrl.startsWith("https://")) return true;
  if (appUrl.startsWith("http://")) return false;
  return process.env.NODE_ENV === "production";
}

function flags(maxAgeS: number): string {
  return `Path=/; Max-Age=${maxAgeS}; HttpOnly; SameSite=Lax${useSecureCookies() ? "; Secure" : ""}`;
}

function clear(name: string): string {
  return `${name}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${useSecureCookies() ? "; Secure" : ""}`;
}

/** Terbitkan cookie sesi aplikasi (sliding, maks 24 jam). */
export function createSsoSessionCookie(session: SsoSession): string {
  const nowS = Math.floor(Date.now() / 1000);
  const value = encode({ ...session, iat: nowS, exp: nowS + SSO_SESSION_MAX_AGE_S });
  return `${SSO_SESSION_COOKIE}=${value}; ${flags(SSO_SESSION_MAX_AGE_S)}`;
}

function payloadFromCookie(raw: string | undefined): SessionPayload | null {
  if (!raw) return null;
  const p = decode<Partial<SessionPayload>>(raw);
  if (
    !p ||
    typeof p.userId !== "string" ||
    typeof p.supabaseSub !== "string" ||
    typeof p.email !== "string" ||
    typeof p.exp !== "number"
  ) {
    return null;
  }
  if (p.exp * 1000 <= Date.now()) return null;
  return p as SessionPayload;
}

/** Baca + validasi cookie sesi. Null bila tidak ada/kedaluwarsa/rusak. */
export function readSsoSession(cookieHeader: string | null): SsoSession | null {
  const p = payloadFromCookie(parseCookies(cookieHeader).get(SSO_SESSION_COOKIE));
  if (!p) return null;
  return {
    userId: p.userId,
    supabaseSub: p.supabaseSub,
    email: p.email,
    name: typeof p.name === "string" ? p.name : "",
    role: typeof p.role === "string" ? p.role : "",
    scope: typeof p.scope === "string" ? p.scope : "",
  };
}

/**
 * Sliding H2: hanya kalau sisa umur < 12 jam. Identitas SAMA, exp di-reset
 * ke now+24 jam, ditandatangani ulang. Fail-open terbatas pada sisa umur
 * sesi lama bila re-issue gagal (BUKAN bypass). Bukan refresh tiap request.
 */
export function slidingSsoCookie(cookieHeader: string | null): string | null {
  const p = payloadFromCookie(parseCookies(cookieHeader).get(SSO_SESSION_COOKIE));
  if (!p) return null;
  const nowS = Math.floor(Date.now() / 1000);
  if (p.exp - nowS >= SSO_SLIDING_THRESHOLD_S) return null;
  try {
    return createSsoSessionCookie({
      userId: p.userId,
      supabaseSub: p.supabaseSub,
      email: p.email,
      name: typeof p.name === "string" ? p.name : "",
      role: typeof p.role === "string" ? p.role : "",
      scope: typeof p.scope === "string" ? p.scope : "",
    });
  } catch {
    return null;
  }
}

/** Tambahkan Set-Cookie sliding ke respons bila ambang batas terlampaui. */
export function withSlidingSsoSession<T extends Response>(response: T, cookieHeader: string | null): T {
  const rotated = slidingSsoCookie(cookieHeader);
  if (rotated) response.headers.append("set-cookie", rotated);
  return response;
}

/** Hapus cookie sesi (logout). */
export function clearSsoSessionCookie(): string {
  return clear(SSO_SESSION_COOKIE);
}

/* ---------- Cookie flow sementara (3 cookie, state + verifier + next; 10 menit) ---------- */

export function createSsoFlowCookies(input: {
  state: string;
  verifier: string;
  next: string;
}): string[] {
  const maxAge = 10 * 60;
  const iat = Date.now();
  return [
    `${SSO_STATE_COOKIE}=${encode({ state: input.state, iat })}; ${flags(maxAge)}`,
    `${SSO_VERIFIER_COOKIE}=${encode({ verifier: input.verifier, state: input.state, iat })}; ${flags(maxAge)}`,
    `${SSO_NEXT_COOKIE}=${encode({ next: input.next, state: input.state, iat })}; ${flags(maxAge)}`,
  ];
}

export type SsoFlowCookies = { state: string; verifier: string; next: string };

/** Semua cookie flow ditandatangani + terikat pada `state` yang sama. */
export function readSsoFlowCookies(cookieHeader: string | null): SsoFlowCookies | null {
  const jar = parseCookies(cookieHeader);
  const s = decode<{ state: string; iat: number }>(jar.get(SSO_STATE_COOKIE) ?? "");
  const v = decode<{ verifier: string; state: string; iat: number }>(
    jar.get(SSO_VERIFIER_COOKIE) ?? "",
  );
  const n = decode<{ next: string; state: string; iat: number }>(jar.get(SSO_NEXT_COOKIE) ?? "");
  if (!s || !v || !n || !s.state || s.state !== v.state || s.state !== n.state) return null;
  if (Date.now() - s.iat > 10 * 60 * 1000) return null;
  return { state: s.state, verifier: v.verifier, next: n.next };
}

export function clearSsoFlowCookies(): string[] {
  return [SSO_STATE_COOKIE, SSO_VERIFIER_COOKIE, SSO_NEXT_COOKIE].map(clear);
}

/**
 * Tujuan lanjutan — HANYA path internal (`/app/*` agen, `/user/*` dashboard +
 * `/desk/*` + `/help/*` portal lama yang masih diterima). Anti open-redirect:
 * `//`, skema, dan path luar tetap ditolak.
 * SA-HelpDesk 0013 §6.2 + 0016 §7.2 — tidak melebarkan ke host luar.
 */
export function safeNext(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/app";
  return isInternalNext(raw) ? raw : "/app";
}

/**
 * SA-HelpDesk 0014 §3.2 — klasifikasi `next` di INITIATE (sebelum exchange).
 *
 * - A eksplisit portal (`/user/*`, `/help/*`, `/desk/*`) → dipertahankan apa adanya.
 * - B eksplisit agen deep-link (`/app/...`, LEBIH DALAM dari `/app`) → dipertahankan.
 * - C generik (absen, `/app` polos, `/`, atau nilai ditolak) → sentinel signed.
 *
 * TIDAK memakai `safeNext` untuk menandai generik: `safeNext(null)` dan
 * `safeNext("/app")` sama-sama `/app`, jadi `/app` polos TIDAK boleh dipakai
 * sebagai penanda (tabrakan dengan kelas B).
 */
export function classifyNext(raw: string | null | undefined): string {
  if (typeof raw !== "string" || !raw || !isInternalNext(raw)) return SSO_DETECT_NEXT;
  if (raw === "/app" || raw === "/app/") return SSO_DETECT_NEXT;
  return raw;
}

/** True bila nilai cookie flow adalah sentinel detect-role (kelas C). */
export function isDetectNext(raw: string | null | undefined): boolean {
  return raw === SSO_DETECT_NEXT;
}

/**
 * Path portal yang diizinkan (dipakai exchange untuk memilih jalur provision).
 * SA-0016: `/user/*` ikut portal — bookmark `/help*`/`/desk*` lama tetap diterima
 * (FE redirect ke `/user`), tapi `/app` TIDAK pernah dianggap portal.
 */
export function isPortalNext(raw: string | null | undefined): boolean {
  return typeof raw === "string" && /^\/(user|desk|help)(\/|$)/.test(raw) && !raw.startsWith("//");
}

function isInternalNext(raw: string): boolean {
  return /^\/(app|user|desk|help)(\/|$)/.test(raw);
}

export function parseCookies(header: string | null): Map<string, string> {
  const jar = new Map<string, string>();
  if (!header) return jar;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i <= 0) continue;
    jar.set(part.slice(0, i).trim(), part.slice(i + 1).trim());
  }
  return jar;
}

/** Guard konfigurasi sesi — dipakai sebelum terbitkan cookie. */
export function requireSessionConfig(): void {
  requireSsoConfig(getSsoConfig());
}
