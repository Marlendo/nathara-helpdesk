/**
 * SA-0028 + SEC-0028 — guard & kill atomik action organisasi:
 * (1) `organizations/addOrganizationMember` + `removeOrganizationMember`
 *     terdaftar di manifest sebagai `formdata`;
 * (2) BUKAN portal action (guard A1 `requireSso`, bukan P1) — dan modul
 *     memakai `requireAgent()`, BUKAN `requireDeskAgent` (SEC F3);
 * (3) `requireSso` tanpa sesi menolak anon 401 sebelum action jalan;
 * (4) action domain A1 (`addOrgDomain`/`removeOrgDomain`) hilang dari
 *     manifest DAN export modul — rute bridge lama 404. Namespace portal
 *     `help-organization/*` TIDAK disentuh (pin regresi);
 * (5) SEC F1: proyeksi `getOrganization` persis 5 field kontrak SA §3.1
 *     (tanpa `emailDomains`/`customFields`).
 *
 * Registrasi nyata ada di `actions.ts` (export modul → rute bridge), tetapi
 * modul webshim tidak bisa dimuat vitest (alias `@/` khusus runtime Bun),
 * sehingga — seperti `actions-desk-guard.test.ts` — guard yang dipasang
 * bridge dipin terpisah; F1 dipin pada teks sumber proyeksi karena
 * `directory.ts` webshim juga tidak bisa diimpor vitest. Murni unit:
 * NOL DB/JWKS/secret.
 */
import { readFileSync } from "node:fs";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { requireSso, type AuthEnv } from "../middlewares/auth";
import { ACTION_SIGNATURES } from "../webshim/action-manifest";

const ADD_KEY = "organizations/addOrganizationMember";
const REMOVE_KEY = "organizations/removeOrganizationMember";

describe("guard action anggota organisasi (SA-0028)", () => {
  it("manifest: kedua action anggota = formdata", () => {
    expect(ACTION_SIGNATURES[ADD_KEY]).toBe("formdata");
    expect(ACTION_SIGNATURES[REMOVE_KEY]).toBe("formdata");
  });

  it("BUKAN portal action — guard A1, bukan P1", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { PORTAL_ACTIONS } = await import("./actions");
      expect(PORTAL_ACTIONS.has(ADD_KEY)).toBe(false);
      expect(PORTAL_ACTIONS.has(REMOVE_KEY)).toBe(false);
    } finally {
      errSpy.mockRestore();
    }
  });

  it.each([ADD_KEY, REMOVE_KEY])("POST %s tanpa sesi → 401 (guard A1 bridge)", async (key) => {
    const [, name] = key.split("/");
    const app = new Hono<AuthEnv>();
    app.post(`/organizations/${name}`, requireSso, (c) => c.json({ ok: true }));
    const res = await app.request(`/organizations/${name}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "organizationId=x&contactId=y",
    });
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("unauthorized");
  });

  it("kill atomik domain A1: manifest kosong DAN export modul dicabut (rute lama 404)", async () => {
    expect(ACTION_SIGNATURES["organizations/addOrgDomain"]).toBeUndefined();
    expect(ACTION_SIGNATURES["organizations/removeOrgDomain"]).toBeUndefined();

    const actionsSrc = readFileSync(
      new URL("../webshim/tree/app/app/organizations/actions.ts", import.meta.url),
      "utf8",
    );
    expect(actionsSrc).not.toContain("export async function addOrgDomain");
    expect(actionsSrc).not.toContain("export async function removeOrgDomain");
    // SEC F3: guard organisasi adalah requireAgent() — bukan requireDeskAgent()
    // (kata itu boleh disebut di komentar penjelas, tidak boleh dipanggil/diimpor).
    expect(actionsSrc).not.toMatch(/requireDeskAgent\s*\(\)/);
    expect(actionsSrc).not.toMatch(/import[^;]*requireDeskAgent/);
    // Kedua action anggota tetap diekspor (rute bridge hidup dari export).
    expect(actionsSrc).toContain("export async function addOrganizationMember");
    expect(actionsSrc).toContain("export async function removeOrganizationMember");
  });

  it("namespace portal help-organization utuh (tidak ikut terhapus)", () => {
    expect(ACTION_SIGNATURES["help-organization/addOrgDomain"]).toBe("formdata");
    expect(ACTION_SIGNATURES["help-organization/verifyOrgDomain"]).toBe("formdata");
    expect(ACTION_SIGNATURES["help-organization/toggleOrgSharing"]).toBe("none");
  });

  it("SEC F1: getOrganization memproyeksikan persis 5 field kontrak (tanpa emailDomains/customFields)", () => {
    const src = readFileSync(
      new URL("../webshim/tree/lib/directory.ts", import.meta.url),
      "utf8",
    );
    const start = src.indexOf("export async function getOrganization");
    const end = src.indexOf("if (!org) return null", start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const slice = src.slice(start, end);
    const fields = [...slice.matchAll(/(\w+): organizations\.(\w+)/g)].map((m) => m[1]);
    expect(fields).toEqual(["id", "name", "notes", "sharedTickets", "createdAt"]);
    // Bukan `select()` baris penuh, dan tak ada proyeksi domain/custom fields
    // (kata-katanya boleh disebut di komentar migrasi SEC F1).
    expect(slice).not.toContain(".select()\n");
    expect(slice).not.toMatch(/emailDomains: organizations\./);
    expect(slice).not.toMatch(/customFields: organizations\./);
    // Baris daftar juga tidak lagi mengirim emailDomains ke browser.
    expect(src).not.toContain("emailDomains: organizations.emailDomains");
  });
});
