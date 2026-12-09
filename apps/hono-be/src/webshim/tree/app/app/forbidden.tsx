/**
 * 403 — akun SSO valid tetapi tanpa akses HelpDesk (guard `admin/HELPDESK`
 * exact-match, default deny). Tanpa detail internal; hubungi admin HelpDesk.
 */
import { getT } from "@/i18n/server";

export default async function Forbidden() {
  const t = await getT();
  return (
    <main className="ohd grid min-h-screen" style={{ placeItems: "center", padding: 40 }}>
      <div className="flex w-full flex-col items-center" style={{ maxWidth: 440, gap: 14 }}>
        <p
          className="font-bold"
          style={{ fontFamily: "var(--font-title)", fontSize: 54, color: "var(--ink-3)" }}
          aria-hidden
        >
          403
        </p>
        <h1
          className="text-center"
          style={{ fontSize: 19, fontWeight: 600, color: "var(--ink)" }}
        >
          {t("app.forbidden.title")}
        </h1>
        <p className="text-center" style={{ fontSize: 13.5, color: "var(--ink-3)" }}>
          {t("app.forbidden.body")}
        </p>
        <div className="flex" style={{ gap: 10, marginTop: 6 }}>
          <a
            href="/login"
            className="rounded-md px-4 font-semibold"
            style={{ color: "var(--on-brand)", height: 38, lineHeight: "38px", fontSize: 13.5, background: "var(--acc)", textDecoration: "none" }}
          >
            {t("app.forbidden.backToLogin")}
          </a>
          <a
            href="/api/auth/logout"
            className="rounded-md px-4 font-semibold"
            style={{ height: 38, lineHeight: "38px", fontSize: 13.5, border: "1px solid var(--line)", color: "var(--ink-2)", textDecoration: "none" }}
          >
            {t("app.shell.signOut")}
          </a>
        </div>
      </div>
    </main>
  );
}
