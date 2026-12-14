import type { ReactNode } from "react";

/**
 * Header kartu BERSAMA untuk 4 halaman admin:
 *   /app/desk, /app/contacts, /app/organizations, /app/kb
 *
 * Kontrak visual (menggantikan header generik ResourcePage + eyebrow):
 *   - TANPA eyebrow
 *   - judul + sub-deskripsi rata kiri
 *   - aksi primer (tombol create) rata kanan
 *   - spacing konsisten lewat kelas `.nh-page-head-shared*`
 *   - pada layar <=640px aksi turun ke bawah agar tidak tabrakan dengan judul
 *
 * NOL inline style (CSP `style-src 'self'`). Komponen ini sengaja tidak
 * menyentuh guard, toast, tabel, maupun tab — pemanggil tetap mengirim
 * tombolnya sendiri lewat prop `actions`.
 */
export function SharedPageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="nh-page-head-shared">
      <div className="nh-page-head-shared-copy">
        <h1>{title}</h1>
        {description ? <p className="nh-muted">{description}</p> : null}
      </div>
      {actions ? <div className="nh-page-head-shared-actions">{actions}</div> : null}
    </div>
  );
}
