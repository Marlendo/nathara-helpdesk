/**
 * Nathara HelpDesk — 66 rute code-based, 1:1 dengan 66 page.tsx Next lama.
 *
 * Aturan (SA-0010 §5 / dev_0011 §4):
 * - `[id]→$id`, `[number]→$number`, `[token]→$token`, `[slug]→$slug`,
 *   `[...key]→$key`, `[[...path]]→{$path}`.
 * - Route group Next `(portal)` HILANG → pathless layout + Outlet.
 * - `@modal/(.)new` + `@modal/(.)views/new` TIDAK jadi route: fallback modal
 *   state client di TicketsPage (URL kanonis tetap).
 * - Guard tipis via GET /v1/auth/me: 401 → /login?next=, 403 → /403.
 *   Guard sejati (default-deny admin+HELPDESK) ADA di BE Hono.
 */
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  redirect,
} from "@tanstack/react-router";
import { AppShell } from "./components/AppShell";
import { PageStub } from "./components/PageStub";
import { LoginPage } from "./components/LoginPage";
import { CallbackPage } from "./components/CallbackPage";
import { ForbiddenPage } from "./components/ForbiddenPage";
import { TicketsPage } from "./components/TicketsPage";
import { TicketDetailPage } from "./components/TicketDetailPage";
import { KbPage } from "./components/KbPage";
import { fetchMe } from "./lib/auth";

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

/** Invite + onboarding = stub fail-closed (SA-0010 §6.5). */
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
  // Cermin guard lama: / mengalihkan ke /login (baseline 307 → kini client redirect).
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
  component: () => <PageStub title="Widget" section="Nathara HelpDesk" />,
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

/**
 * /app index — 1:1 dengan redirect Next lama (`app/page.tsx` → tiket).
 * Guard tetap di appLayout (beforeLoad requireSsoSession): 401 → /login?next=,
 * 403 → /403. Callback default `next=/app` (safeNext BE) mendarat di sini lalu
 * di-redirect ke /app/tickets — satu lompatan otomatis, tanpa klik kedua.
 */
const appIndex = createRoute({
  getParentRoute: () => appLayout,
  path: "/app",
  beforeLoad: () => {
    throw redirect({ href: "/app/tickets" });
  },
  component: () => null,
});

const appLeaf = <P extends string>(path: P, title: string, section?: string) =>
  createRoute({
    getParentRoute: () => appLayout,
    path,
    component: () => <PageStub title={title} section={section ?? "Nathara HelpDesk"} />,
  });

const appContacts = appLeaf("/app/contacts", "Kontak");
const appContactId = appLeaf("/app/contacts/$id", "Detail Kontak");
const appKb = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/kb",
  component: KbPage,
});
const appKbId = appLeaf("/app/kb/$id", "Artikel");
const appOrganizations = appLeaf("/app/organizations", "Organisasi");
const appOrganizationId = appLeaf("/app/organizations/$id", "Detail Organisasi");
const appReports = appLeaf("/app/reports", "Laporan");

const appDesk = appLeaf("/app/desk", "Desk");
const appDeskApps = appLeaf("/app/desk/apps", "Aplikasi", "Desk");
const appDeskConfig = appLeaf("/app/desk/config", "Konfigurasi", "Desk");
const appDeskHardware = appLeaf("/app/desk/hardware", "Perangkat Keras", "Desk");
const appDeskLicences = appLeaf("/app/desk/licences", "Lisensi", "Desk");
const appDeskLifecycle = appLeaf("/app/desk/lifecycle", "Siklus Hidup", "Desk");
const appDeskPeople = appLeaf("/app/desk/people", "Orang", "Desk");
const appDeskPeopleId = appLeaf("/app/desk/people/$id", "Detail Orang", "Desk");
const appDeskRequests = appLeaf("/app/desk/requests", "Permintaan", "Desk");
const appDeskRequestId = appLeaf("/app/desk/requests/$id", "Detail Permintaan", "Desk");
const appDeskReviews = appLeaf("/app/desk/reviews", "Ulasan", "Desk");
const appDeskShadow = appLeaf("/app/desk/shadow", "Shadow", "Desk");

const setLeaf = <P extends string>(path: P, title: string) =>
  appLeaf(path, title, "Pengaturan");
