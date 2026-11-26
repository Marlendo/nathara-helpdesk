"use client";

/**
 * Lupa password — DINONAKTIFKAN (password Better Auth dimatikan, diganti SSO).
 * Halaman mengarahkan ke login SSO; tidak ada email reset yang dikirim.
 */
import { useT } from "@/i18n/client";

export function ForgotForm() {
  const t = useT();
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[13px]" style={{ color: "var(--ink-2)" }}>
        {t("app.forgot.disabled")}
      </p>
      <a href="/login" className="ohd-link text-center text-[13px]">
        {t("app.forgot.back")}
      </a>
    </div>
  );
}
