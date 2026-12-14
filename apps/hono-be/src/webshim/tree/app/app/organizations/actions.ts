"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { PUBLIC_EMAIL_DOMAINS } from "@openhelpdesk/config";
import { db, organizations } from "@openhelpdesk/db";
import { and, arrayContains, eq, ilike, not, sql } from "@/lib/orm-shim";
import { requireAgent } from "@/lib/session";

const DOMAIN_RE = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/;

/** Addendum 0018 §3.1 — hasil create: `{id}` sukses, `{ok:false,code,error}` gagal. */
type CreateOrgResult =
  | { id: string }
  | { ok: false; code: "invalid-name" | "invalid-domain" | "duplicate-name"; error: string };

/**
 * Add a domain used for matching. Rejected: invalid format, consumer email
 * domains, domain already held by another organization of the tenant (otherwise
 * contacts would be matched ambiguously).
 */
export async function addOrgDomain(formData: FormData) {
  const { tenant } = await requireAgent();
  const organizationId = String(formData.get("organizationId"));
  const domain = String(formData.get("domain") ?? "").trim().toLowerCase();

  const isValid =
    DOMAIN_RE.test(domain) &&
    !(PUBLIC_EMAIL_DOMAINS as readonly string[]).includes(domain);

  let taken = false;
  if (isValid) {
    const [other] = await db
      .select({ id: organizations.id })
      .from(organizations)
      .where(
        and(
          eq(organizations.tenantId, tenant.id),
          arrayContains(organizations.emailDomains, [domain]),
        ),
      );
    taken = Boolean(other && other.id !== organizationId);
  }

  if (!isValid || taken) {
    redirect(`/app/organizations?selected=${organizationId}&error=invalid-domain`);
  }

  await db
    .update(organizations)
    .set({
      emailDomains: sql`(
        select array_agg(distinct d) from unnest(${organizations.emailDomains} || ${sql`array[${domain}]::text[]`}) as d
      )`,
    })
    .where(and(eq(organizations.tenantId, tenant.id), eq(organizations.id, organizationId)));

  revalidatePath("/app/organizations");
}

export async function removeOrgDomain(formData: FormData) {
  const { tenant } = await requireAgent();
  const organizationId = String(formData.get("organizationId"));
  const domain = String(formData.get("domain") ?? "").trim().toLowerCase();

  await db
    .update(organizations)
    .set({ emailDomains: sql`array_remove(${organizations.emailDomains}, ${domain})` })
    .where(and(eq(organizations.tenantId, tenant.id), eq(organizations.id, organizationId)));

  revalidatePath("/app/organizations");
}

/** "Request sharing" (AG-08 / PT-05). */
export async function toggleOrgSharedTickets(formData: FormData) {
  const { tenant } = await requireAgent();
  const organizationId = String(formData.get("organizationId"));
  await db
    .update(organizations)
    .set({ sharedTickets: not(organizations.sharedTickets) })
    .where(and(eq(organizations.tenantId, tenant.id), eq(organizations.id, organizationId)));
  revalidatePath("/app/organizations");
}

/** Notes tab of the AG-08 panel — organizations.notes. */
export async function updateOrgNotes(formData: FormData) {
  const { tenant } = await requireAgent();
  const organizationId = String(formData.get("organizationId"));
  const notes = String(formData.get("notes") ?? "").trim();
  await db
    .update(organizations)
    .set({ notes: notes || null })
    .where(and(eq(organizations.tenantId, tenant.id), eq(organizations.id, organizationId)));
  revalidatePath("/app/organizations");
}

/**
 * Addendum 0018 — tombol "+ Organisasi" benar-benar menyimpan.
 *
 * Guard A1 exact lewat `requireAgent()` (anon → 401, non-admin → 403 oleh bridge),
 * tenant DIPAKSA dari sesi. Sengaja TANPA `redirect`: FE menambah `?selected=<id>`
 * sendiri dari `{ id }`, tetap di halaman (SA-0018 §3.1 / §5).
 */
export async function createOrganization(formData: FormData): Promise<CreateOrgResult> {
  const { tenant } = await requireAgent();
  const name = String(formData.get("name") ?? "").trim();
  const domain = String(formData.get("domain") ?? "").trim().toLowerCase();
  const notes = String(formData.get("notes") ?? "").trim() || null;

  if (name.length < 2) {
    return { ok: false, code: "invalid-name", error: "Nama wajib diisi." };
  }

  if (domain) {
    const isValid =
      DOMAIN_RE.test(domain) &&
      !(PUBLIC_EMAIL_DOMAINS as readonly string[]).includes(domain);
    let taken = false;
    if (isValid) {
      const [other] = await db
        .select({ id: organizations.id })
        .from(organizations)
        .where(
          and(
            eq(organizations.tenantId, tenant.id),
            arrayContains(organizations.emailDomains, [domain]),
          ),
        );
      taken = Boolean(other);
    }
    if (!isValid || taken) {
      return {
        ok: false,
        code: "invalid-domain",
        error: "Domain tidak valid (contoh: divisi.nathara.ac.id).",
      };
    }
  }

  // NOL unique DDL pada name: duplikat ditolak ramah, bukan 500.
  const [duplicate] = await db
    .select({ id: organizations.id })
    .from(organizations)
    .where(and(eq(organizations.tenantId, tenant.id), ilike(organizations.name, name)));
  if (duplicate) {
    return { ok: false, code: "duplicate-name", error: "Organisasi dengan nama ini sudah ada." };
  }

  const [created] = await db
    .insert(organizations)
    .values({ tenantId: tenant.id, name, emailDomains: domain ? [domain] : [], notes })
    .returning({ id: organizations.id });

  revalidatePath("/app/organizations");
  return { id: created!.id };
}
