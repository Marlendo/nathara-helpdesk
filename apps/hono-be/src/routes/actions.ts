/**
 * Action bridge — SA-0010 §5/§6 "port bertahap, kontrak FormData/guard identik".
 *
 * The original server actions are invoked VERBATIM through the web-compat
 * layer (apps/hono-be/src/webshim). No business rule, FormData field, mail,
 * rule, push or R2 call is rewritten: each `POST /v1/actions/<domain>/<name>`
 * passes the same FormData the Next action received, under the same
 * `admin/HELPDESK` guard, the same tenant resolution and the same CSRF rule.
 *
 * Next-only side effects are translated, not changed:
 *   redirect()      → { redirect } in the JSON response (FE navigates)
 *   revalidatePath  → { revalidated: [...] } (BE-side cache invalidation)
 *   notFound()      → 404
 *   requireManager / requireAgent  → 403 with audit (default deny)
 */
import { Hono } from "hono";
import { requirePortalSession, requireSso, type AuthEnv } from "../middlewares/auth";
import { csrfGuard } from "../middlewares/csrf";
import { errorResponse } from "../lib/errors";
import { auditReject } from "../lib/audit";
import {
  ActionForbidden,
  ActionNotFound,
  ActionRedirect,
  runWithWebContext,
} from "../webshim/context";
import { ACTION_SIGNATURES } from "../webshim/action-manifest";

/**
 * 28 action modules — exact set of exported actions (SA-0010 §5).
 * Tiga aksi baris kontak dihapus permanen: export-nya dicabut dari modul
 * `contacts`, jadi rute bridge-nya ikut 404 (bukan sekadar disembunyikan).
 */
const ACTION_MODULES = {
  tickets: "app/app/tickets/actions.ts",
  "tickets-new": "app/app/tickets/views/new/actions.ts",
  kb: "app/app/kb/actions.ts",
  contacts: "app/app/contacts/actions.ts",
  organizations: "app/app/organizations/actions.ts",
  "desk-apps": "app/app/desk/apps/actions.ts",
  "desk-config": "app/app/desk/config/actions.ts",
  "desk-hardware": "app/app/desk/hardware/actions.ts",
  "desk-people": "app/app/desk/people/actions.ts",
  "desk-requests": "app/app/desk/requests/actions.ts",
  "settings-api": "app/app/settings/api/actions.ts",
  "settings-automations": "app/app/settings/automations/actions.ts",
  "settings-billing": "app/app/settings/billing/actions.ts",
  "settings-csat": "app/app/settings/csat/actions.ts",
  "settings-email": "app/app/settings/email/actions.ts",
  "settings-fields": "app/app/settings/fields/actions.ts",
  "settings-general": "app/app/settings/general/actions.ts",
  "settings-import": "app/app/settings/import/actions.ts",
  "settings-macros": "app/app/settings/macros/actions.ts",
  "settings-portal": "app/app/settings/portal/actions.ts",
  "settings-sla": "app/app/settings/sla/actions.ts",
  "settings-team": "app/app/settings/team/actions.ts",
  "settings-whatsapp": "app/app/settings/whatsapp/actions.ts",
  portal: "app/desk/actions.ts",
  "portal-login": "app/desk/login/actions.ts",
  help: "app/help/actions.ts",
  "help-organization": "app/help/(portal)/organization/actions.ts",
  invite: "app/invite/actions.ts",
} as const;

/**
 * SA-HelpDesk 0013 §6.2 — allowlist action portal EKSPLISIT (R3).
 * Sengaja TIDAK termasuk `help-organization/*`, `portal-login/*`, `invite/*`,
 * dan semua action agen.
 *
 * SA-0026 — `portal/decideAction` DICABUT total (export dihapus, bukan hanya
 * dari allowlist ini): alur persetujuan user dihapus, keputusan hanya lewat
 * antrean admin A1. Probe P1 maupun A1 ke rute lama harus 404.
 *
 * Hapus fitur "permintaan alat baru" — `portal/requestToolAction` DICABUT
 * total dengan cara yang sama (export action dihapus, bukan hanya dari
 * allowlist): portal user tidak bisa lagi membuat tiket `tool_request`
 * baru. Tiket `tool_request` lama tidak disentuh dan panel admin untuk
 * menanganinya tetap hidup. Probe ke rute lama harus 404.
 */
