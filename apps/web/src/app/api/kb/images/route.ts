/**
 * Upload of an article image (drag-and-drop in the editor).
 *
 * Restricted to Owner and Admin, like writing articles. The object is stored under
 * "kb/{tenantId}/…":
 * the key carries the tenant, which lets the public read check that an image
 * really belongs to the workspace of the domain being visited.
 */
import { NextResponse, type NextRequest } from "next/server";
import { apiAgent, isManager } from "@/lib/session";
import { apiError, rejectForeignOrigin } from "@/lib/api";
import { MAX_ATTACHMENT_BYTES, saveKbImage } from "@/lib/storage";

const TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/svg+xml"]);

export async function POST(request: NextRequest) {
  // A-2: mutasi cookie-auth — tolak browser cross-origin; fetch same-origin
  // dan curl (tanpa Origin) tetap lolos.
  const foreign = rejectForeignOrigin(request);
  if (foreign) return foreign;
  const session = await apiAgent();
  if (!session) return apiError(401, "unauthorized", "Sign in to upload article images.");
  // Uploading an image means writing to the knowledge base: same role
  // boundary as the editor that calls this route.
  if (!isManager(session.agent.role)) {
    return apiError(403, "forbidden", "Only owners and admins can upload article images.");
  }

  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return apiError(400, "missing_file", 'Attach an image file as "file".');
  }
  if (!TYPES.has(file.type)) {
    return apiError(415, "unsupported_format", "Unsupported image format. Use PNG, JPEG, GIF, WebP or SVG.");
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return apiError(413, "file_too_large", "This image exceeds the 10 MB limit.");
  }

  const url = await saveKbImage(session.tenant.id, file);
  return NextResponse.json({ url }, { status: 201 });
}
