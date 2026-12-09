/**
 * Nathara HelpDesk BE — Hono 5 di runtime Bun.
 * Port (= BE_UPSTREAM http://helpdesk-backend:3000) diset via env PORT.
 */
import { app } from "./app";

const port = Number(process.env.PORT ?? 3000);
const server = Bun.serve({ fetch: app.fetch, port, hostname: "0.0.0.0" });
console.log(`[hono-be] ready on :${server.port}`);
