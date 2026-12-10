import type { Context } from "hono";

/** Format error seragam SEMUA endpoint: { error: { code, message, details? } }. */
export type ErrorStatus = 400 | 401 | 403 | 404 | 405 | 410 | 429 | 500 | 502 | 503;

export type ErrorBody = {
  error: { code: string; message: string; details?: unknown };
};

export function errorResponse(
  c: Context,
  status: ErrorStatus,
  code: string,
  message: string,
  details?: unknown,
) {
  const body: ErrorBody = { error: { code, message } };
  if (details !== undefined) body.error.details = details;
  return c.json(body, status);
}

/**
 * Jejak error penuh untuk LOG SERVER (bukan response): nama kelas saja
 * menyembunyikan `cause` asli — mis. `Error: Failed query …` dengan cause
 * `PostgresError: invalid input syntax for type uuid: ""` hanya tampil sebagai
 * "Error" di log. `params:` dari Drizzle disensor karena dapat memuat PII
 * (email/tenant); frame stack dan pesan cause tetap utuh.
 */
export function errorTrace(err: unknown, depth = 0): string {
  const stack = err instanceof Error ? (err.stack ?? `${err.name}: ${err.message}`) : String(err);
  const cause = err instanceof Error && err.cause !== undefined && depth < 3
    ? `\nCAUSE: ${errorTrace(err.cause, depth + 1)}`
    : "";
  return `${stack}${cause}`.replace(/\nparams:[\s\S]*?(?=\n\s*at |\nCAUSE:|$)/g, "\nparams: [redacted]");
}
