/**
 * Nathara HelpDesk — 66 rute code-based, 1:1 dengan 66 page.tsx Next lama.
 *
 * Setiap halaman kini memanggil loader BE same-origin
 * `/v1/loaders/resource/:key` dan menulis lewat action bridge `/v1/actions/*`.
 * Guard tipis: `_app` via GET /v1/auth/me (A1), portal via GET
 * /v1/auth/portal-me (P1): 401 → /login?next=, 403 → /403?reason=.
 * Guard sejati ADA di BE Hono (SA-HelpDesk 0013).
 */
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  redirect,
} from "@tanstack/react-router";
import { AppShell } from "./components/AppShell";
import { LoginPage } from "./components/LoginPage";
import { CallbackPage } from "./components/CallbackPage";
import { ForbiddenPage } from "./components/ForbiddenPage";
import { TicketsPage } from "./components/TicketsPage";
import { TicketDetailPage } from "./components/TicketDetailPage";
import { ReportsPage } from "./components/ReportsPage";
import { resourcePage } from "./components/ResourcePage";
import { PortalLoginPage, SubmittedPage, WidgetPage } from "./components/PublicPages";
import { DeskPortalShell, HelpPortalShell } from "./components/PortalShell";
import {
  HelpArticlePage,
  HelpCategoryPage,
  HelpHomePage,
  HelpRequestDetailPage,
  HelpRequestNewPage,
  HelpRequestsPage,
  HelpSearchPage,
} from "./components/HelpPortalPages";
import { DeskCataloguePage } from "./components/DeskPortalPages";
import { fetchMe, fetchPortalMe } from "./lib/auth";
import type { FormSpec } from "./components/ActionForm";
import {
  CONTACT_FORMS,
  DESK_APPS_FORMS,
  DESK_CONFIG_FORMS,
  DESK_HARDWARE_FORMS,
  DESK_PEOPLE_FORMS,
  DESK_PORTAL_FORMS,
  DESK_REQUEST_FORMS,
  KB_ARTICLE_FORMS,
  KB_FORMS,
  ORGANIZATION_FORMS,
  SETTINGS_API_FORMS,
  SETTINGS_AUTOMATION_FORMS,
  SETTINGS_CSAT_FORMS,
  SETTINGS_EMAIL_FORMS,
  SETTINGS_FIELDS_FORMS,
  SETTINGS_GENERAL_FORMS,
  SETTINGS_IMPORT_FORMS,
  SETTINGS_MACROS_FORMS,
  SETTINGS_PORTAL_FORMS,
  SETTINGS_SLA_FORMS,
  SETTINGS_TEAM_FORMS,
  SETTINGS_WHATSAPP_FORMS,
  TICKET_NEW_FORMS,
  TICKET_VIEW_FORMS,
} from "./pages/forms";

/** Guard client — hanya menerjemahkan status dari BE, tidak mengambil keputusan. */
async function requireSsoSession(): Promise<void> {
  const result = await fetchMe();
  if (result.status === 401) {
    const next = window.location.pathname + window.location.search;
    throw redirect({ href: `/login?next=${encodeURIComponent(next)}` });
  }
  if (result.status === 403) throw redirect({ href: "/403" });
  if (result.status !== 200) throw redirect({ href: "/login?error=sso-failed" });
}

/**
 * Guard tipis portal (SA-HelpDesk 0013): `portal-me` memakai Lapis P1 —
 * sesi valid + sub + email asli, TANPA cek role/scope. 403 karena identitas
 * hilang dibedakan lewat `?reason=` agar copy /403 menyarankan lengkapi email
 * SSO, bukan copy "tidak punya akses HelpDesk".
 */
async function requirePortalSession(): Promise<void> {
  const result = await fetchPortalMe();
  if (result.status === 401) {
    const next = window.location.pathname + window.location.search;
    throw redirect({ href: `/login?next=${encodeURIComponent(next)}` });
  }
  if (result.status === 403) {
    const reason = result.reason ? `?reason=${encodeURIComponent(result.reason)}` : "";
    throw redirect({ href: `/403${reason}` });
  }
  if (result.status !== 200) throw redirect({ href: "/login?error=sso-failed" });
}

/** Invite + onboarding = stub fail-closed (SA-0010 §6.5, keputusan SA). */
function deadUi(): never {
  throw redirect({ href: "/login?error=sso-disabled" });
}

const rootRoute = createRootRoute({
  component: () => <Outlet />,
  notFoundComponent: () => (
    <section className="page">
      <h1>Halaman tidak ditemukan</h1>
      <p className="muted">Periksa alamat, atau kembali ke Nathara HelpDesk.</p>
    </section>
  ),
});

