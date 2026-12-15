/**
 * Form contracts for the ported pages. Field names are copied verbatim from
 * the original `formData.get("…")` calls — the BE action bridge is unchanged.
 */
import type { FieldSpec, FormSpec } from "../components/ActionForm";
import { COPY } from "../lib/form-copy";

const f = (name: string, opts: Partial<FieldSpec> = {}): FieldSpec => ({ name, ...opts });
const form = (
  domain: string,
  name: string,
  title: string,
  fields: FieldSpec[],
  extra: Partial<FormSpec> = {},
): FormSpec => ({ domain, name, title, fields, ...extra });

export const TICKET_NEW_FORMS = [
  form("tickets", "createTicket", "Buat tiket", [
    f("email", { label: "Email peminta", type: "email", required: true }),
    f("name", { label: "Nama" }),
    f("subject", { label: "Subjek", required: true }),
    f("body", { label: "Penjelasan", type: "textarea" }),
    f("priority", { label: "Prioritas", type: "select", options: ["low", "normal", "high", "urgent"], value: "normal" }),
  ]),
];

export const TICKET_VIEW_FORMS = [
  form("tickets-new", "createView", "Tampilan baru", [
    f("name", { label: "Nama tampilan", required: true }),
    f("shared", { label: "Bagikan ke tim", type: "checkbox", value: "team" }),
    f("sort", { label: "Urutan", type: "select", options: ["sla", "updated", "created", "priority"] }),
    f("conditions", { label: "Kondisi (JSON)", type: "textarea", value: "[]" }),
  ]),
];

export const CONTACT_FORMS = [
  form("contacts", "createContact", "Kontak baru", [
    f("name", { label: "Nama", required: true }),
    f("email", { label: "Email", type: "email", required: true }),
  ], {
    buttonLabel: "+ Kontak baru",
    successMessage: "Kontak tersimpan.",
    failureMessage: "Kontak gagal disimpan. Coba lagi.",
  }),
  form("contacts", "toggleContactBlocked", "Blokir / buka blokir", [
    f("contactId", { type: "hidden", bind: "detail.contact.id" }),
  ], {
    submit: "Ubah status",
    table: "contacts",
    rowLabel: "Blokir/Buka",
    successMessage: "Status blokir kontak diubah.",
    failureMessage: "Gagal mengubah status. Coba lagi.",
  }),
  form("contacts", "mergeContacts", "Gabungkan kontak", [
    f("keepId", { type: "hidden", bind: "detail.contact.id" }),
    f("sourceId", { label: "ID kontak sumber", required: true }),
  ], {
    table: "contacts",
    rowLabel: "Gabungkan",
    successMessage: "Kontak digabungkan.",
    failureMessage: "Penggabungan gagal. Coba lagi.",
  }),
  form("contacts", "deleteContactRgpd", "Hapus data (GDPR)", [
    f("contactId", { type: "hidden", bind: "detail.contact.id" }),
  ], {
    submit: "Hapus",
    table: "contacts",
    rowLabel: "Hapus GDPR",
    confirm: true,
    successMessage: "Data kontak dihapus.",
    failureMessage: "Penghapusan gagal. Coba lagi.",
  }),
];

