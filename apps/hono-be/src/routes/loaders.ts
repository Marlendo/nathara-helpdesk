/**
 * Loader endpoints — the RSC data fetches of the 66 Next pages, moved to BE.
 *
 * Each loader calls the SAME `@/lib/(data|ticket-reads)` helper the original
 * `page.tsx` called, through the web-compat layer. The FE never touches the DB
 * or the edge directly (SA-0010 §5/§14).
 */
import { Hono, type Context } from "hono";
import { and, asc, count, eq, isNull, ne } from "@openhelpdesk/db";
import { db, deskApps, kbArticles, tickets, users } from "@openhelpdesk/db";
import { requireSso, type AuthEnv } from "../middlewares/auth";
import { errorResponse } from "../lib/errors";
import {
  ActionForbidden,
  ActionNotFound,
  ActionRedirect,
  runWithWebContext,
} from "../webshim/context";

type Ctx = Context<AuthEnv>;

async function withContext(c: Ctx, fn: () => Promise<Response>): Promise<Response> {
  const headers = new Headers(c.req.raw.headers);
  headers.set("x-tenant-slug", c.get("tenantSlug"));
  try {
    return await runWithWebContext(
      { headers, tenantSlug: c.get("tenantSlug"), revalidated: [] },
      fn,
    );
  } catch (err) {
    // Same translation as the action bridge: a guard redirect is data, not a
    // server failure. No body/header/token is ever logged.
    if (err instanceof ActionRedirect) return c.json({ redirect: err.url });
    if (err instanceof ActionNotFound) {
      return errorResponse(c, 404, "not_found", "Data tidak ditemukan.");
    }
    if (err instanceof ActionForbidden) {
      return errorResponse(c, 403, "forbidden", "Akses ditolak — hubungi admin HelpDesk.");
    }
    console.error("[hono-be] loader-error", c.req.path, err instanceof Error ? err.name : "unknown");
    return errorResponse(c, 500, "loader_failed", "Data gagal dimuat.");
  }
}