/* ---------------- Publik (7) ---------------- */
const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  beforeLoad: () => {
    throw redirect({ href: "/login" });
  },
  component: () => null,
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  component: LoginPage,
});

const widgetRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/widget",
  component: WidgetPage,
});

const inviteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/invite/$token",
  beforeLoad: deadUi,
  component: () => null,
});

const onboardingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/onboarding",
  beforeLoad: deadUi,
  component: () => null,
});

const callbackRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/auth/callback",
  component: CallbackPage,
});

const forbiddenRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/403",
  component: ForbiddenPage,
});

/* ---------------- /app/* (44 URL + pathless layout) ---------------- */
const appLayout = createRoute({
  getParentRoute: () => rootRoute,
  id: "_app",
  beforeLoad: requireSsoSession,
  component: () => <AppShell />,
});

const appIndex = createRoute({
  getParentRoute: () => appLayout,
  path: "/app",
  beforeLoad: () => {
    throw redirect({ href: "/app/tickets" });
  },
  component: () => null,
});

/**
 * Kontrak loader BE (`SPECIAL` di routes/resources.ts): `/app/desk` memakai
 * key "desk" → deskNavCounts + accessQueue + tabel desk. Fail-fast bila ada
 * rute yang lupa memberi nama loader, daripada mengirim `/resource/` kosong.
 */
const DESK_LOADER_KEY = "desk" as const;

const page = (...args: Parameters<typeof resourcePage>) => {
  const [title, resourceKey, section, forms, description] = args;
  if (!resourceKey || !resourceKey.trim()) {
    throw new Error(`Loader kosong untuk halaman "${title}"`);
  }
  return resourcePage(title, resourceKey, section, forms, description);
};

const appContacts = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/contacts",
  component: page("Kontak", "contacts", "Nathara HelpDesk", CONTACT_FORMS),
});
const appContactId = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/contacts/$id",
  component: page("Detail Kontak", "contacts/id", "Kontak", CONTACT_FORMS),
});
const appKb = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/kb",
  component: page("Basis Pengetahuan", "kb", "Nathara HelpDesk", KB_FORMS),
});
const appKbId = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/kb/$id",
  component: page("Artikel", "kb/article", "Basis Pengetahuan", KB_ARTICLE_FORMS),
});
const appOrganizations = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/organizations",
  component: page("Organisasi", "organizations", "Nathara HelpDesk", ORGANIZATION_FORMS),
});
const appOrganizationId = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/organizations/$id",
  component: page("Detail Organisasi", "organizations/id", "Organisasi", ORGANIZATION_FORMS),
});
const appReports = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/reports",
  // Loader BE yang sama (`reports`), tapi renderer khusus: angka/durasi/persen,
  // tabel harian, bar CSAT dan heatmap berskala — bukan JSON mentah DataView.
  component: ReportsPage,
});
const appDesk = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/desk",
  component: page("Desk", DESK_LOADER_KEY, "Nathara HelpDesk", DESK_REQUEST_FORMS),
});
const appDeskApps = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/desk/apps",
  component: page("Aplikasi", "desk/apps", "Desk", DESK_APPS_FORMS),
});
const appDeskConfig = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/desk/config",
  component: page("Konfigurasi", "desk/config", "Desk", DESK_CONFIG_FORMS),
});
const appDeskHardware = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/desk/hardware",
  component: page("Perangkat Keras", "desk/hardware", "Desk", DESK_HARDWARE_FORMS),
});
const appDeskLicences = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/desk/licences",
  component: page("Lisensi", "desk/licences", "Desk"),
});
const appDeskLifecycle = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/desk/lifecycle",
  component: page("Siklus Hidup", "desk/lifecycle", "Desk"),
});
const appDeskPeople = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/desk/people",
  component: page("Orang", "desk/people", "Desk", DESK_PEOPLE_FORMS),
});
const appDeskPeopleId = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/desk/people/$id",
  component: page("Detail Orang", "desk/people/id", "Desk", DESK_PEOPLE_FORMS),
});
const appDeskRequests = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/desk/requests",
  component: page("Permintaan", "desk/requests", "Desk", DESK_REQUEST_FORMS),
});
const appDeskRequestId = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/desk/requests/$id",
  component: page("Detail Permintaan", "desk/requests/id", "Desk", DESK_REQUEST_FORMS),
});
const appDeskReviews = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/desk/reviews",
  component: page("Ulasan", "desk/reviews", "Desk"),
});
const appDeskShadow = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/desk/shadow",
  component: page("Shadow", "desk/shadow", "Desk"),
});

const setting = (title: string, key: string, forms: FormSpec[] = []) =>
  page(title, key, "Pengaturan", forms);

