/**
 * Deklarasi minimal untuk global `Bun` — TANPA dependency `@types/bun`
 * (dep baru di luar allow-list SA-0010 §10 DILARANG).
 */
declare const Bun: {
  serve(options: {
    fetch: (request: Request) => Response | Promise<Response>;
    port: number;
    hostname?: string;
  }): { hostname: string; port: number; stop: () => void };
};
