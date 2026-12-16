/**
 * Resource loaders — data behind the 66 Next page.tsx files, moved to BE.
 *
 * Contract (SA-0010 §5/§14):
 * - FE only calls same-origin `GET /v1/loaders/resource/:key` (never DB/edge).
 * - Guard = `requireSso` untuk key agen, `requirePortalSession` untuk 12 key
 *   `portal/*` (SA-HelpDesk 0013). Key tidak dikenal → 404.
 * - Every read is tenant-scoped through `requireAgent()` / `tenant_id`.
 * - Sensitive columns are stripped before JSON crosses to the browser.
 * - Where an original `@/lib/*` helper exists, it is CALLED, not reimplemented.
 */
import { Hono, type Context } from "hono";
import { createMiddleware } from "hono/factory";
import {
  db,
  getTableName,
  sql,
  accessApprovals,
  accessGrants,
  accessRequestState,
  accessRequests,
  accessReviewItems,
  accessReviews,
  aiSettings,
  apiKeys,
  approvalDecision,
  approvalStep,
  attachments,
  auditEvents,
  automationRules,
  automationRuns,
  businessHours,
  contacts,
  contactNotes,
  contactOrganizations,
  csatResponses,
  deskAppAutoGroups,
  deskApps,
  deskAppTiers,
  deskConnectors,
  deskDelegations,
  deskSettings,
  deskSodRules,
  emailDeliveries,
  emailSettings,
  formFields,
  hardwareAssets,
  importRuns,
  kbArticles,
  kbCategories,
  lifecyclePlans,
  lifecycleTasks,
  macros,
  mailboxes,
  orgAdminGrants,
  organizations,
  people,
  peopleGroups,
  provisioningJobs,
  shadowFindings,
  slaPolicies,
  ssoAuthEvents,
  teamMembers,
  teams,
  ticketFields,
  ticketForms,
  ticketMessages,
  tickets,
  users,
  withTenant,
  verifiedDomains,
  views,
  webhookDeliveries,
  webhooks,
  whatsappSettings,
} from "@openhelpdesk/db";
import { getDeskConfig } from "@openhelpdesk/desk";
import { requirePortalSession, requireSso, type AuthEnv } from "../middlewares/auth";
import { errorResponse, errorTrace } from "../lib/errors";
import { resolveResourceKey } from "./resource-key";
import {
  ActionForbidden,
  ActionNotFound,
  ActionRedirect,
  runWithWebContext,
} from "../webshim/context";

type Ctx = Context<AuthEnv>;
type Row = Record<string, unknown>;
type Params = Record<string, string>;

/** Never send secrets / hashes / verifiers to the SPA bundle or the browser. */
const SENSITIVE =
  /(secret|password|passwd|token|hash|verifier|credential|private_key|api_key|apikey|authorization|signature|cookie)/i;

export function clean(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "string") return value.length > 2000 ? value.slice(0, 2000) : value;
  if (Array.isArray(value)) return value.map(clean);
  /**
   * Map punya internal slot, BUKAN own enumerable property: `Object.entries(new Map())`
   * selalu `[]`. Loader portal mengirim `attachmentsByMessage` dan `agentsById`
   * sebagai Map, jadi tanpa cabang ini keduanya tiba di FE sebagai `{}` dan
   * lampiran tidak pernah tampil (temuan FE 90878fd). Konversi ke objek polos
   * dengan kunci string, lalu bersihkan nilainya secara rekursif.
   */
  if (value instanceof Map) {
    const out: Row = {};
    for (const [key, item] of value) {
      const k = String(key);
      if (SENSITIVE.test(k)) continue;
      out[k] = clean(item);
    }
    return out;
  }
  if (typeof value === "object") {
    const out: Row = {};
    for (const [k, v] of Object.entries(value as Row)) {
      if (SENSITIVE.test(k)) continue;
      out[k] = clean(v);
    }
    return out;
  }
  return value;
}

/**
 * Kolom `id` di `app.contacts` / `app.organizations` adalah `uuid NOT NULL`.
 * FE hanya mengirim `selected`/`id` saat ada baris dipilih; pada tenant kosong
 * nilainya kosong, dan `eq(id, "")` membuat Postgres menolak:
 *   `invalid input syntax for type uuid: ""` (DrizzleQueryError → 500).
 * Kembalikan "" bila tidak ada id sah agar loader menjawab 200 dengan
 * `detail: null` — bukan 500 "Data gagal dimuat".
 */