const appSettingsAgentSso = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/settings/agent-sso",
  component: setting("SSO Agen", "settings/agent-sso"),
});
const appSettingsApi = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/settings/api",
  component: setting("API", "settings/api", SETTINGS_API_FORMS),
});
const appSettingsAssistant = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/settings/assistant",
  component: setting("Asisten", "settings/assistant"),
});
const appSettingsAudit = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/settings/audit",
  component: setting("Audit", "settings/audit"),
});
const appSettingsAutomations = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/settings/automations",
  component: setting("Otomatisasi", "settings/automations", SETTINGS_AUTOMATION_FORMS),
});
const appSettingsAutomationId = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/settings/automations/$id",
  component: setting("Detail Otomatisasi", "settings/automations", SETTINGS_AUTOMATION_FORMS),
});
const appSettingsBilling = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/settings/billing",
  component: setting("Tagihan", "settings/billing"),
});
const appSettingsCsat = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/settings/csat",
  component: setting("CSAT", "settings/csat", SETTINGS_CSAT_FORMS),
});
const appSettingsCustomerSso = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/settings/customer-sso",
  component: setting("SSO Pelanggan", "settings/customer-sso"),
});
const appSettingsCustomerSsoId = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/settings/customer-sso/$id",
  component: setting("Detail SSO Pelanggan", "settings/customer-sso"),
});
const appSettingsEmail = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/settings/email",
  component: setting("Email", "settings/email", SETTINGS_EMAIL_FORMS),
});
const appSettingsFields = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/settings/fields",
  component: setting("Kolom", "settings/fields", SETTINGS_FIELDS_FORMS),
});
const appSettingsGeneral = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/settings/general",
  component: setting("Umum", "settings/general", SETTINGS_GENERAL_FORMS),
});
const appSettingsImport = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/settings/import",
  component: setting("Impor", "settings/import", SETTINGS_IMPORT_FORMS),
});
const appSettingsMacros = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/settings/macros",
  component: setting("Makro", "settings/macros", SETTINGS_MACROS_FORMS),
});
const appSettingsMacroId = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/settings/macros/$id",
  component: setting("Detail Makro", "settings/macros", SETTINGS_MACROS_FORMS),
});
const appSettingsPortal = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/settings/portal",
  component: setting("Portal", "settings/portal", SETTINGS_PORTAL_FORMS),
});
const appSettingsSla = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/settings/sla",
  component: setting("SLA", "settings/sla", SETTINGS_SLA_FORMS),
});
const appSettingsSlaNew = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/settings/sla/new",
  component: setting("SLA Baru", "settings/sla", SETTINGS_SLA_FORMS),
});
const appSettingsTeam = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/settings/team",
  component: setting("Tim", "settings/team", SETTINGS_TEAM_FORMS),
});
const appSettingsWhatsapp = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/settings/whatsapp",
  component: setting("WhatsApp", "settings/whatsapp", SETTINGS_WHATSAPP_FORMS),
});

const appTickets = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/tickets",
  component: TicketsPage,
});
const appTicketsNew = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/tickets/new",
  component: page("Tiket Baru", "tickets/new", "Tiket", TICKET_NEW_FORMS),
});
const appTicketNumber = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/tickets/$number",
  component: TicketDetailPage,
});
const appTicketsViewsNew = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/tickets/views/new",
  component: page("Tampilan Baru", "tickets/views/new", "Tiket", TICKET_VIEW_FORMS),
});

/* ---------------- Portal /desk/* (5) ---------------- */
const deskLayout = createRoute({
  getParentRoute: () => rootRoute,
  id: "_desk",
  component: () => <Outlet />,
});
/**
 * SA-HelpDesk 0014 §3.5 — kompatibel untuk bookmark lama SAJA. TIDAK ada tautan
 * UI/nav ke sini; satu-satunya pintu ialah /login (satu tombol SSO).
 */
const deskLogin = createRoute({
  getParentRoute: () => deskLayout,
  path: "/desk/login",
  component: () => <PortalLoginPage next="/desk" />,
});
const deskPortalLayout = createRoute({
  getParentRoute: () => deskLayout,
  id: "_desk_portal",
  beforeLoad: requirePortalSession,
  component: DeskPortalShell,
});
const deskPage = (title: string, key: string) =>
  page(title, key, "Portal Desk", DESK_PORTAL_FORMS);
const deskRoot = createRoute({
  getParentRoute: () => deskPortalLayout,
  path: "/desk",
  component: DeskCataloguePage,
});
const deskApprovals = createRoute({
  getParentRoute: () => deskPortalLayout,
  path: "/desk/approvals",
  component: deskPage("Persetujuan", "portal/desk/approvals"),
});
const deskHistory = createRoute({
  getParentRoute: () => deskPortalLayout,
  path: "/desk/history",
  component: deskPage("Riwayat", "portal/desk/history"),
});
const deskMine = createRoute({
  getParentRoute: () => deskPortalLayout,
  path: "/desk/mine",
  component: deskPage("Milik Saya", "portal/desk/mine"),
});

