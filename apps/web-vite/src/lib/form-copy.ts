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
  domainInvalid: "Domain tidak valid (contoh: divisi.nathara.ac.id).",
  titleRequired: "Judul wajib diisi.",
  ticketRequired: "Pilih tiket dahulu.",
  sourceRequired: "Pilih kontak sumber.",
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

  // Desk approvals
  permission: "Anda tidak memiliki izin untuk memutus permintaan ini.",
  decisionFail: "Keputusan gagal disimpan. Coba lagi.",
  approved: "Permintaan disetujui.",
  refused: "Permintaan ditolak.",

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
      case "domain": return COPY.domainInvalid;
      case "title": return COPY.titleRequired;
      case "sourceId": return COPY.sourceRequired;
      case "requestId": return COPY.ticketRequired;
      case "jobId": return COPY.jobInvalid;
      case "grantId": return COPY.ticketRequired;
      default: return `${field.label ?? field.name} wajib diisi.`;
    }
  }
  if (!value) return "";
  if (field.type === "email" && !validEmail(value)) return COPY.emailInvalid;
  if (field.name === "domain" && !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/i.test(value)) {
    return COPY.domainInvalid;
  }
  return "";
}

/** Fokus ke field pertama yang error — dipakai admin + portal. */
export function focusFirstError(errors: FieldErrors, form: HTMLFormElement | null): void {
  const first = Object.keys(errors)[0];
  if (!first || !form) return;
  const element = form.elements.namedItem(first);
  if (element instanceof HTMLElement) element.focus();
}
