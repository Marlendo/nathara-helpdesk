/**
 * Label header pesan tiket: nama penulis akun + jenis pesan (Indonesia).
 *
 * Loader `/loaders/tickets/:number` mengirim `authorName` (agent →
 * users.name, contact → contacts.name, system → "Sistem"; null bila tak
 * ditemukan). Bila nama kosong/hilang, fallback per authorType dipakai agar
 * header tidak pernah menampilkan enum mentah seperti "agent · public_reply".
 * Copy jenis pesan mengikuti opsi form balasan yang sudah ada
 * ("Balasan publik" / "Catatan internal"). Modul MURNI agar bisa diuji unit;
 * dipakai `TicketDetailPage`.
 */

/** Label Indonesia untuk `kind` pesan; kind asing dipertahankan apa adanya. */
export function messageKindLabel(kind: string | null | undefined): string {
  switch ((kind ?? "").trim()) {
    case "public_reply":
      return "Balasan publik";
    case "internal_note":
      return "Catatan internal";
    case "system_event":
      return "Peristiwa sistem";
    default: {
      const raw = (kind ?? "").trim();
      return raw || "Pesan";
    }
  }
}

/**
 * Nama penulis untuk header pesan: `authorName` loader bila terisi (setelah
 * trim), selain itu fallback per authorType — agent → "Agen",
 * contact → "Peminta", system → "Sistem".
 */
export function messageAuthorLabel(
  authorType: string | null | undefined,
  authorName: string | null | undefined,
): string {
  const name = (authorName ?? "").trim();
  if (name) return name;
  switch ((authorType ?? "").trim()) {
    case "agent":
      return "Agen";
    case "contact":
      return "Peminta";
    case "system":
      return "Sistem";
    default:
      return "Sistem";
  }
}

/** Header thread satu pesan: "{penulis} · {jenis}". */
export function messageHeaderLabel(message: {
  authorType?: string | null;
  authorName?: string | null;
  kind?: string | null;
}): string {
  return `${messageAuthorLabel(message.authorType, message.authorName)} · ${messageKindLabel(message.kind)}`;
}
