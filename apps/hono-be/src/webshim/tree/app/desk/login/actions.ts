"use server";

/**
 * Employee sign-in actions — DINONAKTIFKAN FASE-1 (portal-link dimatikan, diganti SSO).
 */
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { PORTAL_COOKIE } from "@/lib/portal-auth";

export async function requestDeskMagicLink(_formData: FormData): Promise<never> {
  throw new Error("[portal] DINONAKTIFKAN fase-1 — diganti SSO.");
}

export async function deskSignOut() {
  const jar = await cookies();
  jar.delete(PORTAL_COOKIE);
  redirect("/user/desk");
}
