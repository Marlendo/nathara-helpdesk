/**
 * portal handoff DINONAKTIFKAN fase-1 (diganti SSO).
 *
 * Fail-closed 410: endpoint lama auth lokal/portal-link dimatikan total.
 * Satu-satunya jalan masuk = SSO Supabase prod.
 */
export async function GET() {
  return Response.json(
    { error: { code: "gone", message: "portal handoff DINONAKTIFKAN fase-1 (diganti SSO)." } },
    { status: 410 },
  );
}
