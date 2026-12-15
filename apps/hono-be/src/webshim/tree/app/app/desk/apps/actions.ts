"use server";

/**
 * SD-A2 — catalogue configuration. Owners and admins only; every change goes
 * through the desk API, which journals it (the screen promises "every change
 * is logged", and this is what keeps that true).
 */
import { revalidatePath } from "next/cache";
import { archiveApp, createApp, setAutoGroups, setTiers, unarchiveApp, updateApp, type AppInput, type TierInput } from "@/lib/desk";
import { attempt, requireDeskAgent, type DeskActionResult } from "@/lib/desk/it-guard";

function refresh() {
  revalidatePath("/app/desk", "layout");
}

export async function createAppAction(input: { name: string; category: string; ticketId?: string }): Promise<DeskActionResult<string>> {
  return attempt(async () => {
    const { tenant, actor } = await requireDeskAgent({ manage: true });
    const id = await createApp(
      tenant.id,
      {
        name: input.name.trim(),
        category: input.category.trim(),
        approvalLevels: 1,
        visible: false,
        // SA-0024 §8.4: tautkan layanan ke tiket tool_request asal (domain memvalidasi tenant + tipe).
        sourceTicketId: input.ticketId?.trim() ? input.ticketId.trim() : null,
      },
      actor,
    );
    refresh();
    return id;
  });
}

export async function updateAppAction(appId: string, patch: Partial<AppInput>): Promise<DeskActionResult> {
  return attempt(async () => {
    const { tenant, actor } = await requireDeskAgent({ manage: true });
    // The SCIM token is write-only: an empty value means "keep the saved one".
    const clean = { ...patch };
    if ("scimToken" in clean && !clean.scimToken) delete clean.scimToken;
    await updateApp(tenant.id, appId, clean, actor);
    refresh();
    return undefined;
  });
}

/**
 * Addendum 0019 — aksi baris "Arsip" di `/app/desk`. Satu-satunya aksi BE baru:
 * thin wrapper di atas `archiveApp` (soft-delete `deletedAt` + audit), guard
 * `manage:true` identik dengan create/update. Tidak ada redirect — FE reload
 * loader yang sama sehingga baris hilang dari tabel.
 */
export async function archiveAppAction(input: { appId: string }): Promise<DeskActionResult> {
  return attempt(async () => {
    const { tenant, actor } = await requireDeskAgent({ manage: true });
    await archiveApp(tenant.id, String(input?.appId ?? "").trim(), actor);
    refresh();
    return undefined;
  });
}

/**
 * Addendum 0020 — tombol "Pulihkan" di tab Arsip. Thin wrapper di atas
 * `unarchiveApp` (set `deletedAt: null`, `visible` tetap false), guard
 * `manage:true` identik dengan Arsip/Ubah. NOL redirect.
 */
export async function unarchiveAppAction(input: { appId: string }): Promise<DeskActionResult> {
  return attempt(async () => {
    const { tenant, actor } = await requireDeskAgent({ manage: true });
    await unarchiveApp(tenant.id, String(input?.appId ?? "").trim(), actor);
    refresh();
    return undefined;
  });
}

export async function setTiersAction(appId: string, tiers: TierInput[]): Promise<DeskActionResult> {
  return attempt(async () => {
    const { tenant, actor } = await requireDeskAgent({ manage: true });
    await setTiers(tenant.id, appId, tiers, actor);
    refresh();
    return undefined;
  });
}

export async function setAutoGroupsAction(appId: string, groupIds: string[]): Promise<DeskActionResult> {
  return attempt(async () => {
    const { tenant, actor } = await requireDeskAgent({ manage: true });
    await setAutoGroups(tenant.id, appId, groupIds, actor);
    refresh();
    return undefined;
  });
}