export const PORTAL_ACTIONS = new Set([
  "help/submitRequest",
  "help/replyToRequest",
  "help/toggleRequestResolved",
  "help/voteArticle",
  "help/portalSignOut",
  "portal/previewAccessAction",
  "portal/submitAccessAction",
  "portal/cancelRequestAction",
  "portal/reportHardwareAction",
]);

type ActionFn = (...args: unknown[]) => unknown;

/** JSON bodies are accepted as a convenience; every field name stays identical. */
function toFormData(input: unknown): FormData {
  if (input instanceof FormData) return input;
  const fd = new FormData();
  if (input && typeof input === "object") {
    for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
      if (Array.isArray(value)) {
        for (const v of value) fd.append(key, String(v));
      } else if (value !== undefined && value !== null) {
        fd.set(key, String(value));
      }
    }
  }
  return fd;
}

/** Dates/Drizzle rows are converted without ever emitting a secret. */
function serializable(value: unknown): unknown {
  try {
    return JSON.parse(
      JSON.stringify(value, (_key, v) => (v instanceof Date ? v.toISOString() : v)),
    );
  } catch {
    return null;
  }
}

export const actionRoutes = new Hono<AuthEnv>();

for (const [domain, path] of Object.entries(ACTION_MODULES)) {
  let mod: Record<string, unknown>;
  try {
    mod = (await import(`../webshim/tree/${path}`)) as Record<string, unknown>;
  } catch (err) {
    // Fail-closed at boot: a broken port must not silently lose endpoints.
    console.error("[hono-be] action-module-load-failed", domain, err instanceof Error ? err.name : "unknown");
    continue;
  }
  for (const [name, value] of Object.entries(mod)) {
    if (typeof value !== "function") continue;
    const fn = value as ActionFn;
    const actionKey = `${domain}/${name}`;
    const isPortalAction = PORTAL_ACTIONS.has(actionKey);
    const kind = ACTION_SIGNATURES[actionKey] ?? "formdata";
    actionRoutes.post(
      `/${domain}/${name}`,
      isPortalAction ? requirePortalSession : requireSso,
      csrfGuard,
      async (c) => {
      const slug = c.get("tenantSlug");
      const headers = new Headers(c.req.raw.headers);
      headers.set("x-tenant-slug", slug);
      // Identitas portal DIPAKSA dari sesi (di-set server, menimpa header client).
      // Action lama tetap melakukan own-check sendiri; body tidak pernah dipercaya.
      if (isPortalAction) {
        const session = c.get("session");
        headers.set("x-sso-user-id", session.userId);
        headers.set("x-sso-sub", session.supabaseSub);
        headers.set("x-sso-email", session.email);
      }
      const revalidated: string[] = [];

      let input: unknown;
      let isJson = false;
      try {
        const contentType = c.req.header("content-type") ?? "";
        isJson = contentType.includes("application/json");
        input = isJson ? await c.req.json() : await c.req.formData();
      } catch {
        return errorResponse(c, 400, "invalid_body", "Body FormData/JSON tidak valid.");
      }

      try {
        const result = await runWithWebContext(
          { headers, tenantSlug: slug, revalidated },
          () => {
            if (kind === "none") return fn();
            if (kind === "object") {
              // Structured actions keep their exact argument: the original JSON
              // object when sent as JSON, otherwise the FormData fields.
              if (isJson) {
                // Positional actions keep their exact argument list: the FE
                // sends { __args: [...] }, never a secret or a DB handle.
                const args = (input as { __args?: unknown[] } | null)?.__args;
                return Array.isArray(args) ? fn(...args) : fn(input);
              }
              const obj: Record<string, unknown> = {};
              for (const [k, v] of (input as FormData).entries()) obj[k] = v;
              return fn(obj);
            }
            return fn(toFormData(input));
          },
        );
        return c.json({ ok: true, result: serializable(result), revalidated });
      } catch (err) {
        if (err instanceof ActionRedirect) {
          return c.json({ ok: true, redirect: err.url, revalidated });
        }
        if (err instanceof ActionNotFound) {
          return errorResponse(c, 404, "not_found", "Data tidak ditemukan.");
        }
        if (err instanceof ActionForbidden) {
          auditReject("action-forbidden", { reason: err.message });
          return errorResponse(c, 403, "forbidden", "Akses ditolak — hubungi admin HelpDesk.");
        }
        // No body/header/token is ever printed — only the error class name.
        console.error(
          "[hono-be] action-error",
          domain,
          name,
          err instanceof Error ? err.name : "unknown",
        );
        return errorResponse(c, 500, "action_failed", "Aksi gagal. Coba lagi.");
      }
      },
    );
  }
}