const appSettingsAgentSso = setLeaf("/app/settings/agent-sso", "SSO Agen");
const appSettingsApi = setLeaf("/app/settings/api", "API");
const appSettingsAssistant = setLeaf("/app/settings/assistant", "Asisten");
const appSettingsAudit = setLeaf("/app/settings/audit", "Audit");
const appSettingsAutomations = setLeaf("/app/settings/automations", "Otomatisasi");
const appSettingsAutomationId = setLeaf("/app/settings/automations/$id", "Detail Otomatisasi");
const appSettingsBilling = setLeaf("/app/settings/billing", "Tagihan");
const appSettingsCsat = setLeaf("/app/settings/csat", "CSAT");
const appSettingsCustomerSso = setLeaf("/app/settings/customer-sso", "SSO Pelanggan");
const appSettingsCustomerSsoId = setLeaf("/app/settings/customer-sso/$id", "Detail SSO Pelanggan");
const appSettingsEmail = setLeaf("/app/settings/email", "Email");
const appSettingsFields = setLeaf("/app/settings/fields", "Kolom");
const appSettingsGeneral = setLeaf("/app/settings/general", "Umum");
const appSettingsImport = setLeaf("/app/settings/import", "Impor");
const appSettingsMacros = setLeaf("/app/settings/macros", "Makro");
const appSettingsMacroId = setLeaf("/app/settings/macros/$id", "Detail Makro");
const appSettingsPortal = setLeaf("/app/settings/portal", "Portal");
const appSettingsSla = setLeaf("/app/settings/sla", "SLA");
const appSettingsSlaNew = setLeaf("/app/settings/sla/new", "SLA Baru");
const appSettingsTeam = setLeaf("/app/settings/team", "Tim");
const appSettingsWhatsapp = setLeaf("/app/settings/whatsapp", "WhatsApp");

const appTickets = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/tickets",
  component: TicketsPage,
});
const appTicketsNew = appLeaf("/app/tickets/new", "Tiket Baru", "Tiket");
const appTicketNumber = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/tickets/$number",
  component: TicketDetailPage,
});
const appTicketsViewsNew = appLeaf("/app/tickets/views/new", "Tampilan Baru", "Tiket");

/* ---------------- Portal /desk/* (5) ---------------- */
const deskLayout = createRoute({
  getParentRoute: () => rootRoute,
  id: "_desk",
  component: () => <Outlet />,
});
const deskLogin = createRoute({
  getParentRoute: () => deskLayout,
  path: "/desk/login",
  component: () => <PageStub title="Masuk Desk" section="Portal" />,
});
const deskPortalLayout = createRoute({
  getParentRoute: () => deskLayout,
  id: "_desk_portal",
  beforeLoad: requireSsoSession,
  component: () => (
    <div className="app-shell">
      <header className="app-header"><span className="brand">Nathara HelpDesk — Desk</span></header>
      <main className="app-main"><Outlet /></main>
    </div>
  ),
});
const deskLeaf = <P extends string>(path: P, title: string) =>
  createRoute({
    getParentRoute: () => deskPortalLayout,
    path,
    component: () => <PageStub title={title} section="Portal Desk" />,
  });
const deskRoot = deskLeaf("/desk", "Desk");
const deskApprovals = deskLeaf("/desk/approvals", "Persetujuan");
const deskHistory = deskLeaf("/desk/history", "Riwayat");
const deskMine = deskLeaf("/desk/mine", "Milik Saya");

/* ---------------- Portal /help/* (10) ---------------- */
const helpLayout = createRoute({
  getParentRoute: () => rootRoute,
  id: "_help",
  component: () => <Outlet />,
});
const helpLogin = createRoute({
  getParentRoute: () => helpLayout,
  path: "/help/login",
  component: () => <PageStub title="Masuk Help" section="Portal" />,
});
const helpPortalLayout = createRoute({
  getParentRoute: () => helpLayout,
  id: "_help_portal",
  beforeLoad: requireSsoSession,
  component: () => (
    <div className="app-shell">
      <header className="app-header"><span className="brand">Nathara HelpDesk — Help</span></header>
      <main className="app-main"><Outlet /></main>
    </div>
  ),
});
const helpLeaf = <P extends string>(path: P, title: string) =>
  createRoute({
    getParentRoute: () => helpPortalLayout,
    path,
    component: () => <PageStub title={title} section="Portal Help" />,
  });
const helpRoot = helpLeaf("/help", "Help");
const helpArticleSlug = helpLeaf("/help/articles/$slug", "Artikel");
const helpCategorySlug = helpLeaf("/help/categories/$slug", "Kategori");
const helpOrganization = helpLeaf("/help/organization", "Organisasi");
const helpRequests = helpLeaf("/help/requests", "Permintaan");
const helpRequestsNew = helpLeaf("/help/requests/new", "Permintaan Baru");
const helpRequestNumber = helpLeaf("/help/requests/$number", "Detail Permintaan");
const helpRequestsSubmitted = helpLeaf("/help/requests/submitted", "Terkirim");
const helpSearch = helpLeaf("/help/search", "Pencarian");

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