function many(v: unknown): string[] {
  if (!v) return [];
  return String(v)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function serializable(value: unknown): unknown {
  return JSON.parse(
    JSON.stringify(value, (_key, v) => (v instanceof Date ? v.toISOString() : v)),
  );
}

export const loaderRoutes = new Hono<AuthEnv>();

/** Identity used by the SPA shell — a thin translation of requireAgent(). */
loaderRoutes.get("/loaders/me", requireSso, async (c) => {
  return withContext(c, async () => {
    const { requireAgent } = await import("@/lib/session");
    const { tenant, agent, sessionEmail } = await requireAgent();
    return c.json({
      tenant: { id: tenant.id, slug: tenant.slug, name: tenant.name },
      agent: { id: agent.id, name: agent.name, email: agent.email, role: agent.role },
      sessionEmail,
    });
  });
});

/** Ticket inbox — mirrors apps/web/src/app/app/tickets/page.tsx:127-198. */
loaderRoutes.get("/loaders/tickets/inbox", requireSso, async (c) => {
  return withContext(c, async () => {
    const {
      DEFAULT_VIEWS,
      INBOX_SORTS,
      inboxFacets,
      listSavedViews,
      listTickets,
      viewCounts,
    } = await import("@/lib/data");
    const { requireAgent } = await import("@/lib/session");

    const { tenant, agent } = await requireAgent();
    const q = c.req.query();
    const teamViewId = q.tv;
    const view = (DEFAULT_VIEWS.find((v) => v.key === q.view)?.key ?? "mine") as string;
    const selection = { priorities: many(q.prio), channels: many(q.chan), orgs: many(q.org) };
    const urlSort = (INBOX_SORTS as readonly string[]).includes(q.sort ?? "")
      ? q.sort!
      : null;

    const [counts, savedViews, agents] = await Promise.all([
      viewCounts(tenant.id, agent.id),
      listSavedViews(tenant.id, agent.id),
      db
        .select({ id: users.id, name: users.name })
        .from(users)
        .where(and(eq(users.tenantId, tenant.id), ne(users.status, "disabled")))
        .orderBy(asc(users.name)),
    ]);

    const selectedView = teamViewId ? savedViews.find((v) => v.id === teamViewId) : undefined;
    const sort = urlSort ?? selectedView?.sort ?? "sla";
    const filters = {
      status: q.status,
      priority: q.priority,
      assignee: q.assignee,
      ...selection,
      sort,
      page: Math.max(1, Number(q.page) || 1),
    };
    const target = teamViewId ? { teamViewId } : view;
    const facets = await inboxFacets(tenant.id, target as never, agent.id, filters as never);
    let rows: unknown[] = [];
    let total = 0;
    let loadError = false;
    try {
      const result = await listTickets(tenant.id, target as never, agent.id, filters as never);
      rows = result.rows;
      total = result.total;
    } catch {
      loadError = true;
    }
    let firstLaunch = false;
    if (!loadError && total === 0 && !q.status && !q.priority && !q.assignee) {
      const [row] = await db
        .select({ n: count() })
        .from(tickets)
        .where(eq(tickets.tenantId, tenant.id));
      firstLaunch = (row?.n ?? 0) === 0;
    }
    return c.json(
      serializable({ counts, savedViews, agents, facets, rows, total, loadError, firstLaunch }),
    );
  });
});

/** Ticket detail — mirrors apps/web/src/app/app/tickets/[number]/page.tsx. */
loaderRoutes.get("/loaders/tickets/:number", requireSso, async (c) => {
  return withContext(c, async () => {
    const {
      DEFAULT_VIEWS,
      getTicketByNumber,
      listContactNotes,
      listMacrosForEditor,
      listTicketLinks,
      listTicketTasks,
      sameOrgTickets,
      viewTicketNumbers,
    } = await import("@/lib/data");
    const { unreadByTicket } = await import("@/lib/ticket-reads");
    const { requireAgent } = await import("@/lib/session");

    const { tenant, agent } = await requireAgent();
    const number = Number(c.req.param("number"));
    if (!Number.isFinite(number)) {
      return errorResponse(c, 400, "invalid_number", "Nomor tiket tidak valid.");
    }
    const view = (DEFAULT_VIEWS.find((v) => v.key === c.req.query("view"))?.key ?? "mine") as string;

    const [data, editorMacros, viewNumbers] = await Promise.all([
      getTicketByNumber(tenant.id, number),
      listMacrosForEditor(tenant.id),
      viewTicketNumbers(tenant.id, view as never, agent.id),
    ]);
    if (!data) return errorResponse(c, 404, "not_found", "Tiket tidak ditemukan.");

    const { ticket, requester } = data;
    // SA-0024 §8.4/§10.3: layanan yang diwujudkan dari tiket ini (bila ada).
    const linkedApps = await db
      .select({ id: deskApps.id, name: deskApps.name, visible: deskApps.visible })
      .from(deskApps)
      .where(
        and(
          eq(deskApps.tenantId, tenant.id),
          eq(deskApps.sourceTicketId, ticket.id),
          isNull(deskApps.deletedAt),
        ),
      )
      .orderBy(asc(deskApps.name));
    // SA-0027 §5.4: panel status akses untuk tiket `access_request` (read-only).
    const { accessRequestOfTicket } = await import("@/lib/desk/it-data");
    const linkedAccessRequest = await accessRequestOfTicket(tenant.id, ticket.id);
    const [noteRows, linkRows, orgTickets, publishedArticles, taskRows, unread] =
      await Promise.all([
        listContactNotes(tenant.id, requester.id),
        listTicketLinks(tenant.id, ticket.id),
        sameOrgTickets(tenant.id, ticket.organizationId, ticket.id),
        db
          .select({ id: kbArticles.id, title: kbArticles.title })
          .from(kbArticles)
          .where(and(eq(kbArticles.tenantId, tenant.id), eq(kbArticles.status, "published")))
          .orderBy(asc(kbArticles.title))
          .limit(50),
        listTicketTasks(tenant.id, ticket.id),
        unreadByTicket(tenant.id, agent.id, data.messages.map((m: { id: string }) => m.id)),
      ]);
    return c.json(
      serializable({
        ...data,
        editorMacros,
        viewNumbers,
        noteRows,
        linkRows,
        orgTickets,
        publishedArticles,
        taskRows,
        linkedApps,
        linkedAccessRequest,
        unread: [...unread.entries()],
        csatEnabled: (tenant.csatConfig as { enabled?: boolean } | null)?.enabled === true,
      }),
    );
  });
});

/** Generic KB list — reuses the same KB read helper as the old page. */
loaderRoutes.get("/loaders/kb", requireSso, async (c) => {
  return withContext(c, async () => {
    const { requireAgent } = await import("@/lib/session");
    const { tenant } = await requireAgent();
    const rows = await db
      .select()
      .from(kbArticles)
      .where(eq(kbArticles.tenantId, tenant.id))
      .orderBy(asc(kbArticles.title))
      .limit(200);
    return c.json(serializable({ rows }));
  });
});
