/**
 * Addendum 0017 — SSOT copy Indonesia + validasi client.
 *
 * Semua pesan dipakai verbatim oleh ActionForm (admin) maupun form portal.
 * TIDAK ada teks Inggris baru, tidak ada inline style, tidak ada dependency.
 */

export const COPY = {
  // Validasi field
  namaRequired: "Nama wajib diisi.",
  emailInvalid: "Email tidak valid.",
  emailRequired: "Email wajib diisi.",
  subjectRequired: "Subjek wajib diisi.",
  descriptionMin: "Ceritakan kendala Anda (min. 10 karakter).",
  replyRequired: "Tulis balasan dahulu.",
  replyMin: "Balasan terlalu singkat (min. 10 karakter).",
  reasonRequired: "Tulis alasan pencabutan.",
  titleRequired: "Judul wajib diisi.",
  ticketRequired: "Pilih tiket dahulu.",
  jobInvalid: "ID pekerjaan tidak valid.",
  fileType: "Tipe lampiran tidak didukung.",
  fileTooLarge: "Lampiran melebihi batas 10 MB.",
  summary: (n: number) => `Ada ${n} kolom yang perlu dilengkapi.`,

  // Toast sukses / gagal
  ticketSent: "Tiket terkirim. Nomor tiket dikirim ke email Anda.",
  ticketFail: "Tiket gagal dikirim. Coba lagi.",
  replySent: "Balasan terkirim.",
  replyFail: "Balasan gagal dikirim. Coba lagi.",
  attachment: (n: number) => `Lampiran ter-upload (${n} file).`,
  attachmentFail:
    "Lampiran gagal di-upload. Tiket tetap tersimpan — coba kirim ulang lampiran via balasan.",
  ticketResolved: "Tiket ditandai selesai.",
  ticketReopened: "Tiket dibuka kembali.",
  dataUnavailable: "Data tidak tersedia. Coba muat ulang.",
  genericFail: "Aksi gagal. Coba lagi.",
  genericOk: "Tersimpan.",

  // Addendum 0018 — create organisasi / layanan (SSOT §7.3).
  orgSaved: "Organisasi tersimpan.",
  orgFail: "Organisasi gagal disimpan. Coba lagi.",
  serviceSaved: "Layanan tersimpan.",
  serviceFail: "Layanan gagal disimpan. Coba lagi.",
  orgDuplicate: "Organisasi dengan nama ini sudah ada.",
  // SA-0028 — detail organisasi: anggota dari Kontak, catatan, tiket bersama.
  orgMemberPick: "Pilih kontak terlebih dahulu.",
  orgMemberInvalid: "Pilih kontak yang valid.",
  orgMemberDuplicate: "Kontak sudah menjadi anggota organisasi ini.",
  orgMemberAddOk: "Anggota ditambahkan.",
  orgMemberAddFail: "Anggota gagal ditambahkan. Coba lagi.",
  orgMemberRemoveOk: "Anggota dihapus.",
  orgMemberRemoveFail: "Anggota gagal dihapus. Coba lagi.",
  orgMemberNotFound: "Anggota tidak ditemukan. Muat ulang halaman.",
  orgMemberRemoveTitle: "Hapus anggota",
  orgNotesSaved: "Catatan tersimpan.",
  orgNotesFail: "Catatan gagal disimpan. Coba lagi.",
  orgSharedOk: "Pengaturan tiket bersama diubah.",
  orgSharedFail: "Gagal mengubah pengaturan. Coba lagi.",
  catalogPermission: "Anda tidak memiliki izin untuk menambah layanan.",
  accessDenied: "Akses ditolak — hubungi admin HelpDesk.",

  // Addendum 0019 — aksi baris daftar layanan `/app/desk` (SSOT §5).
  serviceUpdated: "Layanan diubah.",
  /** @deprecated Addendum 0020 — visibilitas kini satu modal dengan Ubah. Key dipertahankan untuk kompatibilitas. */
  visibilityUpdated: "Visibilitas layanan diubah.",
  serviceArchived: "Layanan diarsipkan.",
  catalogEditPermission: "Anda tidak memiliki izin untuk mengubah layanan.",

  // SA-0025 — keterangan penyerahan akses (maks 500; BUKAN password) + direct grant.
  deliveryNoteTooLong: "Keterangan akses maksimal 500 karakter.",
  directGrantOk: "Akses langsung diberikan.",
  directGrantFail: "Akses gagal diberikan. Coba lagi.",

  // Addendum 0020 — tab Aktif | Arsip + pemulihan layanan.
  serviceRestored: "Layanan dipulihkan.",
  deskTabActive: "Aktif",
  deskTabArchived: "Arsip",
  deskArchiveEmpty: "Tidak ada layanan arsip.",
  deskArchiveHint: "Layanan arsip tidak tampil di portal dan tidak bisa menerima request baru. Request lama tetap tersimpan.",

  // Desk approvals
  permission: "Anda tidak memiliki izin untuk memutus permintaan ini.",
  decisionFail: "Keputusan gagal disimpan. Coba lagi.",
  approved: "Permintaan disetujui.",
  refused: "Permintaan ditolak.",

  // Respon admin atas permintaan akses.
  decisionDecided: "Permintaan ini sudah diputus atau ditarik. Muat ulang halaman.",
  networkFail: "Jaringan tidak tersedia. Coba lagi.",
  actionPermission: "Anda tidak memiliki izin untuk aksi ini.",
  remindOk: "Pengingat terkirim.",
  remindFail: "Pengingat gagal dikirim. Coba lagi.",
  // SA-0027: "Tandai tersedia" kini berlabel "Setujui & beri akses".
  markOk: "Permintaan disetujui dan akses diserahkan.",
  markFail: "Gagal menyetujui dan menyerahkan akses. Coba lagi.",
  // SA-0027: modal Tolak admin (alasan 5–500, dibaca pemohon, tercatat di jurnal).
  rejectReasonRequired: "Tulis alasan penolakan (min. 5 karakter).",
  rejectReasonTooLong: "Alasan penolakan maksimal 500 karakter.",
  rejectTitle: "Tolak permintaan",
  rejectHint: "Alasan ini dibaca pemohon dan tercatat di jurnal. Jangan tulis kredensial.",
  rejectSubmit: "Tolak permintaan",
  rejectOk: "Permintaan ditolak.",
  rejectFail: "Penolakan gagal disimpan. Coba lagi.",
  revokeOk: "Akses dicabut.",
  revokeFail: "Pencabutan gagal. Coba lagi.",
  queueLoadError: "Data gagal dimuat. Coba muat ulang.",

  // Addendum 0021 — daftar direktori (kontak / organisasi / basis pengetahuan).
  kontakKosong: "Belum ada kontak.",
  organisasiKosong: "Belum ada organisasi.",
  artikelKosong: "Belum ada artikel.",
  kategoriKosong: "Belum ada kategori.",
  detailKontak: "Detail kontak",
  detailOrganisasi: "Detail organisasi",
  detailArtikel: "Detail artikel",
  ubahArtikel: "Ubah artikel",
  artikelTersimpan: "Artikel tersimpan.",
  tutup: "Tutup",

  // Addendum 0022 — hint status artikel (Draf tidak tampil di portal).
  artikelDraftHint:
    "Artikel berstatus Draf tidak tampil di portal publik. Klik Terbitkan untuk menerbitkannya.",
  artikelPublishedHint:
    "Artikel ini tampil di portal publik. Untuk menariknya, nonaktifkan dari daftar artikel.",

  // Fallback / loader
  loaderFail: "Data gagal dimuat. Coba muat ulang.",
  ticketNotFound: "Tiket tidak ditemukan.",
  replyAgentFail: "Balasan gagal disimpan.",
} as const;