export const ORGANIZATION_FORMS = [
  // Addendum 0018 — form create nyata (tanpa bind/ID → isCreateForm = true).
  form("organizations", "createOrganization", "Organisasi baru", [
    f("name", { label: "Nama", required: true }),
    f("domain", { label: "Domain (opsional)" }),
    f("notes", { label: "Catatan", type: "textarea" }),
  ], {
    buttonLabel: "+ Organisasi",
    successMessage: COPY.orgSaved,
    failureMessage: COPY.orgFail,
    selectCreated: true,
  }),
  form("organizations", "addOrgDomain", "Tambah domain", [
    f("organizationId", { type: "hidden", bind: "detail.organization.id" }),
    f("domain", { label: "Domain", required: true }),
  ], {
    table: "organizations",
    rowLabel: "Tambah domain",
    successMessage: "Domain tersimpan.",
    failureMessage: "Domain gagal disimpan. Coba lagi.",
  }),
  form("organizations", "removeOrgDomain", "Hapus domain", [
    f("organizationId", { type: "hidden", bind: "detail.organization.id" }),
    f("domain", { label: "Domain", required: true }),
  ], {
    table: "organizations",
    rowLabel: "Hapus domain",
    confirm: true,
    successMessage: "Domain dihapus.",
    failureMessage: "Domain gagal disimpan. Coba lagi.",
  }),
  form("organizations", "updateOrgNotes", "Catatan organisasi", [
    f("organizationId", { type: "hidden", bind: "detail.organization.id" }),
    f("notes", { label: "Catatan", type: "textarea" }),
  ], {
    table: "organizations",
    rowLabel: "Catatan",
    successMessage: "Catatan tersimpan.",
    failureMessage: "Catatan gagal disimpan. Coba lagi.",
  }),
  form("organizations", "toggleOrgSharedTickets", "Tiket bersama", [
    f("organizationId", { type: "hidden", bind: "detail.organization.id" }),
  ], {
    submit: "Ubah",
    table: "organizations",
    rowLabel: "Tiket bersama",
    successMessage: "Pengaturan tiket bersama diubah.",
    failureMessage: "Gagal mengubah pengaturan. Coba lagi.",
  }),
];

export const KB_FORMS = [
  form("kb", "createCategory", "Kategori baru", [f("name", { label: "Nama", required: true })], {
    buttonLabel: "+ Kategori",
    successMessage: "Kategori tersimpan.",
    failureMessage: "Kategori gagal disimpan. Coba lagi.",
  }),
  form("kb", "saveArticle", "Artikel baru", [
    f("intent", { type: "hidden", value: "create" }),
    f("title", { label: "Judul", required: true }),
    // Slug dibuat otomatis BE dari judul (`slugify(slugInput || title)` +
    // uniqueSlug). Tidak diketik user, dan tidak perlu hidden: action fallback
    // ke judul bila field tidak dikirim. Slug tetap tampil read-only di detail.
    // Addendum 0021 §9.1: kategori dipilih lewat NAMA, bukan ID mentah.
    f("categoryId", {
      label: "Kategori",
      type: "select",
      required: true,
      optionsFrom: "tables.kbCategories",
    }),
    // `kb/actions.ts` return diam bila !body || !categoryId — cegah toast hijau no-op.
    f("body", { label: "Isi", type: "textarea", required: true }),
  ], {
    buttonLabel: "+ Artikel",
    successMessage: COPY.artikelTersimpan,
    failureMessage: "Artikel gagal disimpan. Coba lagi.",
  }),
  form("kb", "renameCategory", "Ubah nama kategori", [
    // ID diambil dari baris yang diklik — tidak pernah diketik/ditampilkan.
    f("categoryId", { type: "hidden", bind: "id" }),
    f("name", { label: "Nama baru", required: true }),
  ], {
    table: "kbCategories",
    rowLabel: "Ubah nama",
    successMessage: "Nama kategori diubah.",
    failureMessage: "Gagal mengubah nama. Coba lagi.",
  }),
  form("kb", "deleteArticle", "Hapus artikel", [
    // ID diambil dari baris yang diklik — tidak pernah diketik/ditampilkan.
    f("articleId", { type: "hidden", bind: "id" }),
  ], {
    submit: "Hapus",
    table: "kbArticles",
    rowLabel: "Hapus",
    confirm: true,
    successMessage: "Artikel dihapus.",
    failureMessage: "Artikel gagal dihapus. Coba lagi.",
  }),
  // Addendum 0022 — status-only (JANGAN pakai saveArticle intent=publish:
  // loader memotong body > 2000 karakter → risiko artikel terbit terpotong).
  // Field bernama `targetStatus`, BUKAN `status`, agar hidden field tidak
  // terisi status LAMA baris (ActionForm.initialFor, addendum 0022 R2).
  form("kb", "setArticleStatus", "Terbitkan artikel", [
    f("articleId", { type: "hidden", bind: "id" }),
    f("targetStatus", { type: "hidden", value: "published" }),
  ], {
    table: "kbArticles",
    rowLabel: "Terbitkan",
    submit: "Terbitkan",
    visibleWhen: { path: "status", equals: "draft" },
    successMessage: "Artikel diterbitkan.",
    failureMessage: "Artikel gagal diterbitkan. Coba lagi.",
  }),
  form("kb", "setArticleStatus", "Nonaktifkan artikel", [
    f("articleId", { type: "hidden", bind: "id" }),
    f("targetStatus", { type: "hidden", value: "draft" }),
  ], {
    table: "kbArticles",
    rowLabel: "Nonaktifkan",
    submit: "Nonaktifkan",
    confirm: true,
    visibleWhen: { path: "status", equals: "published" },
    successMessage: "Artikel dinonaktifkan.",
    failureMessage: "Artikel gagal dinonaktifkan. Coba lagi.",
  }),
];

