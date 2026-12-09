import { Link } from "@tanstack/react-router";

/**
 * Copy disamakan dengan Next lama (`app.forbidden.*` di dictionaries/en.ts):
 * satu bahasa (EN) di seluruh halaman error akses, tidak campur ID/EN.
 */
export function ForbiddenPage() {
  return (
    <section className="auth-page">
      <div className="auth-card">
        <p className="eyebrow">Nathara HelpDesk</p>
        <h1>No HelpDesk access</h1>
        <p>
          Your SSO sign-in is valid, but this account has no HelpDesk access — contact the
          HelpDesk admin.
        </p>
        <Link to="/login">Back to sign in</Link>
      </div>
    </section>
  );
}