export function pickDetailId(selected: string | undefined, rows: readonly { id?: string }[]): string {
  const explicit = (selected ?? "").trim();
  if (explicit) return explicit;
  const first = rows[0]?.id?.trim();
  return first ?? "";
}

/** Antarmuka minimal `@/lib/directory` yang dipakai tiap loader. */
export type ContactsDirectory<T extends { id?: string } = { id?: string }> = {
  listContacts: (tenantId: string, q?: string) => Promise<T[]>;
  getContact: (tenantId: string, id: string) => Promise<unknown>;
};
export type OrganizationsDirectory<T extends { id?: string } = { id?: string }> = {
  listOrganizations: (tenantId: string, q?: string) => Promise<T[]>;
  getOrganization: (tenantId: string, id: string) => Promise<unknown>;
};

/** Loader `/app/contacts` —tenant-scoped, detail hanya bila id uuid tersedia. */
export async function loadContacts<T extends { id?: string }>(
  tenantId: string,
  params: Params,
  dir: ContactsDirectory<T>,
) {
  const rows = await dir.listContacts(tenantId, params.q || undefined);
  const id = pickDetailId(params.selected ?? params.id, rows);
  return {
    rows,
    detail: id ? await dir.getContact(tenantId, id) : null,
    tenantTimezone: params.tz ?? "",
  };
}

/** Loader `/app/contacts/:id`. */
export async function loadContactDetail(
  tenantId: string,
  params: Params,
  dir: ContactsDirectory,
) {
  const id = (params.id ?? "").trim();
  return { detail: id ? await dir.getContact(tenantId, id) : null };
}

/** Loader `/app/organizations` —tenant-scoped, detail hanya bila id uuid tersedia. */
export async function loadOrganizations<T extends { id?: string }>(
  tenantId: string,
  params: Params,
  dir: OrganizationsDirectory<T>,
) {
  const rows = await dir.listOrganizations(tenantId, params.q || undefined);
  const id = pickDetailId(params.selected ?? params.id, rows);
  return { rows, detail: id ? await dir.getOrganization(tenantId, id) : null };
}

/**
 * Loader `/app/organizations/:id` (SA-0028 §3.1).
 * UUID ketat: id URL sembarang ("abc") tidak boleh jadi query uuid → 500.
 */
export async function loadOrganizationDetail(
  tenantId: string,
  params: Params,
  dir: OrganizationsDirectory,
) {
  const id = (params.id ?? "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return { detail: null };
  }
  return { detail: await dir.getOrganization(tenantId, id) };
}

/** Plain tenant-scoped read. No secret is interpolated — only identifiers. */
async function tableRows(table: unknown, tenantId: string): Promise<unknown[]> {
  const name = getTableName(table as never);
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.execute(
      sql`select * from app.${sql.identifier(name)} where tenant_id = ${tenantId} limit 250`,
    );
    return clean(rows) as unknown[];
  });
}