/**
 * Addendum 0021 P2 — form edit `/app/kb/$id`.
 *
 * REUSE action `kb/saveArticle` yang sudah ada: `articleId` membuatnya masuk
 * cabang UPDATE, `intent=update` (bukan `publish`) menjaga status artikel.
 * Field kini ter-bind ke payload loader (`article.*`, snake_case dari
 * `select *`) — sebelumnya kosong sehingga simpan selalu no-op. Slug sengaja
 * tidak diedit di form (read-only di detail); BE mempertahankan slug lama
 * bila `slug` tidak dikirim. Kategori dipilih lewat NAMA dari `categories`.
 */
export const KB_ARTICLE_FORMS = [
  form("kb", "saveArticle", "Simpan artikel", [
    f("intent", { type: "hidden", value: "update" }),
    f("articleId", { type: "hidden", bind: "article.id" }),
    f("title", { label: "Judul", required: true, bind: "article.title" }),
    f("categoryId", {
      label: "Kategori",
      type: "select",
      required: true,
      optionsFrom: "categories",
      bind: "article.category_id",
    }),
    // `kb/actions.ts` return diam bila !body → required + bind anti no-op.
    f("body", { label: "Isi artikel", type: "textarea", required: true, bind: "article.body_html" }),
  ], {
    successMessage: COPY.artikelTersimpan,
    failureMessage: "Artikel gagal disimpan. Coba lagi.",
  }),
  // Addendum 0022 — tombol sama di halaman detail. Status dibaca dari payload
  // loader (`article.status`), ID dari `article.id`; NOL body dikirim ulang.
  form("kb", "setArticleStatus", "Terbitkan artikel", [
    f("articleId", { type: "hidden", bind: "article.id" }),
    f("targetStatus", { type: "hidden", value: "published" }),
  ], {
    submit: "Terbitkan",
    visibleWhen: { path: "article.status", equals: "draft" },
    successMessage: "Artikel diterbitkan.",
    failureMessage: "Artikel gagal diterbitkan. Coba lagi.",
  }),
  form("kb", "setArticleStatus", "Nonaktifkan artikel", [
    f("articleId", { type: "hidden", bind: "article.id" }),
    f("targetStatus", { type: "hidden", value: "draft" }),
  ], {
    submit: "Nonaktifkan",
    confirm: true,
    visibleWhen: { path: "article.status", equals: "published" },
    successMessage: "Artikel dinonaktifkan.",
    failureMessage: "Artikel gagal dinonaktifkan. Coba lagi.",
  }),
];

export const DESK_APPS_FORMS = [
  form("desk-apps", "createAppAction", "Aplikasi baru", [
    f("name", { label: "Nama", required: true }),
    f("category", { label: "Kategori", required: true }),
  ]),
];

/**
 * Addendum 0018 — tombol "+ Tambah layanan" di `/app/desk`.
 * REUSE `createAppAction` yang sudah ada (guard manage:true, visible:false).
 * Sengaja dipisah dari `DESK_REQUEST_FORMS` (3 aksi baris) agar rute
 * `/app/desk/requests` tidak ikut mendapat tombol create.
 */
export const DESK_CREATE_FORMS = [
  form("desk-apps", "createAppAction", "Layanan baru", [
    f("name", { label: "Nama", required: true }),
    f("category", { label: "Kategori", required: true }),
  ], {
    buttonLabel: "+ Tambah layanan",
    successMessage: COPY.serviceSaved,
    failureMessage: COPY.serviceFail,
    permissionMessage: COPY.catalogPermission,
  }),
];

