/**
 * SA-0028 — halaman detail organisasi `/app/organizations/$id` (bespoke,
 * guard A1 lewat layout `_app` + loader BE `organizations/id`).
 *
 * Isi: identitas organisasi, kolom CATATAN (baca + simpan, action existing
 * `updateOrgNotes`), toggle TIKET BERSAMA (action existing
 * `toggleOrgSharedTickets`, dipertahankan sementara), daftar ANGGOTA dari
 * Kontak (tambah lewat picker `contacts` loader, hapus via modal konfirmasi),
 * dan tiket organisasi. Domain matching TIDAK tampil di halaman ini.
 *
 * Payload loader: `{ detail: { org, members, tickets }, contacts }` —
 * `org` hasil proyeksi sempit BE (SEC-0028 F1: id/name/notes/sharedTickets/
 * createdAt), `contacts` hanya id/name/email/label tenant sendiri.
 *
 * Modal hapus anggota SENGAJA tidak memakai prop `row` ActionForm: `initialFor`
 * mengambil daun terakhir bind (`detail.org.id` → `id`) dari baris, sehingga
 * `organizationId` akan terisi id KONTAK. Sebagai gantinya `values.id` diisi
 * id anggota yang dihapus — bind `contactId` (`id`) dan `organizationId`
 * (`detail.org.id`) masing-masing resolve ke nilai yang benar (SEC-0028 F3).
 */
import { useState } from "react";
import type { Row } from "./DataView";
import { ActionForm } from "./ActionForm";
import { Modal } from "./Modal";
import { ResourcePage } from "./ResourcePage";
import { TiketTable } from "./DirectoryDataView";
import {
  ORG_ADD_MEMBER_FORM,
  ORG_NOTES_FORM,
  ORG_REMOVE_MEMBER_FORM,
  ORG_SHARED_FORM,
} from "../pages/forms";
import { COPY } from "../lib/form-copy";
import { ambil, tanggal } from "../lib/directory-list";

function obj(value: unknown): Row {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Row)
    : {};
}

function rows(value: unknown): Row[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is Row => item !== null && typeof item === "object" && !Array.isArray(item),
  );
}

function teks(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  return String(value);
}

function angka(value: unknown): string {
  if (value === null || value === undefined || value === "") return "0";
  const n = Number(value);
  return Number.isFinite(n) ? String(n) : "0";
}

function badge(label: string, tone: "ok" | "sunk") {
  return <span className={`nh-desk-badge nh-tone-${tone}`}>{label}</span>;
}

function inisial(nama: string): string {
  const kata = nama.trim().split(/\s+/).filter(Boolean);
  const huruf = `${kata[0]?.[0] ?? ""}${kata[1]?.[0] ?? ""}`.toUpperCase();
  return huruf || "—";
}

