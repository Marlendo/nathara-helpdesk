/**
 * mobile SSO handover DINONAKTIFKAN fase-1.
 *
 * Fail-closed 410: endpoint lama auth lokal/portal-link dimatikan total.
 * Satu-satunya jalan masuk = SSO Supabase prod.
 */
export async function GET() {
  return Response.json(
    { error: { code: "gone", message: "mobile SSO handover DINONAKTIFKAN fase-1." } },
    { status: 410 },
  );
}
