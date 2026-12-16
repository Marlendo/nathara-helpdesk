"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { contacts, db } from "@openhelpdesk/db";
import { and, eq } from "@/lib/orm-shim";
import { requireAgent } from "@/lib/session";

/** "+ Contact" (AG-07) — plain manual creation. */
export async function createContact(formData: FormData) {
  const { tenant } = await requireAgent();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const name = String(formData.get("name") ?? "").trim();
  if (!email || !email.includes("@")) return;

  const [existing] = await db
    .select({ id: contacts.id })
    .from(contacts)
    .where(and(eq(contacts.tenantId, tenant.id), eq(contacts.email, email)));
  if (existing) {
    redirect(`/app/contacts?selected=${existing.id}`);
  }

  const [created] = await db
    .insert(contacts)
    .values({ tenantId: tenant.id, email, name: name || null })
    .returning();

  revalidatePath("/app/contacts");
  redirect(`/app/contacts?selected=${created!.id}`);
}
