/**
 * Employee portal sign-in — DINONAKTIFKAN FASE-1 (diganti SSO, keputusan susulan PM).
 *
 * Fail-closed 404: portal tidak menjawab halaman anonim yang bocor.
 */
import { notFound } from "next/navigation";

export default async function DeskLoginPage(): Promise<never> {
  notFound();
}