export function OrganizationDetailView({
  value,
  onReload,
}: {
  value: unknown;
  /** Muat ulang loader setelah aksi sukses (controls.reload ResourcePage). */
  onReload?: () => void;
}) {
  const [removeTarget, setRemoveTarget] = useState<Row | null>(null);
  const data = obj(value);
  const detail = obj(ambil(data, "detail"));
  const org = obj(ambil(detail, "org"));
  const members = rows(ambil(detail, "members"));
  const tickets = ambil(detail, "tickets");
  const contacts = rows(ambil(data, "contacts"));
  const orgId = String(ambil(org, "id") ?? "");
  const orgName = teks(ambil(org, "name"));
  const shared =
    ambil(org, "sharedTickets", "shared_tickets") === true ||
    ambil(org, "sharedTickets", "shared_tickets") === "true" ||
    ambil(org, "sharedTickets", "shared_tickets") === 1 ||
    ambil(org, "sharedTickets", "shared_tickets") === "1";

  if (!orgId) {
    return (
      <section className="nh-dir-detail">
        <div className="nh-dir-detail-head">
          <h2 className="nh-dir-detail-title">{COPY.detailOrganisasi}</h2>
          <a className="nh-linklike" href="/app/organizations">Kembali ke daftar organisasi</a>
        </div>
        <p className="nh-muted">Organisasi tidak ditemukan.</p>
      </section>
    );
  }

  const reload = () => onReload?.();
  const removeLabel = removeTarget
    ? teks(ambil(removeTarget, "name") || ambil(removeTarget, "email"))
    : "";

  return (
    <>
      <section className="nh-dir-detail">
        <div className="nh-dir-detail-head">
          <h2 className="nh-dir-detail-title">{COPY.detailOrganisasi}</h2>
          <a className="nh-linklike" href="/app/organizations">Kembali ke daftar organisasi</a>
        </div>

        <div className="nh-org-identity">
          <span className="nh-avatar" aria-hidden="true">{inisial(orgName)}</span>
          <div className="nh-org-identity-copy">
            <strong>{orgName}</strong>
            <span className="nh-muted">
              Dibuat {tanggal(ambil(org, "createdAt", "created_at"))} · {members.length} anggota
            </span>
          </div>
        </div>

        <h3 className="nh-dir-subtitle">Catatan</h3>
        <p className="nh-note">Catatan internal agen — tidak tampil di portal.</p>
        <ActionForm
          key={`notes-${orgId}-${String(ambil(org, "notes") ?? "")}`}
          form={ORG_NOTES_FORM}
          values={data}
          onDone={reload}
        />

        <h3 className="nh-dir-subtitle">Tiket bersama</h3>
        <p className="nh-note">
          Status: {badge(shared ? "Aktif" : "Nonaktif", shared ? "ok" : "sunk")} Bila aktif, anggota
          organisasi dapat melihat tiket bersama di portal.
        </p>
        <ActionForm form={ORG_SHARED_FORM} values={data} onDone={reload} hideTitle />

        <h3 className="nh-dir-subtitle">Anggota</h3>
        <div className="nh-table-wrap">
          <table className="nh-data-table">
            <thead>
              <tr>
                <th>Nama</th>
                <th>Email</th>
                <th>Jumlah tiket</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {members.length === 0 ? (
                <tr>
                  <td colSpan={4} className="nh-muted">Belum ada anggota.</td>
                </tr>
              ) : (
                members.map((member, i) => (
                  <tr key={`${String(ambil(member, "id") ?? "")}-${i}`}>
                    <td>{teks(ambil(member, "name"))}</td>
                    <td>{teks(ambil(member, "email"))}</td>
                    <td>{angka(ambil(member, "ticketCount", "ticket_count"))}</td>
                    <td className="nh-row-actions">
                      <button
                        type="button"
                        className="nh-btn-mini nh-tone-dang"
                        onClick={() => setRemoveTarget(member)}
                      >
                        Hapus
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {contacts.length === 0 ? (
          <p className="nh-note">
            Belum ada kontak. Tambahkan kontak di halaman{" "}
            <a className="nh-linklike" href="/app/contacts">Kontak</a>.
          </p>
        ) : (
          <ActionForm form={ORG_ADD_MEMBER_FORM} values={data} onDone={reload} />
        )}

        <TiketTable tickets={tickets} />
      </section>

      {removeTarget ? (
        <Modal
          title={COPY.orgMemberRemoveTitle}
          tone="dang"
          onClose={() => setRemoveTarget(null)}
        >
          <p>
            Hapus {removeLabel} dari organisasi? Kontak dan tiketnya tidak dihapus.
          </p>
          <ActionForm
            form={ORG_REMOVE_MEMBER_FORM}
            values={{ ...data, id: ambil(removeTarget, "id") }}
            onDone={() => {
              setRemoveTarget(null);
              reload();
            }}
            onCancel={() => setRemoveTarget(null)}
            hideTitle
          />
        </Modal>
      ) : null}
    </>
  );
}

/** Halaman detail organisasi — loader `organizations/id` (detail + contacts). */
export function OrganizationDetailPage() {
  return (
    <ResourcePage
      title="Detail organisasi"
      section="Nathara HelpDesk"
      resourceKey="organizations/id"
      renderData={(value, _rowActions, controls) => (
        <OrganizationDetailView value={value} onReload={controls.reload} />
      )}
    />
  );
}
