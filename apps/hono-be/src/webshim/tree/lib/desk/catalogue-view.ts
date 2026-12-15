/**
 * Proyeksi katalog portal yang MURNI (tanpa DB, tanpa IO) — dipakai oleh
 * `portalCatalogue` dan unit test regresi (visible tampil / hidden tidak).
 *
 * Kontrak fail-closed tetap di guard P1 (`requirePortalSession`): anon → 401,
 * sub/email kosong → 403. Modul ini TIDAK mengambil keputusan autorisasi;
 * ia hanya memetakan baris `app.desk_apps` yang TAMPIL menjadi kartu katalog.
 * Seorang user SSO portal sah belum tentu punya baris `app.people` (provision
 * P1 hanya menulis `app.users`, lihat `lib/provision.ts`). Karena itu context
 * di sini memperbolehkan `people` absen: manager/department/group/grant
 * dianggap kosong, tetapi aplikasi visible TETAP dikembalikan.
 */

export type CatalogueTier = {
  id: string;
  name: string;
  monthlyCostCents: number;
  privileged: boolean;
};

export type CatalogueApp = {
  id: string;
  name: string;
  category: string;
  description: string;
  iconKey: string | null;
  logoUrl: string | null;
  color: string | null;
  ownerName: string | null;
  tiers: CatalogueTier[];
  /** Badge: 0 immediate, 1 or 2 approvals. */
  levels: number;
  held: boolean;
  pending: boolean;
};

export type CatalogueAppRow = {
  id: string;
  name: string;
  category: string;
  description: string;
  iconKey: string | null;
  logoAttachmentId: string | null;
  color: string | null;
  ownerPersonId: string | null;
  approvalLevels: number;
  visible: boolean;
  deletedAt: Date | null;
};

export type CatalogueTierRow = {
  id: string;
  appId: string;
  name: string;
  monthlyCostCents: number;
  privileged: boolean;
};

export type CatalogueAutoRule = { appId: string; groupId: string; kind: string | null };

export type CatalogueViewContext = {
  /** `null` bila user portal belum terpetakan ke `app.people`. */
  managerId: string | null;
  department: string | null;
  memberOf: ReadonlySet<string>;
  autoRules: readonly CatalogueAutoRule[];
  held: ReadonlySet<string>;
  pending: ReadonlySet<string>;
  ownerNames: ReadonlyMap<string, string>;
};

const logoUrlOf = (appId: string, attachmentId: string | null) =>
  attachmentId ? `/desk/logo/${appId}?v=${attachmentId}` : null;

/**
 * Filter tunggal untuk "layanan yang Tampil": `visible = true` dan belum
 * diarsipkan. SQL di `portalCatalogue` sudah memakai predicate yang sama;
 * filter JS ini sengaja dipertahankan sebagai pertahanan kedua sekaligus
 * titik uji regresi (hidden / archived TIDAK boleh bocor ke portal).
 */
export function visibleCatalogueApps(apps: readonly CatalogueAppRow[]): CatalogueAppRow[] {
  return apps.filter((a) => a.visible === true && !a.deletedAt);
}

/**
 * Gerbang preview/submit: aplikasi hanya boleh diminta bila ada di katalog
 * TAMPIL. SA-0025: tier TIDAK lagi disyaratkan — `tierId` null/kosong berarti
 * minta akses tanpa tier (layanan 0 tier tetap boleh, asal app-nya visible
 * di katalog hasil filter `visible=true && !deletedAt`). Bila tier dikirim
 * (klien lama), tier tetap harus milik app itu. App hidden/terarsip/tier
 * asing → false (action menjawab generik, tanpa membocorkan nama app
 * hidden). Viewer tanpa `people` tetap lolos untuk app visible — katalog
 * tidak bergantung pada baris `people` (lihat konteks di atas).
 */
export function appVisibleWithTier(
  catalogue: readonly CatalogueApp[],
  appId: string,
  tierId: string | null,
): boolean {
  const app = catalogue.find((a) => a.id === appId);
  if (!app) return false;
  return tierId ? app.tiers.some((t) => t.id === tierId) : true;
}

export function catalogueView(
  apps: readonly CatalogueAppRow[],
  tiers: readonly CatalogueTierRow[],
  ctx: CatalogueViewContext,
): CatalogueApp[] {
  const visible = visibleCatalogueApps(apps);
  if (visible.length === 0) return [];

  const inAuto = (appId: string) =>
    ctx.autoRules.some(
      (g) =>
        g.appId === appId &&
        (ctx.memberOf.has(g.groupId) ||
          g.kind === "everyone" ||
          (ctx.department != null && g.kind === `department:${ctx.department}`)),
    );

  return visible.map((a) => {
    let levels = a.approvalLevels;
    if (levels > 0 && inAuto(a.id)) levels = 0;
    // Level 2 dengan manager yang juga owner app: satu approval mencakup dua.
    if (levels === 2 && a.ownerPersonId && a.ownerPersonId === ctx.managerId) levels = 1;
    return {
      id: a.id,
      name: a.name,
      category: a.category,
      description: a.description,
      iconKey: a.iconKey,
      logoUrl: logoUrlOf(a.id, a.logoAttachmentId),
      color: a.color,
      ownerName: a.ownerPersonId ? (ctx.ownerNames.get(a.ownerPersonId) ?? null) : null,
      tiers: tiers
        .filter((t) => t.appId === a.id)
        .map((t) => ({
          id: t.id,
          name: t.name,
          monthlyCostCents: t.monthlyCostCents,
          privileged: t.privileged,
        })),
      levels,
      held: ctx.held.has(a.id),
      pending: ctx.pending.has(a.id),
    };
  });
}
