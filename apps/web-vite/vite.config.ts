import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Nathara HelpDesk — SPA statis (Vite 7.3.8, plugin-react 5.2.0).
 * Output `dist/` = html + css + js, 0 secret. PKCE/anon key TIDAK pernah masuk
 * bundle: FE hanya memanggil `/v1/*` same-origin.
 */
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: "dist",
    sourcemap: false,
    target: "es2022",
  },
});
