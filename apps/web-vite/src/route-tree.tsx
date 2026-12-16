/**
 * Nathara HelpDesk — rute code-based (SA-0016: portal non-admin pindah ke
 * `/user`, 13 redirect kompatibel untuk prefix `/help`/`/desk` lama).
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
import { ResourcePage, resourcePage } from "./components/ResourcePage";
import { DeskDataView } from "./components/DeskDataView";
import {
  ArticleDetailView,
  ContactsDataView,
  KbDataView,
  OrganizationsDataView,
} from "./components/DirectoryDataView";
import { OrganizationDetailPage } from "./components/OrganizationDetailPage";
import { PortalLoginPage, SubmittedPage, WidgetPage } from "./components/PublicPages";
import { DeskPortalShell, HelpPortalShell, UserPortalShell } from "./components/PortalShell";
import { UserDashboardPage } from "./components/UserDashboardPage";
import {
  HelpArticlePage,
  HelpCategoryPage,
  HelpHomePage,
  HelpRequestDetailPage,
  HelpRequestNewPage,
  HelpRequestsPage,
  HelpSearchPage,
} from "./components/HelpPortalPages";
import {
  DeskCataloguePage,
  DeskMyAccessPage,
  DeskRequestAccessPage,
} from "./components/DeskPortalPages";
import { DeskRequestDetailPage, DeskRequestsPage } from "./components/DeskRequestsPage";
import { fetchMe, fetchPortalMe } from "./lib/auth";
import { legacyPortalTarget } from "./lib/portal-paths";
import type { FormSpec } from "./components/ActionForm";
import {
  CONTACT_FORMS,
  DESK_APPS_FORMS,
  DESK_CONFIG_FORMS,
  DESK_CREATE_FORMS,
  DESK_HARDWARE_FORMS,
  DESK_PEOPLE_FORMS,
  DESK_ROW_FORMS,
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

/**
 * Addendum 0018 — fallback pesan_create DIHAPUS. Kedua rute kini memakai form
 * create nyata (`createOrganization` + reuse `createAppAction`).
 */
const page = (...args: Parameters<typeof resourcePage>) => {
  const [title, resourceKey, section, forms, description, chrome, sharedHeader] = args;
  if (!resourceKey || !resourceKey.trim()) {
    throw new Error(`Loader kosong untuk halaman "${title}"`);
  }
  return resourcePage(title, resourceKey, section, forms, description, chrome, sharedHeader);
};

/**
 * Addendum 0021 — tiga daftar direktori memakai renderer khusus (renderData).
 * Loader/key/guard/chrome/title/section tidak berubah: FE hanya memilih kolom.
 */
const appContacts = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/contacts",
  // Header bersama: eyebrow hilang, judul/sub kiri + tombol kanan.
  component: () => (
    <ResourcePage
      title="Kontak"
      section="Nathara HelpDesk"
      resourceKey="contacts"
      forms={CONTACT_FORMS}
      chrome="modal-per-row"
      sharedHeader
      renderData={(value, rowActions) => (
        <ContactsDataView value={value} rowActions={rowActions} />
      )}
    />
  ),
});
const appContactId = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/contacts/$id",
  component: page("Detail Kontak", "contacts/id", "Kontak", CONTACT_FORMS, undefined, "modal-per-row"),
});
const appKb = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/kb",
  // Header bersama: eyebrow hilang, judul/sub kiri + tombol kanan.
  component: () => (
    <ResourcePage
      title="Basis Pengetahuan"
      section="Nathara HelpDesk"
      resourceKey="kb"
      forms={KB_FORMS}
      chrome="modal-per-row"
      sharedHeader
      renderData={(value, rowActions) => <KbDataView value={value} rowActions={rowActions} />}
    />
  ),
});
/**
 * Addendum 0021 P2 — detail artikel terkurasi. `DataView` generik (yang
 * menampilkan `select *` mentah: ID/Tenant ID/Category ID uuid, body HTML)
 * diganti `renderData`. Loader, guard A1, chrome inline dan form edit
 * `KB_ARTICLE_FORMS` (toast SA-0017) tetap persis — kecuali form ubah artikel
 * yang kini dibuka sebagai modal lewat tombol "Ubah" (state di
 * `ArticleDetailView`, form berflag `modal`); form status tetap inline.
 * `controls.reload` diteruskan agar simpan sukses memuat ulang artikel terbaru.
 */