/** Tables shown by each page — the columns are rendered generically by the FE. */
const TABLE_SETS: Record<string, Record<string, unknown>> = {
  "contacts": {
    contacts,
    organizations,
    contactOrganizations,
    contactNotes,
  },
  "organizations": {
    organizations,
    verifiedDomains,
    orgAdminGrants,
    contacts,
  },
  "kb": { kbArticles, kbCategories },
  "reports": { tickets, ticketMessages, csatResponses },
  "tickets/new": { mailboxes, users, teams, contacts },
  "tickets/views/new": { views, users, teams },
  "desk": {
    deskSettings,
    deskApps,
    // SA-0025: `deskAppTiers` TIDAK lagi dikirim di bundle `desk` — editor tier
    // dihapus dari modal Ubah layanan, tidak ada konsumennya. Tetap ada di
    // bundle `desk/apps` dan `desk/licences`.
    accessRequests,
    accessGrants,
    hardwareAssets,
    lifecyclePlans,
    lifecycleTasks,
    accessReviews,
    shadowFindings,
    people,
  },
  "desk/apps": {
    deskApps,
    deskConnectors,
    deskAppTiers,
    deskAppAutoGroups,
    accessGrants,
  },
  "desk/config": {
    deskSettings,
    deskDelegations,
    deskSodRules,
    deskConnectors,
    teams,
    users,
  },
  "desk/hardware": { hardwareAssets, people, provisioningJobs },
  "desk/licences": { deskApps, accessGrants, accessRequests, deskAppTiers },
  "desk/lifecycle": { lifecyclePlans, lifecycleTasks, people },
  "desk/people": { people, peopleGroups, contacts },
  "desk/requests": {
    accessRequests,
    accessApprovals,
    approvalStep,
    approvalDecision,
    accessRequestState,
    tickets,
  },
  "desk/reviews": { accessReviews, accessReviewItems, accessGrants },
  "desk/shadow": { shadowFindings, accessGrants, deskApps },
  "settings/agent-sso": { ssoAuthEvents, users },
  "settings/api": { apiKeys, webhooks, webhookDeliveries },
  "settings/assistant": { aiSettings, attachments },
  "settings/audit": { auditEvents },
  "settings/automations": { automationRules, automationRuns, teams },
  "settings/billing": { aiCalls: aiCallsTable(), tickets, attachments },
  "settings/csat": { csatResponses, tickets },
  "settings/customer-sso": { ssoAuthEvents, verifiedDomains },
  "settings/email": { mailboxes, emailSettings, emailDeliveries },
  "settings/fields": { ticketFields, ticketForms, formFields },
  "settings/general": { users, teams, tickets, contacts, kbArticles },
  "settings/import": { importRuns },
  "settings/macros": { macros, teams },
  "settings/portal": { verifiedDomains, organizations, kbArticles },
  "settings/sla": { slaPolicies, businessHours, tickets },
  "settings/team": { users, teams, teamMembers, businessHours },
  "settings/whatsapp": { whatsappSettings, teams, ticketMessages },
  "portal/desk": { deskApps, people, accessGrants },
  "portal/help": { kbArticles, kbCategories, contacts, organizations },
};

/** aiCalls has no export alias in the DB barrel — use the known table name. */
function aiCallsTable(): { __name: string } {
  return { __name: "ai_calls" };
}

/** tableRows for the one table addressed by raw name (ai_calls). */
async function namedRows(name: string, tenantId: string): Promise<unknown[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.execute(
      sql`select * from app.${sql.identifier(name)} where tenant_id = ${tenantId} limit 250`,
    );
    return clean(rows) as unknown[];
  });
}

async function tableBundle(
  key: string,
  tenantId: string,
): Promise<{ tables: Record<string, unknown[]> }> {
  const set = TABLE_SETS[key];
  const tables: Record<string, unknown[]> = {};
  if (!set) return { tables };
  await Promise.all(
    Object.entries(set).map(async ([name, table]) => {
      const raw = table as { __name?: string };
      tables[name] = raw.__name
        ? await namedRows(raw.__name, tenantId)
        : await tableRows(table, tenantId);
    }),
  );
  return { tables };
}

/** Resolve the SSO identity to an agent, a desk person and a directory contact. */
async function identity(tenantId: string, email: string, agentId: string) {
  const { personOfAgent } = await import("@/lib/desk/it-data");
  const rows = (await withTenant(tenantId, (tx) =>
    tx.execute(sql`
      select id, name, email from app.contacts
      where tenant_id = ${tenantId} and lower(email) = lower(${email}) limit 1
    `),
  )) as unknown as Row[];
  const person = await personOfAgent(tenantId, agentId);
  return { person, contact: rows[0] ?? null };
}

/**
 * Desk person id untuk viewer portal — SELALU diturunkan dari sesi SSO.
 * Urutan: (1) pairing `people.user_id` lama (agen IT), (2) pairing
 * `people.contact_id` dari contact portal (email SSO asli, case-insensitive)
 * — jalur inilah yang dipakai direktori karyawan biasa yang `userId`-nya
 * null, dan baris hasil auto-create sesi desk. Tanpa keduanya → "" (loader
 * menjawab data turunan-people kosong; preview/submit yang memetakan).
 */
async function sessionPersonId(tenantId: string, agentId: string, email = ""): Promise<string> {
  const me = await identity(tenantId, email, agentId);
  if (me.person?.id) return me.person.id;
  const contactId = me.contact?.id ? String(me.contact.id) : "";
  if (!contactId) return "";
  const rows = (await withTenant(tenantId, (tx) =>
    tx.execute(sql`
      select id from app.people
      where tenant_id = ${tenantId} and contact_id = ${contactId} limit 1
    `),
  )) as unknown as Row[];
  return rows[0]?.id ? String(rows[0].id) : "";
}

