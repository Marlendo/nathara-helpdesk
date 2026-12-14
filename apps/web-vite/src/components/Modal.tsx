import { useEffect, type ReactNode } from "react";

/**
 * Fallback `@modal` (SA-0010 §6.4): parallel/intercepting route Next tidak
 * punya padanan TanStack — modal dibuka sebagai state client di atas daftar,
 * URL kanonis tetap /app/tickets (deep-link /new tetap halaman penuh).
 * Visual mengikuti `.surface-portal` Next lama lewat token di `styles.css`.
 *
 * Addendum 0017: `tone="dang"` dipakai konfirmasi destruktif (hapus/cabut).
 */
export function Modal({
  title,
  onClose,
  children,
  tone,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  tone?: "dang";
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="nh-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className={`nh-modal${tone === "dang" ? " nh-tone-dang" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="nh-modal-close" onClick={onClose} aria-label="Tutup">×</button>
        <h2>{title}</h2>
        <div className="nh-modal-body">{children}</div>
      </div>
    </div>
  );
}
