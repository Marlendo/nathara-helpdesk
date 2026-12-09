/**
 * Web-compat `requireAgent()` — same shape as apps/web/src/lib/session.ts, but
 * backed by the BE's SSO session verifier and the request context populated by
 * the Hono bridge. Contract (tenant + agent + guard) is IDENTICAL.
 */
import { eq } from "@/lib/orm-shim";
import { db, tenants, users } from "@openhelpdesk/db";
import {
  readSsoSession,
  type SsoSession,
} from "../../../lib/session";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ActionForbidden } from "../../context";

export type CurrentAgent = {
  tenant: typeof tenants.$inferSelect;
  agent: typeof users.$inferSelect;
  sessionEmail: string;
  sso: SsoSession;
};

type Resolution =
  | { status: "ok"; value: CurrentAgent }
  | { status: "anonymous" }
  | { status: "not-member" }
  | { status: "forbidden" };

/** Exact-match canonical guard (SA-0010 §2). */
export function isHelpdeskAdmin(sso: SsoSession | null): boolean {
  return Boolean(sso && sso.role === "admin" && sso.scope === "HELPDESK");
}

async function resolveAgent(): Promise<Resolution> {
  const h = await headers();
  const sso = readSsoSession(h.get("cookie"));
  if (!sso) return { status: "anonymous" };
  if (!isHelpdeskAdmin(sso)) return { status: "forbidden" };

  const slug = h.get("x-tenant-slug") || process.env.DEFAULT_TENANT_SLUG?.trim() || "helpdesk";
  const [tenant] = await db.select().from(tenants).where(eq(tenants.slug, slug));
  if (!tenant) return { status: "anonymous" };

  const [agent] = await db.select().from(users).where(eq(users.id, sso.userId));
  if (!agent || agent.tenantId !== tenant.id || agent.status === "disabled") {
    return { status: "not-member" };
  }
  return { status: "ok", value: { tenant, agent, sessionEmail: sso.email, sso } };
}

export async function requireAgent(): Promise<CurrentAgent> {
  const res = await resolveAgent();
  if (res.status === "forbidden") throw new ActionForbidden("akses ditolak: admin/HELPDESK");
  if (res.status === "anonymous") redirect("/login");
  if (res.status === "not-member") redirect("/login?error=not-a-member");
  return res.value;
}

export async function apiAgent(): Promise<CurrentAgent | null> {
  const res = await resolveAgent();
  return res.status === "ok" ? res.value : null;
}

export function isManager(role: string): boolean {
  return role === "owner" || role === "admin";
}

export async function requireManager(): Promise<CurrentAgent> {
  const current = await requireAgent();
  if (!isManager(current.agent.role)) {
    throw new Error("Hanya manager yang dapat mengubah pengaturan.");
  }
  return current;
}