/* ---------------- Portal /help/* (10) ---------------- */
const helpLayout = createRoute({
  getParentRoute: () => rootRoute,
  id: "_help",
  component: () => <Outlet />,
});
/** Kompatibel bookmark lama — lihat catatan pada `deskLogin`. */
const helpLogin = createRoute({
  getParentRoute: () => helpLayout,
  path: "/help/login",
  component: () => <PortalLoginPage next="/help" />,
});
const helpPortalLayout = createRoute({
  getParentRoute: () => helpLayout,
  id: "_help_portal",
  beforeLoad: requirePortalSession,
  component: HelpPortalShell,
});
const helpPage = (title: string, key: string, forms: FormSpec[] = []) =>
  page(title, key, "Portal Help", forms);
const helpRoot = createRoute({
  getParentRoute: () => helpPortalLayout,
  path: "/help",
  component: HelpHomePage,
});
const helpArticleSlug = createRoute({
  getParentRoute: () => helpPortalLayout,
  path: "/help/articles/$slug",
  component: HelpArticlePage,
});
const helpCategorySlug = createRoute({
  getParentRoute: () => helpPortalLayout,
  path: "/help/categories/$slug",
  component: HelpCategoryPage,
});
const helpOrganization = createRoute({
  getParentRoute: () => helpPortalLayout,
  path: "/help/organization",
  component: helpPage("Organisasi", "portal/help/organization"),
});
/* Addendum 0015 — H5-H7 bespoke (PT-05/04/06), BUKAN ResourcePage/DataView.
   Guard P1 tetap di `helpPortalLayout` — jangan dipindah ke A1. */
const helpRequests = createRoute({
  getParentRoute: () => helpPortalLayout,
  path: "/help/requests",
  component: HelpRequestsPage,
});
const helpRequestsNew = createRoute({
  getParentRoute: () => helpPortalLayout,
  path: "/help/requests/new",
  component: HelpRequestNewPage,
});
const helpRequestNumber = createRoute({
  getParentRoute: () => helpPortalLayout,
  path: "/help/requests/$number",
  component: HelpRequestDetailPage,
});
const helpRequestsSubmitted = createRoute({
  getParentRoute: () => helpPortalLayout,
  path: "/help/requests/submitted",
  component: SubmittedPage,
});
const helpSearch = createRoute({
  getParentRoute: () => helpPortalLayout,
  path: "/help/search",
  component: HelpSearchPage,
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  loginRoute,
  widgetRoute,
  inviteRoute,
  onboardingRoute,
  callbackRoute,
  forbiddenRoute,
  appLayout.addChildren([
    appIndex,
    appContacts,
    appContactId,
    appKb,
    appKbId,
    appOrganizations,
    appOrganizationId,
    appReports,
    appDesk,
    appDeskApps,
    appDeskConfig,
    appDeskHardware,
    appDeskLicences,
    appDeskLifecycle,
    appDeskPeople,
    appDeskPeopleId,
    appDeskRequests,
    appDeskRequestId,
    appDeskReviews,
    appDeskShadow,
    appSettingsAgentSso,
    appSettingsApi,
    appSettingsAssistant,
    appSettingsAudit,
    appSettingsAutomations,
    appSettingsAutomationId,
    appSettingsBilling,
    appSettingsCsat,
    appSettingsCustomerSso,
    appSettingsCustomerSsoId,
    appSettingsEmail,
    appSettingsFields,
    appSettingsGeneral,
    appSettingsImport,
    appSettingsMacros,
    appSettingsMacroId,
    appSettingsPortal,
    appSettingsSla,
    appSettingsSlaNew,
    appSettingsTeam,
    appSettingsWhatsapp,
    appTickets,
    appTicketsNew,
    appTicketNumber,
    appTicketsViewsNew,
  ]),
  deskLayout.addChildren([
    deskLogin,
    deskPortalLayout.addChildren([deskRoot, deskApprovals, deskHistory, deskMine]),
  ]),
  helpLayout.addChildren([
    helpLogin,
    helpPortalLayout.addChildren([
      helpRoot,
      helpArticleSlug,
      helpCategorySlug,
      helpOrganization,
      helpRequests,
      helpRequestsNew,
      helpRequestNumber,
      helpRequestsSubmitted,
      helpSearch,
    ]),
  ]),
]);

export const router = createRouter({ routeTree, defaultPreload: "intent" });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
