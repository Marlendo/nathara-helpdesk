/**
 * POST /api/auth/logout (+ GET) — keluar: hapus cookie sesi app (sliding
 * ≤24 jam berakhir di sini) lalu kembali ke /login. Revoke = expiry pendek
 * IdP + sesi app dihapus; denylist DB fase-1 TIDAK perlu (keputusan PM).
 */
import { NextResponse } from "next/server";
import { clearSsoSessionCookie } from "@/lib/sso";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.headers.append("set-cookie", clearSsoSessionCookie());
  return res;
}

export async function GET(request: Request) {
  const res = NextResponse.redirect(new URL("/login", request.url));
  res.headers.append("set-cookie", clearSsoSessionCookie());
  return res;
}