const appKbId = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/kb/$id",
  component: () => (
    <ResourcePage
      title="Artikel"
      section="Basis Pengetahuan"
      resourceKey="kb/article"
      forms={KB_ARTICLE_FORMS}
      chrome="inline"
      renderData={(value, _rowActions, controls) => (
        <ArticleDetailView value={value} onReload={controls.reload} />
      )}
    />
  ),
});
const appOrganizations = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/organizations",
  // Header bersama: eyebrow hilang, judul/sub kiri + tombol kanan.
  component: () => (
    <ResourcePage
      title="Organisasi"
      section="Nathara HelpDesk"
      resourceKey="organizations"
      forms={ORGANIZATION_FORMS}
      chrome="modal-per-row"
      sharedHeader
      renderData={(value, rowActions) => (
        <OrganizationsDataView value={value} rowActions={rowActions} />
      )}
    />
  ),
});
/**
 * SA-0028 — detail organisasi bespoke (`OrganizationDetailPage`): identitas,
 * catatan, tiket bersama, anggota dari Kontak, tiket. Loader key tetap
 * `organizations/id` (kini `{ detail, contacts }`); guard A1 tidak berubah.
 */
const appOrganizationId = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/organizations/$id",
  component: OrganizationDetailPage,
});
const appReports = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/reports",
  // Loader BE yang sama (`reports`), tapi renderer khusus: angka/durasi/persen,
  // tabel harian, bar CSAT dan heatmap berskala — bukan JSON mentah DataView.
  component: ReportsPage,
});
/**
 * Addendum 0019 — `/app/desk` = daftar LAYANAN, bukan tumpukan section.
 * Loader/key/guard tidak berubah; FE hanya memilih yang dirender via
 * `renderData`. `title`/`section` tetap persis agar telemetri tidak bergeser.
 */
const appDesk = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/desk",
  component: () => (
    <ResourcePage
      title="Desk"
      section="Nathara HelpDesk"
      description="Layanan yang dikelola di meja bantuan."
      resourceKey={DESK_LOADER_KEY}
      forms={[...DESK_CREATE_FORMS, ...DESK_ROW_FORMS]}
      chrome="modal-per-row"
      sharedHeader
      renderData={(value, rowActions) => (
        <DeskDataView value={value} rowActions={rowActions} />
      )}
    />
  ),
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
/* SA-0024 §7.3–7.4 — antrean + detail BESPOKE (bukan ResourcePage/DataView
   + form ID manual). Loader BE `desk/requests*` + guard A1 tidak berubah;
   judul halaman kini "Permintaan akses" / "Detail permintaan" (§9.1). */