/** Batas lampiran mengikuti BE R2 — 10 MB per file, executable ditolak. */
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
const BLOCKED_FILE = /\.(exe|msi|bat|cmd|sh|scr|com|pif|vbs|jar)$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validEmail(value: string): boolean {
  return EMAIL_RE.test(value.trim());
}

export function fileError(files: FileList | null): string {
  if (!files || files.length === 0) return "";
  for (const file of Array.from(files)) {
    if (file.size > MAX_FILE_BYTES) return COPY.fileTooLarge;
    if (BLOCKED_FILE.test(file.name)) return COPY.fileType;
  }
  return "";
}

export function fileCount(files: FileList | null): number {
  return files ? Array.from(files).filter(Boolean).length : 0;
}

/** Bedakan gagal-upload lampiran dari gagal-simpan tiket (§4.2). */
export function isAttachmentFailure(error?: { code?: string; message?: string }): boolean {
  if (!error) return false;
  return /attach|lampiran/i.test(`${error.code ?? ""} ${error.message ?? ""}`);
}

export type FieldErrors = Record<string, string>;

export type ValidatableField = {
  name: string;
  label?: string;
  type?: "text" | "email" | "textarea" | "select" | "number" | "checkbox" | "file" | "hidden";
  required?: boolean;
};

/** Pesan per field untuk form generik admin (exact §5 addendum 0017). */
export function actionFieldError(field: ValidatableField, raw: string): string {
  if (field.type === "checkbox" || field.type === "file" || field.type === "hidden") return "";
  const value = raw.trim();
  if (field.required && !value) {
    switch (field.name) {
      case "name": return COPY.namaRequired;
      case "email": return COPY.emailRequired;
      case "subject": return COPY.subjectRequired;
      case "reason": return COPY.reasonRequired;
      case "contactId": return COPY.orgMemberPick;
      case "title": return COPY.titleRequired;
      case "requestId": return COPY.ticketRequired;
      case "jobId": return COPY.jobInvalid;
      case "grantId": return COPY.ticketRequired;
      default: return `${field.label ?? field.name} wajib diisi.`;
    }
  }
  if (!value) return "";
  // SA-0025: keterangan akses maks 500 karakter (domain memvalidasi ulang).
  if (field.name === "deliveryNote" && value.length > 500) return COPY.deliveryNoteTooLong;
  if (field.type === "email" && !validEmail(value)) return COPY.emailInvalid;
  return "";
}

