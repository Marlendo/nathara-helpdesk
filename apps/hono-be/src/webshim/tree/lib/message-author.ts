/**
 * Resolusi nama penulis pesan tiket untuk header thread (sisi BE, murni —
 * tanpa DB/React agar bisa diuji unit; dipanggil `getTicketByNumber`).
 *
 * Rantai contact: contacts.name → people.name (via people.contact_id) →
 * contacts.email → nama requester tiket (rantai yang sama: contacts.name →
 * people.name → contacts.email) → null. Rantai agent: users.name →
 * users.email → null. String kosong/whitespace dianggap tidak ada. Hasil
 * null diserahkan ke fallback FE ("Agen"/"Peminta"); system selalu "Sistem"
 * di pemanggil. Hanya satu string nama/email yang dikembalikan — pemanggil
 * bertanggung jawab atas filter tenant di query-nya.
 */

/** Trim; kosong/whitespace/null/undefined → null. */
export function nonBlank(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").trim();
  return trimmed ? trimmed : null;
}

/** Agent: users.name → users.email → null (FE menampilkan "Agen"). */
export function resolveAgentAuthorName(
  name: string | null | undefined,
  email: string | null | undefined,
): string | null {
  return nonBlank(name) ?? nonBlank(email);
}

export type ContactAuthorChain = {
  /** contacts.name penulis pesan. */
  contactName?: string | null;
  /** people.name penulis (via people.contact_id). */
  peopleName?: string | null;
  /** contacts.email penulis pesan. */
  contactEmail?: string | null;
  /** contacts.name requester tiket (fallback bila penulis tak bernama). */
  requesterName?: string | null;
  /** people.name requester (via people.contact_id). */
  requesterPeopleName?: string | null;
  /** contacts.email requester tiket. */
  requesterEmail?: string | null;
};

/**
 * Contact: nama penulis (contacts.name → people.name → contacts.email),
 * lalu rantai yang sama pada requester tiket, terakhir null (FE: "Peminta").
 */
export function resolveContactAuthorName(chain: ContactAuthorChain): string | null {
  return (
    nonBlank(chain.contactName) ??
    nonBlank(chain.peopleName) ??
    nonBlank(chain.contactEmail) ??
    nonBlank(chain.requesterName) ??
    nonBlank(chain.requesterPeopleName) ??
    nonBlank(chain.requesterEmail)
  );
}
