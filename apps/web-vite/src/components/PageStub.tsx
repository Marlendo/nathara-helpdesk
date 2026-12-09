/**
 * Placeholder rute hasil port. Batch berikutnya mengganti stub ini dengan
 * loader→fetch `/v1/*` (RSC async lama TIDAK bisa copy-paste ke SPA).
 */
export function PageStub({ title, section }: { title: string; section?: string }) {
  return (
    <section className="page">
      <p className="eyebrow">{section ?? "Nathara HelpDesk"}</p>
      <h1>{title}</h1>
      <p className="muted">
        Halaman ini sudah terdaftar 1:1 dengan rute lama. Konten fungsional
        dipindah bertahap per-domain ke endpoint BE Hono.
      </p>
    </section>
  );
}
