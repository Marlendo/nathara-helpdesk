import { NextResponse, type NextRequest } from "next/server";
import { apiAgent, isManager } from "@/lib/session";
import { apiError } from "@/lib/api";
import { searchAll } from "@/lib/directory";

export async function GET(request: NextRequest) {
  const current = await apiAgent();
  if (!current) return apiError(401, "unauthorized", "Sign in to search.");

  const q = (request.nextUrl.searchParams.get("q") ?? "").trim();
  if (q.length < 2) {
    return NextResponse.json({ tickets: [], contacts: [], organizations: [] });
  }
  // Drafts only surface to whoever can open them: the ⌘K palette is served to
  // every role, so the boundary belongs here, not in the component.
  return NextResponse.json(
    await searchAll(current.tenant.id, q, isManager(current.agent.role)),
  );
}