/**
 * SECURITY (sec_helpdesk_0025 F1, IDOR High): `params` adalah seluruh query
 * string klien dan TIDAK PERNAH menjadi identitas. Override `personId` dari
 * query dihapus — loader portal desk (`portal/desk`, `/mine`, `/approvals`,
 * `/history`) SELALU memakai person dari sesi (`sessionPersonId`), sehingga
 * `?personId=<uuid-orang-lain>` diabaikan. Parameter `params` dipertahankan
 * hanya sebagai posisi argumen lama pemanggil + titik uji regresi
 * (`resources.test.ts`): resolver sesi disuntikkan, query penyerang
 * diteruskan, jawaban wajib milik sesi. Diekspor khusus untuk tes itu.
 */
export async function personOf(
  _params: Params,
  tenantId: string,
  agentId: string,
  email = "",
  resolveSession: (tenantId: string, agentId: string, email: string) => Promise<string> = sessionPersonId,
): Promise<string> {
  void _params;
  return resolveSession(tenantId, agentId, email);
}

/**
 * SA-HelpDesk 0013 — user portal baru punya baris `app.users` (viewer), tetapi
 * BELUM punya `app.contacts` / `app.people`. Mengirim `""` ke kolom uuid
 * (`tickets.requester_id`, `people.id`, …) membuat Postgres menolak dengan
 * `invalid input syntax for type uuid: ""` → 500 "Data gagal dimuat".
 * Pola sama seperti `pickDetailId` di atas: kembalikan "" agar SPECIAL bisa
 * memilih hasil KOSONG (200), bukan query invalid. NOL tulis DB di sini.
 */
async function portalContactId(
  tenantId: string,
  ctx: { email: string; agentId: string },
): Promise<string> {
  const me = await identity(tenantId, ctx.email, ctx.agentId);
  return String(me.contact?.id ?? "");
}

type Special = (tenantId: string, params: Params, ctx: {
  agentId: string;
  email: string;
}) => Promise<unknown>;

/** Viewer SSO tanpa `app.people` tidak punya grant/request/hardware. */
const EMPTY_PORTAL_ACCESS = { requests: [], grants: [], hardware: [] };