/**
 * Addendum 0019 + 0020 — 3 aksi baris untuk tabel layanan di `/app/desk`.
 * `table: "deskApps"` membuat `ResourcePage` menyematkannya ke `rowActions`,
 * lalu `DeskDataView` menampilkan tombol mini di kolom "Aksi" (difilter per tab).
 * `DESK_REQUEST_FORMS` sengaja TIDAK diubah (tetap untuk `/app/desk/requests`).
 *
 * 0020: Visibilitas dilebur ke Ubah (1 modal, 1 simpan, 1 audit) dan tombol
 * Pulihkan ditambahkan untuk tab Arsip. Arsip tetap terpisah + confirm merah.
 */
export const DESK_ROW_FORMS = [
  form("desk-apps", "updateAppAction", "Ubah layanan", [
    f("appId", { type: "hidden", bind: "deskApps.id" }),
    f("name", { label: "Nama", required: true }),
    f("category", { label: "Kategori", required: true }),
    f("visible", {
      label: "Status",
      type: "select",
      options: ["Tampil", "Tersembunyi"],
      values: ["true", "false"],
      boolean: true,
      value: "false",
    }),
  ], {
    table: "deskApps",
    rowLabel: "Ubah",
    idPatchArgs: true,
    successMessage: COPY.serviceUpdated,
    failureMessage: COPY.serviceFail,
    permissionMessage: COPY.catalogEditPermission,
  }),
  form("desk-apps", "archiveAppAction", "Arsip layanan", [
    f("appId", { type: "hidden", bind: "deskApps.id" }),
  ], {
    table: "deskApps",
    rowLabel: "Arsip",
    confirm: true,
    successMessage: COPY.serviceArchived,
    failureMessage: COPY.serviceFail,
    permissionMessage: COPY.catalogEditPermission,
  }),
  form("desk-apps", "unarchiveAppAction", "Pulihkan layanan", [
    f("appId", { type: "hidden", bind: "deskApps.id" }),
  ], {
    table: "deskApps",
    rowLabel: "Pulihkan",
    successMessage: COPY.serviceRestored,
    failureMessage: COPY.serviceFail,
    permissionMessage: COPY.catalogEditPermission,
  }),
];

export const DESK_CONFIG_FORMS = [
  form("desk-config", "saveDeskConfig", "Simpan konfigurasi", [
    f("patch", { label: "Konfigurasi (JSON)", type: "textarea", value: "{}" }),
  ], { jsonField: "patch" }),
  form("desk-config", "addDelegation", "Tambah delegasi", [
    f("fromPersonId", { label: "Dari ID orang", required: true }),
    f("toPersonId", { label: "Ke ID orang", required: true }),
    f("startsOn", { label: "Mulai (YYYY-MM-DD)", required: true }),
    f("endsOn", { label: "Selesai (YYYY-MM-DD)", required: true }),
  ]),
  form("desk-config", "removeDelegation", "Hapus delegasi", [
    f("id", { label: "ID delegasi", required: true }),
  ], { jsonArgs: true }),
];

export const DESK_HARDWARE_FORMS = [
  form("desk-hardware", "upsertHardwareAction", "Perangkat keras", [
    f("serial", { label: "Nomor seri", required: true }),
    f("label", { label: "Label" }),
    f("status", { label: "Status", type: "select", options: ["in_stock", "assigned", "in_repair", "to_recover", "retired"], value: "in_stock" }),
  ]),
  form("desk-hardware", "importHardwareAction", "Impor CSV", [
    f("csv", { label: "CSV", type: "textarea", required: true }),
  ], { jsonArgs: true }),
];

export const DESK_PEOPLE_FORMS = [
  form("desk-people", "addPersonAction", "Orang baru", [
    f("name", { label: "Nama", required: true }),
    f("email", { label: "Email", type: "email", required: true }),
  ]),
  form("desk-people", "importPeopleAction", "Impor CSV", [
    f("csv", { label: "CSV", type: "textarea", required: true }),
  ], { jsonArgs: true }),
  form("desk-people", "directGrantAction", "Berikan akses", [
    f("personId", { label: "ID orang", required: true }),
    f("appId", { label: "ID aplikasi", required: true }),
    f("tierId", { label: "ID tier", required: true }),
    f("durationDays", { label: "Durasi (hari)", type: "number" }),
  ], { jsonArgs: true }),
];

