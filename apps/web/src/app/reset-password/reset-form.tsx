"use client";

/**
 * Reset password — DINONAKTIFKAN (password Better Auth dimatikan, diganti SSO).
 * Halaman mengarahkan ke login SSO; token reset tidak diproses.
 */
import { useT } from "@/i18n/client";

export function ResetForm({ token }: { token: string }) {
  const t = useT();
  void token;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[13px]" style={{ color: "var(--ink-2)" }}>
        {t("app.reset.disabled")}
      </p>
      <a href="/login" className="ohd-link text-center text-[13px]">
        {t("app.forgot.back")}
      </a>
    </div>
  );
}