const SPECIAL: Record<string, Special> = {
  "desk": async (tenantId, params) => {
    const it = await import("@/lib/desk/it-data");
    const [nav, queue] = await Promise.all([
      it.deskNavCounts(tenantId),
      it.accessQueue(tenantId, it.parseQueueFilter(params.filter)),
    ]);
    const { tables } = await tableBundle("desk", tenantId);
    return { nav, queue, tables };
  },
  "desk/apps": async (tenantId) => ({
    data: await (await import("@/lib/desk/it-data")).catalogueAdmin(tenantId),
  }),
  "desk/config": async (tenantId) => {
    const config = await getDeskConfig(tenantId);
    const { tables } = await tableBundle("desk/config", tenantId);
    return { config, tables };
  },
  "desk/hardware": async (tenantId) => {
    const it = await import("@/lib/desk/it-data");
    const [rows, options] = await Promise.all([
      it.hardwareInventory(tenantId),
      it.peopleOptions(tenantId),
    ]);
    return { rows, options };
  },
  "desk/people": async (tenantId) => ({
    rows: await (await import("@/lib/desk/it-data")).peopleDirectory(tenantId),
  }),
  "desk/people/id": async (tenantId, params) => ({
    data: await (await import("@/lib/desk/it-data")).personProfile(tenantId, params.id ?? ""),
  }),
  // Kontrak envelope SATU lapis: handler membungkus hasil SPECIAL sebagai
  // `{ key, data: <hasil> }`, jadi loader antrean WAJIB mengembalikan
  // QueueData langsung. Pembungkus `{ data: QueueData }` lama menghasilkan
  // envelope ganda `{ data: { data: QueueData } }` — `unwrapResource` FE
  // hanya membongkar satu lapis sehingga `rows`/`counts` selalu undefined
  // dan antrean /app/desk/requests tampil kosong walau DB berisi
  // (regresi tiket #3 provisioning). Jangan bungkus ulang di sini.
  "desk/requests": async (tenantId, params) => {
    const it = await import("@/lib/desk/it-data");
    return it.accessQueue(tenantId, it.parseQueueFilter(params.filter));
  },
  // SA-0024 §10.3: sertakan `me` (person direktori admin) agar FE bisa
  // mengkondisikan tombol Setujui/Tolak (hanya bila admin = approver owner).
  // Payload menjadi `{ data: RequestDetail, me }`; tanpa key loader baru.
  "desk/requests/id": async (tenantId, params, ctx) => {
    const it = await import("@/lib/desk/it-data");
    const [data, person] = await Promise.all([
      it.accessRequestDetail(tenantId, params.id ?? ""),
      ctx.agentId ? it.personOfAgent(tenantId, ctx.agentId) : Promise.resolve(null),
    ]);
    return {
      data,
      me: person ? { personId: person.id, name: person.name } : null,
    };
  },
  "contacts": async (tenantId, params) =>
    loadContacts(tenantId, params, await import("@/lib/directory")),
  "contacts/id": async (tenantId, params) =>
    loadContactDetail(tenantId, params, await import("@/lib/directory")),
  "organizations": async (tenantId, params) =>
    loadOrganizations(tenantId, params, await import("@/lib/directory")),
  "organizations/id": async (tenantId, params) => {
    const dir = await import("@/lib/directory");
    const [detail, contacts] = await Promise.all([
      loadOrganizationDetail(tenantId, params, dir),
      dir.listContactOptions(tenantId),
    ]);
    return { ...detail, contacts };
  },
  "kb/article": async (tenantId, params) => {
    const rows = (await db.execute(sql`
      select * from app.kb_articles
      where tenant_id = ${tenantId} and (id = ${params.id ?? ""} or slug = ${params.slug ?? ""})
      limit 1
    `)) as unknown as Row[];
    const row = rows[0] ?? null;
    return { article: clean(row), categories: await tableRows(kbCategories, tenantId) };
  },
  // Kontrak envelope SATU lapis (sama seperti `desk/requests`, 064b5c7):
  // handler membungkus hasil SPECIAL sebagai `{ key, data: <hasil> }`, jadi
  // loader laporan WAJIB mengembalikan ReportData langsung (datar, ditambah
  // `days`/`teams` sebagai sibling). Pembungkus `{ data: ReportData, days,
  // teams }` lama menghasilkan envelope ganda
  // `{ key, data: { data: ReportData, days, teams } }` — FE membaca
  // `payload.data` sebagai ReportData sehingga `current`/`daily`/`channels`
  // selalu undefined dan /app/reports tampil semua empty state walau DB
  // berisi tiket dalam periode. Jangan bungkus ulang di sini. Kunci
  // ReportData (`current`, `previous`, `daily`, …) tidak bertabrakan dengan
  // `days`/`teams`. `reports/breakdown` TIDAK berubah.
  "reports": async (tenantId, params) => {
    const days = Math.min(365, Math.max(1, Number(params.days) || 30));
    const report = await (await import("@/lib/reports")).getReportData(
      tenantId,
      days,
      params.teamId || undefined,
    );
    return {
      ...report,
      days,
      teams: await tableRows(teams, tenantId),
    };
  },
  "reports/breakdown": async (tenantId, params) => {
    const days = Math.min(365, Math.max(1, Number(params.days) || 30));
    const data = await (await import("@/lib/reports")).getReportData(
      tenantId,
      days,
      params.teamId || undefined,
    );
    return {
      heatmap: data.heatmap,
      heatmapHours: data.heatmapHours,
      channels: data.channels,
      daily: data.daily,
      agents: data.agents,
      csatBreakdown: data.csatBreakdown,
      days,
    };
  },
  "portal/desk": async (tenantId, params, ctx) => {
    // Guard P1 (requirePortalSession) sudah menjamin sub+email asli; tanpa itu
    // tetap fail-closed. Catatan 0013 lama menyuruh katalog kosong bila tidak
    // ada `app.people` — itu salah: viewer SSO provision hanya ke `app.users`,
    // sehingga semua portal user melihat katalog kosong. Katalog sekarang
    // tampil untuk identitas sah; `personId = ""` hanya menonaktifkan data
    // turunan people (grant/approval), BUKAN katalog.
    if (!ctx.email || !ctx.agentId) {
      return { catalogue: [], access: EMPTY_PORTAL_ACCESS, settings: null, personId: "" };
    }
    const personId = await personOf(params, tenantId, ctx.agentId, ctx.email);
    const pd = await import("@/lib/desk/portal-data");
    const [catalogue, access, settings] = await Promise.all([
      pd.portalCatalogue(tenantId, personId),
      personId ? pd.myAccess(tenantId, personId) : Promise.resolve(EMPTY_PORTAL_ACCESS),
      pd.portalSettings(tenantId),
    ]);
    return { catalogue, access, settings, personId };
  },
  "portal/desk/approvals": async (tenantId, params, ctx) => {
    const personId = await personOf(params, tenantId, ctx.agentId, ctx.email);
    if (!personId) return { items: [], absence: null, settings: null };
    const pd = await import("@/lib/desk/portal-data");
    const [items, absence, settings] = await Promise.all([
      pd.pendingApprovals(tenantId, personId),
      pd.absencePanel(tenantId, personId),
      pd.portalSettings(tenantId),
    ]);
    return { items, absence, settings };
  },
  "portal/desk/history": async (tenantId, params, ctx) => {
    const personId = await personOf(params, tenantId, ctx.agentId, ctx.email);
    if (!personId) return { rows: [] };
    return {
      rows: await (await import("@/lib/desk/portal-data")).decisionHistory(tenantId, personId),
    };
  },
  "portal/desk/mine": async (tenantId, params, ctx) => {
    if (!ctx.email || !ctx.agentId) return { access: EMPTY_PORTAL_ACCESS, catalogue: [] };
    const personId = await personOf(params, tenantId, ctx.agentId, ctx.email);
    const pd = await import("@/lib/desk/portal-data");
    const [access, catalogue] = await Promise.all([
      personId ? pd.myAccess(tenantId, personId) : Promise.resolve(EMPTY_PORTAL_ACCESS),
      pd.portalCatalogue(tenantId, personId),
    ]);
    return { access, catalogue };
  },
  "portal/help": async (tenantId) => {
    const pd = await import("@/lib/portal-data");
    const [categories, popular] = await Promise.all([
      pd.listPublishedCategories(tenantId),
      pd.popularArticles(tenantId),
    ]);
    return { categories, popular };
  },
  "portal/help/article": async (tenantId, params) => {
    const data = await (await import("@/lib/portal-data")).getPublishedArticle(
      tenantId,
      params.slug ?? "",
    );
    return { data };
  },
  "portal/help/category": async (tenantId, params) => {
    const data = await (await import("@/lib/portal-data")).getCategoryWithSections(
      tenantId,
      params.slug ?? "",
    );
    return { data };
  },
  "portal/help/search": async (tenantId, params) => ({
    rows: await (await import("@/lib/portal-data")).searchArticles(tenantId, params.q ?? ""),
  }),
  "portal/help/requests/new": async (tenantId) => ({
    modules: await (await import("@/lib/portal-data")).getModuleOptions(tenantId),
  }),
  "portal/help/requests": async (tenantId, params, ctx) => {
    const contactId = await portalContactId(tenantId, ctx);
    // SSO portal belum terpetakan ke app.contacts → daftar kosong (200),
    // BUKAN query `requester_id = ""` yang melempar 500 ke FE.
    if (!contactId) return { rows: [] };
    const rows = await (await import("@/lib/portal-data")).listContactRequests(
      tenantId,
      contactId,
      params.scope === "organization" ? "organization" : "mine",
    );
    return { rows };
  },
  "portal/help/requests/number": async (tenantId, params, ctx) => {
    const contactId = await portalContactId(tenantId, ctx);
    if (!contactId) return { data: null };
    const data = await (await import("@/lib/portal-data")).getContactRequest(
      tenantId,
      contactId,
      Number(params.number) || 0,
    );
    return { data };
  },
  "portal/help/organization": async (tenantId, params, ctx) => {
    const contactId = await portalContactId(tenantId, ctx);
    if (!contactId) return { org: null, domains: [], members: [] };
    const pd = await import("@/lib/portal-data");
    const org = await pd.getOrgAdminOrg(tenantId, contactId);
    const orgId = (org as { id?: string } | null)?.id ?? params.id ?? "";
    const [domains, members] = orgId
      ? await Promise.all([
          pd.listOrgDomains(tenantId, orgId),
          pd.listOrgMembers(tenantId, orgId),
        ])
      : [[], []];
    return { org, domains, members };
  },
};