export const DESK_REQUEST_FORMS = [
  form("desk-requests", "remindAction", "Ingatkan", [
    f("requestId", { label: "ID tiket", required: true }),
  ], {
    jsonArgs: true,
    table: "accessRequests",
    rowLabel: "Ingatkan",
    successMessage: "Pengingat terkirim.",
    failureMessage: "Pengingat gagal dikirim. Coba lagi.",
  }),
  form("desk-requests", "markProvisionedAction", "Tandai tersedia", [
    f("jobId", { label: "ID pekerjaan", required: true }),
  ], {
    jsonArgs: true,
    table: "accessRequests",
    rowLabel: "Tandai tersedia",
    successMessage: "Akses ditandai tersedia.",
    failureMessage: "Gagal menandai. Coba lagi.",
  }),
  form("desk-requests", "revokeAction", "Cabut akses", [
    f("grantId", { label: "ID akses", required: true }),
    f("reason", { label: "Alasan", required: true }),
  ], {
    jsonArgs: true,
    table: "accessGrants",
    rowLabel: "Cabut akses",
    confirm: true,
    successMessage: "Akses dicabut.",
    failureMessage: "Pencabutan gagal. Coba lagi.",
  }),
];

export const SETTINGS_API_FORMS = [
  form("settings-api", "createApiKey", "Kunci API baru", [
    f("name", { label: "Nama", required: true }),
    f("scopes", { label: "Scope", value: "read" }),
  ]),
  form("settings-api", "revokeApiKey", "Cabut kunci", [
    f("keyId", { label: "ID kunci", required: true }),
  ]),
  form("settings-api", "createWebhook", "Webhook baru", [
    f("url", { label: "URL", type: "text", required: true }),
  ]),
  form("settings-api", "toggleWebhook", "Aktif / nonaktif webhook", [
    f("webhookId", { label: "ID webhook", required: true }),
  ]),
  form("settings-api", "resendDelivery", "Kirim ulang", [
    f("deliveryId", { label: "ID pengiriman", required: true }),
  ]),
];

export const SETTINGS_AUTOMATION_FORMS = [
  form("settings-automations", "saveRule", "Aturan otomatisasi", [
    f("name", { label: "Nama", required: true }),
    f("kind", { label: "Jenis", required: true }),
    f("conditionsAll", { label: "Kondisi (JSON)", type: "textarea", value: "[]" }),
    f("actions", { label: "Aksi (JSON)", type: "textarea", value: "[]" }),
  ]),
  form("settings-automations", "toggleRule", "Aktif / nonaktif", [
    f("ruleId", { label: "ID aturan", required: true }),
    f("active", { label: "Aktif", type: "checkbox", value: "1" }),
  ]),
  form("settings-automations", "deleteRule", "Hapus aturan", [
    f("ruleId", { label: "ID aturan", required: true }),
  ], { submit: "Hapus" }),
];

export const SETTINGS_CSAT_FORMS = [
  form("settings-csat", "saveCsatConfig", "Konfigurasi CSAT", [
    f("enabled", { label: "Aktif", type: "checkbox", value: "1" }),
    f("question", { label: "Pertanyaan" }),
    f("delayHours", { label: "Jeda (jam)", type: "number" }),
    f("reminderDays", { label: "Pengingat (hari)", type: "number" }),
  ]),
];

export const SETTINGS_EMAIL_FORMS = [
  form("settings-email", "addMailbox", "Kotak masuk", [
    f("address", { label: "Alamat", type: "email", required: true }),
    f("kind", { label: "Jenis", type: "select", options: ["support", "billing", "other"], value: "support" }),
    f("imapHost", { label: "IMAP host" }),
    f("imapUser", { label: "IMAP user" }),
  ]),
  form("settings-email", "saveSending", "Pengiriman email", [
    f("fromName", { label: "Nama pengirim" }),
    f("fromAddress", { label: "Alamat pengirim", type: "email" }),
    f("replyTo", { label: "Reply-to", type: "email" }),
  ]),
  form("settings-email", "saveEmailProvider", "Penyedia email", [
    f("provider", { label: "Penyedia", required: true }),
    f("smtpHost", { label: "SMTP host" }),
    f("smtpPort", { label: "SMTP port", type: "number" }),
  ]),
  form("settings-email", "deleteMailbox", "Hapus kotak masuk", [
    f("mailboxId", { label: "ID kotak masuk", required: true }),
  ], { submit: "Hapus" }),
];