const appDeskRequests = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/desk/requests",
  component: DeskRequestsPage,
});
const appDeskRequestId = createRoute({
  getParentRoute: () => appLayout,
  path: "/app/desk/requests/$id",
  component: DeskRequestDetailPage,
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

/* ---------------- Portal non-admin /user (SA-HelpDesk 0016) ---------------- */
/**
 * Satu payung pathless untuk SEMUA portal non-admin. Tanpa guard — guard P1
 * ditegakkan SEKALI di `_user_portal` (§8-R7: hindari `portal-me` dua kali).
 * `_user` hanya `<Outlet/>`, `_user_portal` juga `<Outlet/>` supaya shell anak
 * (help/desk) tidak bertumpuk dengan shell dashboard (opsi-A §5.3).
 */
const userLayout = createRoute({
  getParentRoute: () => rootRoute,
  id: "_user",
  component: () => <Outlet />,
});
const userPortalLayout = createRoute({
  getParentRoute: () => userLayout,
  id: "_user_portal",
  beforeLoad: requirePortalSession,
  component: () => <Outlet />,
});
/** Shell dashboard HANYA untuk `/user`; anak help/desk memakai shell sendiri. */
const userDashLayout = createRoute({
  getParentRoute: () => userPortalLayout,
  id: "_user_dash",
  component: UserPortalShell,
});
const userRoot = createRoute({
  getParentRoute: () => userDashLayout,
  path: "/user",
  component: UserDashboardPage,
});

/* ---------------- Anak /user/help/* (9) — shell Help, TANPA guard ganda ---------------- */
const helpPortalLayout = createRoute({
  getParentRoute: () => userPortalLayout,
  id: "_help_portal",
  component: HelpPortalShell,
});
const helpPage = (title: string, key: string, forms: FormSpec[] = []) =>
  page(title, key, "Portal Help", forms);
const helpRoot = createRoute({
  getParentRoute: () => helpPortalLayout,
  path: "/user/help",
  component: HelpHomePage,
});
const helpArticleSlug = createRoute({
  getParentRoute: () => helpPortalLayout,
  path: "/user/help/articles/$slug",
  component: HelpArticlePage,
});
const helpCategorySlug = createRoute({
  getParentRoute: () => helpPortalLayout,
  path: "/user/help/categories/$slug",
  component: HelpCategoryPage,
});
const helpOrganization = createRoute({
  getParentRoute: () => helpPortalLayout,
  path: "/user/help/organization",
  component: helpPage("Organisasi Saya", "portal/help/organization"),
});
/* Addendum 0015 — H5-H7 bespoke (PT-05/04/06), BUKAN ResourcePage/DataView.
   Guard P1 diwariskan dari `_user_portal` — jangan dipindah ke A1/digandakan. */
const helpRequests = createRoute({
  getParentRoute: () => helpPortalLayout,
  path: "/user/help/requests",
  component: HelpRequestsPage,
});
const helpRequestsNew = createRoute({
  getParentRoute: () => helpPortalLayout,
  path: "/user/help/requests/new",
  component: HelpRequestNewPage,
});
const helpRequestNumber = createRoute({
  getParentRoute: () => helpPortalLayout,
  path: "/user/help/requests/$number",
  component: HelpRequestDetailPage,
});
const helpRequestsSubmitted = createRoute({
  getParentRoute: () => helpPortalLayout,
  path: "/user/help/requests/submitted",
  component: SubmittedPage,
});
const helpSearch = createRoute({
  getParentRoute: () => helpPortalLayout,
  path: "/user/help/search",
  component: HelpSearchPage,
});

/* ---------------- Anak /user/desk/* (4) — shell Desk, TANPA guard ganda ---------------- */
const deskPortalLayout = createRoute({
  getParentRoute: () => userPortalLayout,
  id: "_desk_portal",
  component: DeskPortalShell,
});
/*
 * SA-HelpDesk: halaman-halaman ini BESPOST — bukan `ResourcePage`/`DataView`.
 * Loader BE `portal/desk/*` tetap dipakai apa adanya; tiap halaman punya
 * bentuk, status, dan tombol sendiri. Form generik tidak lagi dipakai di sini.
 */
const deskRoot = createRoute({
  getParentRoute: () => deskPortalLayout,
  path: "/user/desk",
  component: DeskCataloguePage,
});
/* SA-0026: halaman Persetujuan/Riwayat dihapus — deep link lama di-redirect
   ke Akses Saya (bukan halaman, bukan 404). Halaman approver tidak ada lagi
   di portal user; keputusan hanya lewat antrean admin. */
const deskApprovals = createRoute({
  getParentRoute: () => deskPortalLayout,
  path: "/user/desk/approvals",
  beforeLoad: () => {
    throw redirect({ to: "/user/desk/mine" });
  },
});
const deskHistory = createRoute({
  getParentRoute: () => deskPortalLayout,
  path: "/user/desk/history",
  beforeLoad: () => {
    throw redirect({ to: "/user/desk/mine" });
  },
});
const deskMine = createRoute({
  getParentRoute: () => deskPortalLayout,
  path: "/user/desk/mine",
  component: DeskMyAccessPage,
});
/* SA-0023 §6.1 — form MINTA AKSES sendiri (halaman penuh, deep-linkable).
   Guard P1 diwariskan dari `_user_portal`; JANGAN tambah guard A1 di sini. */
const deskRequestApp = createRoute({
  getParentRoute: () => deskPortalLayout,
  path: "/user/desk/request/$appId",
  component: DeskRequestAccessPage,
});

/* ---------------- Redirect kompatibel (13) + 2 login lama ---------------- */
/**
 * §3.3 — bookmark/deep-link `/help*` + `/desk*` jangan 404. Daun, TANPA guard,
 * TANPA loader: anon ikut di-redirect dulu, guard P1 ditegakkan di tujuan baru.
 * `legacyPortalTarget` hanya mencocokkan awal `/help|/desk` → `/user/...`
 * tidak pernah ter-redirect ulang (anti double-prefix, §8-R2).
 */
const legacyPortalRoutes = [
  "/help",
  "/help/search",
  "/help/articles/$slug",
  "/help/categories/$slug",
  "/help/organization",
  "/help/requests",
  "/help/requests/new",
  "/help/requests/$number",
  "/help/requests/submitted",
  "/desk",
  "/desk/mine",
  "/desk/approvals",
  "/desk/history",
  "/desk/request/$appId",
].map((path) =>
  createRoute({
    getParentRoute: () => rootRoute,
    path,
    beforeLoad: () => {
      const target = legacyPortalTarget(window.location.pathname, window.location.search);
      if (target) throw redirect({ href: target });
    },
    component: () => null,
  }),
);
/**
 * SA-0014 §3.5 / 0016-L1-L2 — bookmark `/help/login` + `/desk/login` SAJA.
 * TIDAK ada tautan UI/nav ke sini; satu-satunya pintu ialah /login (SSO).
 */
const helpLogin = createRoute({
  getParentRoute: () => rootRoute,
  path: "/help/login",
  component: () => <PortalLoginPage next="/user/help" />,
});
const deskLogin = createRoute({
  getParentRoute: () => rootRoute,
  path: "/desk/login",
  component: () => <PortalLoginPage next="/user/desk" />,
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
  /* Redirect lama DAFTAR SEBELUM layout baru — pola lama tak tertangkap layout. */
  ...legacyPortalRoutes,
  helpLogin,
  deskLogin,
  userLayout.addChildren([
    userPortalLayout.addChildren([
      userDashLayout.addChildren([userRoot]),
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
      deskPortalLayout.addChildren([deskRoot, deskApprovals, deskHistory, deskMine, deskRequestApp]),
    ]),
  ]),
]);

export const router = createRouter({ routeTree, defaultPreload: "intent" });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
