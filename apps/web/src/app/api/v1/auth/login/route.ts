/**
 * mobile password login DINONAKTIFKAN fase-1 (diganti SSO).
 *
 * Fail-closed 410: endpoint lama auth lokal/portal-link dimatikan total.
 * Satu-satunya jalan masuk = SSO Supabase prod.
 */
export async function POST() {
  return Response.json(
    { error: { code: "gone", message: "mobile password login DINONAKTIFKAN fase-1 (diganti SSO)." } },
    { status: 410 },
  );
}