export const SETTINGS_FIELDS_FORMS = [
  form("settings-fields", "saveField", "Kolom baru", [
    f("label", { label: "Label", required: true }),
    f("type", { label: "Jenis", required: true }),
    f("options", { label: "Opsi (JSON)", type: "textarea", value: "[]" }),
    f("required", { label: "Wajib", type: "checkbox", value: "1" }),
  ]),
  form("settings-fields", "createForm", "Formulir baru", [
    f("name", { label: "Nama", required: true }),
  ]),
  form("settings-fields", "addFieldToForm", "Tambah kolom ke formulir", [
    f("formId", { label: "ID formulir", required: true }),
    f("fieldId", { label: "ID kolom", required: true }),
  ]),
  form("settings-fields", "deleteField", "Hapus kolom", [
    f("fieldId", { label: "ID kolom", required: true }),
  ], { submit: "Hapus" }),
];

export const SETTINGS_GENERAL_FORMS = [
  form("settings-general", "saveGeneral", "Simpan umum", [
    f("name", { label: "Nama workspace", required: true }),
    f("locale", { label: "Bahasa", type: "select", options: ["id", "en"], value: "id" }),
    f("timezone", { label: "Zona waktu", value: "Asia/Jakarta" }),
    f("accentColor", { label: "Warna aksen", value: "#0b5f46" }),
    f("ticketNumberFormat", { label: "Format nomor", value: "#{number}" }),
    f("firstNumber", { label: "Nomor awal", type: "number", value: "1" }),
  ]),
  form("settings-general", "transferOwnership", "Alihkan kepemilikan", [
    f("newOwnerId", { label: "ID pemilik baru", required: true }),
    f("confirmation", { label: "Ketik KONFIRMASI", required: true }),
  ]),
];

export const SETTINGS_IMPORT_FORMS = [
  form("settings-import", "startImport", "Impor data", [
    f("export", { label: "File ekspor (JSON CSV)", type: "textarea", required: true }),
    f("dryRun", { label: "Uji coba", type: "checkbox", value: "1" }),
  ]),
];

export const SETTINGS_MACROS_FORMS = [
  form("settings-macros", "saveMacro", "Makro baru", [
    f("name", { label: "Nama", required: true }),
    f("category", { label: "Kategori" }),
    f("insertKind", { label: "Jenis sisipan", type: "select", options: ["reply", "note"], value: "reply" }),
    f("insertText", { label: "Teks", type: "textarea" }),
    f("availability", { label: "Ketersediaan", value: "all" }),
  ]),
  form("settings-macros", "deleteMacro", "Hapus makro", [
    f("macroId", { label: "ID makro", required: true }),
  ], { submit: "Hapus" }),
];

export const SETTINGS_PORTAL_FORMS = [
  form("settings-portal", "savePortalConfig", "Simpan portal", [
    f("section", { label: "Bagian", type: "select", options: ["general", "kb", "widget"], value: "general" }),
    f("portalEnabled", { label: "Portal aktif", type: "checkbox", value: "1" }),
    f("welcomeText", { label: "Teks sambutan", type: "textarea" }),
    f("kbVisibility", { label: "Visibilitas KB", type: "select", options: ["public", "authenticated"], value: "authenticated" }),
    f("widgetEnabled", { label: "Widget aktif", type: "checkbox", value: "1" }),
  ]),
];

