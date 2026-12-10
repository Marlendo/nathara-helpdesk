import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { errorResponse, type ErrorStatus } from "./lib/errors";
import { requestContext } from "./middlewares/request";
import { authRoutes } from "./routes/auth";
import { healthRoutes } from "./routes/health";
import { legacyRoutes } from "./routes/legacy";
import { actionRoutes } from "./routes/actions";
import { loaderRoutes } from "./routes/loaders";
import { resourceRoutes } from "./routes/resources";
import { attachmentRoutes } from "./routes/attachments";

export const app = new Hono();

app.onError((err, c) => {
  if (err instanceof HTTPException) {
    return errorResponse(c, err.status as unknown as ErrorStatus, "http_error", err.message);
  }
  // Tidak mencetak body/header/token — hanya label ringkas.
  console.error("[hono-be] internal-error", err instanceof Error ? err.name : "unknown");
  return errorResponse(c, 500, "internal_error", "Kesalahan internal.");
});

app.use("*", requestContext);

app.route("/v1/auth", authRoutes);
app.route("/v1", healthRoutes);
app.route("/v1", loaderRoutes);
app.route("/v1", resourceRoutes);
app.route("/v1", attachmentRoutes);
app.route("/v1/actions", actionRoutes);
app.route("/", legacyRoutes);

app.notFound((c) => errorResponse(c, 404, "not_found", "Tidak ditemukan."));