/** Fokus ke field pertama yang error — dipakai admin + portal. */
export function focusFirstError(errors: FieldErrors, form: HTMLFormElement | null): void {
  const first = Object.keys(errors)[0];
  if (!first || !form) return;
  const element = form.elements.namedItem(first);
  if (element instanceof HTMLElement) element.focus();
}

/* -------------------------------------------------------------------------- */
/* Addendum 0018 — normalisasi hasil aksi (anti "toast palsu", R1)             */
/* -------------------------------------------------------------------------- */

/** Bentuk minimal `ActionResult` dari `lib/api.ts` — sengaja tidak impor modul FE. */
export type ActionLike = {
  ok: boolean;
  status?: number;
  result?: unknown;
  error?: { code?: string; message?: string } | null;
  redirect?: string;
};

export type ActionFormCopy = {
  failureMessage?: string;
  permissionMessage?: string;
  /** Hanya form yang menghendaki auto-seleksi detail dari `{ id }`. */
  selectCreated?: boolean;
};

export type NormalizedAction = {
  /** true = wajib toast merah, false = toast hijau. */
  failed: boolean;
  /** Copy aman yang sudah terdaftar — NEVER teks error mentah dari BE. */
  message: string;
  /** Field yang harus menerima pesan itu secara inline (bila ada). */
  field?: string;
  /** `{ id }` dari aksi create — dipakai FE untuk `?selected=`. */
  createdId?: string;
};

/**
 * `createAppAction` mengembalikan `DeskActionResult` di DALAM HTTP 200:
 * `{ ok: true, result: { ok: false, error: "…" } }`. `res.ok` HTTP saja
 * salah membacanya sebagai sukses. Semua aksi lain (FormData) tidak terkena.
 *
 * Pesan dari BE tidak pernah ditampilkan apa-adanya: hanya kode yang dikenal
 * yang dipetakan ke copy SSOT, sisanya jatuh ke `failureMessage` form.
 */
const PERMISSION_RE =
  /admin|administrat|adminisztr|owner|permission|izin|catalog|catalogue|katalog|katalóg|luettelo|διαχειριστ|администратор|каталог/i;

export function normalizeActionResult(
  res: ActionLike,
  form: ActionFormCopy = {},
): NormalizedAction {
  const failure = form.failureMessage ?? COPY.genericFail;

  // HTTP-level gagal (401/403/500 jaringan) — bridge mengirim `{error:{code,message}}`.
  if (!res.ok || (res.status ?? 200) >= 400) {
    return {
      failed: true,
      message: res.status === 403 ? COPY.accessDenied : failure,
    };
  }

  const result = res.result;
  if (result && typeof result === "object") {
    const obj = result as { ok?: unknown; code?: unknown; error?: unknown; id?: unknown };

    // R1: gagal-logis di balik HTTP 200.
    if (obj.ok === false) {
      const code = typeof obj.code === "string" ? obj.code : "";
      const raw = typeof obj.error === "string" ? obj.error : "";
      if (code === "duplicate-name") {
        return { failed: true, message: COPY.orgDuplicate, field: "name" };
      }
      // SA-0028 — hasil action anggota organisasi (detail).
      if (code === "invalid-member") {
        return { failed: true, message: COPY.orgMemberInvalid, field: "contactId" };
      }
      if (code === "duplicate-member") {
        return { failed: true, message: COPY.orgMemberDuplicate, field: "contactId" };
      }
      if (code === "member-not-found") {
        return { failed: true, message: COPY.orgMemberNotFound };
      }
      if (code === "invalid-name") {
        return { failed: true, message: COPY.namaRequired, field: "name" };
      }
      if (form.permissionMessage && PERMISSION_RE.test(raw)) {
        return { failed: true, message: form.permissionMessage };
      }
      return { failed: true, message: failure };
    }

    if (form.selectCreated && typeof obj.id === "string" && obj.id) {
      return { failed: false, message: "", createdId: obj.id };
    }
  }

  return { failed: false, message: "" };
}