export const SETTINGS_SLA_FORMS = [
  form("settings-sla", "saveSlaTargets", "Target SLA", [
    f("policyId", { label: "ID kebijakan", required: true }),
    f("conditions", { label: "Kondisi (JSON)", type: "textarea", value: "[]" }),
    f("reminderMin", { label: "Pengingat (menit)", type: "number" }),
  ]),
  form("settings-sla", "createSlaPolicy", "Kebijakan baru", [
    f("name", { label: "Nama", required: true }),
    f("timezone", { label: "Zona waktu", value: "Asia/Jakarta" }),
  ]),
  form("settings-sla", "toggleSlaPolicy", "Aktif / nonaktif", [
    f("policyId", { label: "ID kebijakan", required: true }),
  ]),
  form("settings-sla", "deleteSlaPolicy", "Hapus kebijakan", [
    f("policyId", { label: "ID kebijakan", required: true }),
  ], { submit: "Hapus" }),
  form("settings-sla", "saveCalendar", "Kalender", [
    f("calendarId", { label: "ID kalender", required: true }),
    f("week", { label: "Minggu (JSON)", type: "textarea", value: "{}" }),
  ]),
];

export const SETTINGS_TEAM_FORMS = [
  form("settings-team", "inviteAgents", "Undang agen", [
    f("emails", { label: "Email (pisahkan koma)", required: true }),
    f("role", { label: "Peran", type: "select", options: ["admin", "agent"], value: "agent" }),
  ]),
  form("settings-team", "createTeam", "Tim baru", [
    f("name", { label: "Nama", required: true }),
    f("memberIds", { label: "ID anggota (pisahkan koma)" }),
  ]),
  form("settings-team", "updateAgentRole", "Ubah peran", [
    f("userId", { label: "ID pengguna", required: true }),
    f("role", { label: "Peran", type: "select", options: ["admin", "agent"], value: "agent" }),
  ]),
  form("settings-team", "toggleAgentActive", "Aktif / nonaktif agen", [
    f("userId", { label: "ID pengguna", required: true }),
  ]),
];

export const SETTINGS_WHATSAPP_FORMS = [
  form("settings-whatsapp", "saveWhatsapp", "Simpan WhatsApp", [
    f("active", { label: "Aktif", type: "checkbox", value: "1" }),
  ]),
];

/**
 * Kontrak field addendum 0015 — sam persis `formData.get()` Next lama.
 * H5-H7 kini bespoke (`HelpRequestsPage/New/Detail`), `HELP_FORMS` dipertahankan
 * sebagai SSOT field untuk action bridge `help/*`, bukan dipakai ResourcePage.
 */
export const HELP_FORMS = [
  form("help", "submitRequest", "Ajukan Tiket", [
    f("type", { label: "Jenis tiket", type: "select", options: ["technical", "feature"], value: "technical" }),
    f("email", { label: "Email", type: "email" }),
    f("subject", { label: "Subjek", required: true }),
    f("module", { label: "Modul terkait" }),
    f("urgency", { label: "Urgensi", type: "select", options: ["low", "normal", "high"], value: "normal" }),
    f("body", { label: "Deskripsi", type: "textarea", required: true }),
    f("files", { label: "Lampiran", type: "file" }),
  ]),
  form("help", "replyToRequest", "Balasan", [
    f("number", { label: "Nomor", type: "number", required: true }),
    f("body", { label: "Pesan", type: "textarea", required: true }),
    f("files", { label: "Lampiran", type: "file" }),
  ]),
  form("help", "toggleRequestResolved", "Tandai selesai / buka kembali", [
    f("number", { label: "Nomor", type: "number", required: true }),
  ]),
];

export const DESK_PORTAL_FORMS = [
  form("portal", "previewAccessAction", "Pratinjau akses", [
    f("appId", { label: "ID aplikasi", required: true }),
  ], { jsonArgs: true }),
  form("portal", "submitAccessAction", "Ajukan akses", [
    f("appId", { label: "ID aplikasi", required: true }),
  ], { jsonArgs: true }),
  form("portal", "cancelRequestAction", "Batalkan tiket", [
    f("requestId", { label: "ID tiket", required: true }),
  ], { jsonArgs: true }),
  form("portal", "reportHardwareAction", "Lapor perangkat", [
    f("label", { label: "Perangkat", required: true }),
  ], { jsonArgs: true }),
  form("portal", "requestToolAction", "Minta alat", [
    f("label", { label: "Alat", required: true }),
  ], { jsonArgs: true }),
];