/**
 * SA-HelpDesk 0013 §6.3 — allowlist portal EKSPLISIT. Key di luar daftar ini
 * (termasuk `desk/*` non-portal, `settings/*`, `tickets/*`) tetap agen.
 */
export const PORTAL_RESOURCE_KEYS = new Set([
  "portal/desk",
  "portal/desk/approvals",
  "portal/desk/history",
  "portal/desk/mine",
  "portal/help",
  "portal/help/article",
  "portal/help/category",
  "portal/help/organization",
  "portal/help/requests",
  "portal/help/requests/new",
  "portal/help/requests/number",
  "portal/help/search",
]);

/** Hanya key yang memang punya loader — mencegah fallback portal (R2). */
const KNOWN_RESOURCE_KEYS = new Set([
  ...Object.keys(SPECIAL),
  ...Object.keys(TABLE_SETS),
]);

/** Satu rute wildcard, dua lapis guard dipilih per-key. */
const resourceGuard = createMiddleware<AuthEnv>(async (c, next) => {
  const key = resolveResourceKey(c.req.path);
  if (!key || !KNOWN_RESOURCE_KEYS.has(key)) {
    return errorResponse(c, 404, "unknown_resource", "Data untuk halaman ini tidak tersedia.");
  }
  return PORTAL_RESOURCE_KEYS.has(key) ? requirePortalSession(c, next) : requireSso(c, next);
});

