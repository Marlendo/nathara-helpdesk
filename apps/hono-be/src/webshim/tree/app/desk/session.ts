/**
 * Who is using the employee portal (spec 19 §5.3).
 *
 * The employee signs in as a portal contact — the same portal-link session as
 * the customer portal, scoped to the tenant's subdomain — and the desk pairs
 * that contact with a person of the directory.
 *
 * Pemetaan portal tanpa `people` (fix `/user/desk/request/<appId>`):
 * provision P1 hanya menulis `app.users` + `app.contacts`, sedangkan
 * `access_requests.person_id` / preview / submit mensyaratkan baris
 * `app.people`. Karena itu resolusi di sini kini FIND-OR-CREATE baris
 * `people` secara idempoten dari identitas sesi terverifikasi (tenant +
 * contact + email asli + sub), diputuskan planner murni
 * `@/lib/desk/portal-person`. Kontak yang benar-benar tidak bisa dipetakan
 * (email/sub terikat contact lain, email tidak valid, kontak blocked untuk
 * pembuatan baru) tetap `not_employee` — pesan direktori hanya untuk itu.
 * Anon tetap ditolak guard P1 (401) sebelum action ini jalan.
 */
import { cache } from "@/i18n/cache-shim";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auditEvents, people, withTenant, type Tx } from "@openhelpdesk/db";
import { and, eq, sql } from "@/lib/orm-shim";
import { getPortalContact } from "@/lib/portal-auth";
import { ensureComputedGroups, personForContact } from "@/lib/desk";
import { portalPerson, type PortalPerson } from "@/lib/desk/portal-data";
import {
  normalizePortalEmail,
  planPortalPerson,
  type PortalPersonIdentity,
} from "@/lib/desk/portal-person";

export type DeskViewer =
  | { kind: "anonymous" }
  | { kind: "not_employee"; email: string; tenantName: string }
  | {
      kind: "employee";
      tenantId: string;
      tenantName: string;
      person: PortalPerson;
      /** Manager tabs: direct reports, or approvals of their own (owner, finance, delegate). */
      isApprover: boolean;
    };

const PEOPLE_COLS = {
  id: people.id,
  contactId: people.contactId,
  email: people.email,
  externalId: people.externalId,
} as const;

async function findExistingPortalPeople(tx: Tx, identity: PortalPersonIdentity) {
  const tenantId = identity.tenantId;
  const contactId = identity.contactId.trim();
  const email = normalizePortalEmail(identity.email);
  const sub = (identity.sub ?? "").trim();
  const byContact =
    (
      await tx
        .select(PEOPLE_COLS)
        .from(people)
        .where(and(eq(people.tenantId, tenantId), eq(people.contactId, contactId)))
        .limit(1)
    )[0] ?? null;
  const byEmail =
    (
      await tx
        .select(PEOPLE_COLS)
        .from(people)
        .where(and(eq(people.tenantId, tenantId), sql`lower(${people.email}) = ${email}`))
        .limit(1)
    )[0] ?? null;
  const byExternalId = sub
    ? (
        await tx
          .select(PEOPLE_COLS)
          .from(people)
          .where(and(eq(people.tenantId, tenantId), eq(people.externalId, sub)))
          .limit(1)
      )[0] ?? null
    : null;
  return { byContact, byEmail, byExternalId };
}

/**
 * Petakan identitas sesi portal ke baris `people` (pakai yang ada, atau buat
 * sekali). Idempoten di bawah konkurensi: insert memakai
 * `onConflictDoNothing` atas unique index tenant+contact/email/external —
 * pemenang race-lah yang dibaca ulang dan dipakai bersama.
 */
async function findOrCreatePortalPersonId(
  tenantId: string,
  identity: PortalPersonIdentity,
): Promise<{ personId: string; created: boolean } | null> {
  const resolved = await withTenant(tenantId, async (tx) => {
    const existing = await findExistingPortalPeople(tx, identity);
    const plan = planPortalPerson(identity, existing);
    if (plan.action === "use") return { personId: plan.personId, created: false };
    if (plan.action === "unmappable") return null;

    const [createdRow] = await tx
      .insert(people)
      .values(plan.values)
      .onConflictDoNothing()
      .returning({ id: people.id });
    if (createdRow) {
      await tx.insert(auditEvents).values({
        tenantId,
        actorType: "sso",
        actorId: plan.values.userId,
        action: "desk.person.created",
        targetType: "person",
        targetId: createdRow.id,
        after: { source: "portal-sso" },
      });
      return { personId: createdRow.id, created: true };
    }
    // Kalah race: baris seunik sudah dibuat request lain — baca ulang.
    const after = await findExistingPortalPeople(tx, identity);
    const retry = planPortalPerson(identity, after);
    return retry.action === "use" ? { personId: retry.personId, created: false } : null;
  });
  if (!resolved) return null;
  if (resolved.created) {
    try {
      // Baris baru ikut grup terhitung (everyone/department) seperti
      // directory write lain; kegagalan sinkron tidak menghalangi request
      // (membership tertinggal, bukan hak baru di luar aturan circuit).
      await ensureComputedGroups(tenantId);
    } catch (err) {
      console.error("[desk portal] syncComputedGroups failed:", err instanceof Error ? err.name : "unknown");
    }
  }
  return resolved;
}

export const getDeskViewer = cache(async (): Promise<DeskViewer> => {
  const session = await getPortalContact();
  if (!session) return { kind: "anonymous" };
  const tenantId = session.tenant.id;
  let paired = await personForContact(tenantId, session.contact.id);
  if (!paired) {
    // User portal sah tanpa baris `people` (kondisi bug request akses):
    // petakan dari identitas sesi — BUKAN dari body client. Kontak blocked
    // tidak dibuatkan people baru (existing path di atas tidak berubah).
    if (session.contact.blocked) {
      return { kind: "not_employee", email: session.contact.email, tenantName: session.tenant.name };
    }
    const h = await headers();
    const resolved = await findOrCreatePortalPersonId(tenantId, {
      tenantId,
      contactId: session.contact.id,
      email: session.contact.email,
      contactName: session.contact.name,
      sub: h.get("x-sso-sub"),
      userId: h.get("x-sso-user-id"),
    });
    if (!resolved) {
      return { kind: "not_employee", email: session.contact.email, tenantName: session.tenant.name };
    }
    // personForContact mencari BERDASARKAN contactId; baris hasil resolusi
    // terpasang ke contact ini, jadi refetch menemukan baris yang sama.
    paired = await personForContact(tenantId, session.contact.id);
    if (!paired) {
      return { kind: "not_employee", email: session.contact.email, tenantName: session.tenant.name };
    }
  }
  const person = await portalPerson(tenantId, paired.id);
  if (!person) {
    return { kind: "not_employee", email: session.contact.email, tenantName: session.tenant.name };
  }
  return {
    kind: "employee",
    tenantId,
    tenantName: session.tenant.name,
    person,
    isApprover:
      paired.isManager === true ||
      person.reportCount > 0 ||
      person.pendingApprovals > 0 ||
      person.decisionCount > 0,
  };
});

/** For pages and actions: the employee, or a redirect to the sign-in. */
export async function requireEmployee() {
  const viewer = await getDeskViewer();
  if (viewer.kind !== "employee") redirect("/login?next=/user/desk");
  return viewer;
}