export const resourceRoutes = new Hono<AuthEnv>();

/** Wildcard so namespaced keys (`settings/api`, `portal/help/*`) stay 1:1 paths. */
resourceRoutes.get("/loaders/resource/*", resourceGuard, async (c: Ctx) => {
  // Hono 5 tidak mengisi `c.req.param("*")` untuk rute wildcard trailing —
  // baca dari path agar `desk` dan key namespaced tetap dikenal (bukan 400).
  const key = resolveResourceKey(c.req.path);
  if (!key) {
    return errorResponse(c, 400, "invalid_resource", "Nama loader tidak valid.");
  }
  const params: Params = {};
  for (const [name, value] of Object.entries(c.req.query())) {
    if (typeof value === "string") params[name] = value;
  }
  // Route params from the client are sent as query too (never in the URL path
  // of the API): `id`, `number`, `slug`, `filter`, `scope`. BUKAN `personId`:
  // identitas loader portal selalu dari sesi (fix IDOR sec-0025 F1 di `personOf`).
  const headers = new Headers(c.req.raw.headers);
  headers.set("x-tenant-slug", c.get("tenantSlug"));
  try {
    return await runWithWebContext(
      { headers, tenantSlug: c.get("tenantSlug"), revalidated: [] },
      async () => {
        // Portal tidak memakai requireAgent() (itu guard A1). Tenant tetap
        // diambil dari domain bare + header yang sudah di-set bridge.
        const tenant = PORTAL_RESOURCE_KEYS.has(key)
          ? await (await import("@/lib/tenant")).getTenantFromHeaders()
          : (await import("@/lib/session").then((m) => m.requireAgent())).tenant;
        if (!tenant) throw new ActionNotFound();
        const session = c.get("session");
        const special = SPECIAL[key];
        if (special) {
          const data = await special(tenant.id, params, {
            agentId: session.userId,
            email: session.email,
          });
          return c.json({ key, data: clean(data) });
        }
        const bundle = await tableBundle(key, tenant.id);
        if (Object.keys(bundle.tables).length === 0) {
          return errorResponse(c, 404, "unknown_resource", "Data untuk halaman ini tidak tersedia.");
        }
        return c.json({ key, data: clean(bundle) });
      },
    );
  } catch (err) {
    if (err instanceof ActionRedirect) return c.json({ redirect: err.url });
    if (err instanceof ActionNotFound) {
      return errorResponse(c, 404, "not_found", "Data tidak ditemukan.");
    }
    if (err instanceof ActionForbidden) {
      return errorResponse(c, 403, "forbidden", "Akses ditolak — hubungi admin HelpDesk.");
    }
    console.error("[hono-be] resource-error", key, errorTrace(err));
    return errorResponse(c, 500, "loader_failed", "Data gagal dimuat.");
  }
});
