/**
 * SA-HelpDesk 0012 Lapis B — userinfo self. Murni unit: `fetch` di-stub,
 * NOL jaringan, NOL secret asli, TANPA tulis DB.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchUserinfoEmail } from "./flow";
import { SsoJwtError } from "./verify";

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });

let fetchMock: ReturnType<typeof vi.fn>;
let logSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  process.env.SUPABASE_URL = "https://api.nathara.ac.id";
  process.env.SUPABASE_ANON_KEY = "anon-unit-test";
  logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_ANON_KEY;
});

const lastCall = () => {
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  return { url, init, headers: init.headers as Record<string, string> };
};

describe("fetchUserinfoEmail — Lapis B (§4.3)", () => {
  it("200 + email valid → ternormalisasi; satu GET anon + Bearer, cache no-store", async () => {
    fetchMock.mockResolvedValue(ok({ sub: "sub-abc", email: "  User@Example.COM  " }));
    expect(await fetchUserinfoEmail("access-token-unit", "sub-abc")).toBe("user@example.com");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const { url, init, headers } = lastCall();
    expect(url).toBe("https://api.nathara.ac.id/auth/v1/user");
    expect(init.method).toBe("GET");
    expect(init.cache).toBe("no-store");
    // Persis tiga header → tidak ada kunci privileged/ekstra.
    expect(Object.keys(headers).sort()).toEqual(["Authorization", "accept", "apikey"]);
    expect(headers.apikey).toBe("anon-unit-test");
    expect(headers.Authorization).toBe("Bearer access-token-unit");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(logSpy).not.toHaveBeenCalled();
  });

  it("fallback user_metadata.email bila email top-level kosong", async () => {
    fetchMock.mockResolvedValue(
      ok({ sub: "sub-abc", user_metadata: { email: " Meta@EX.com " } }),
    );
    expect(await fetchUserinfoEmail("tok", "sub-abc")).toBe("meta@ex.com");
  });

  it("sub tidak cocok → tolak sub-mismatch (provisioning tidak dipanggil)", async () => {
    fetchMock.mockResolvedValue(ok({ sub: "sub-lain", email: "user@ex.com" }));
    await expect(fetchUserinfoEmail("tok", "sub-abc")).rejects.toBeInstanceOf(SsoJwtError);
    const lines = logSpy.mock.calls.map((c: unknown[]) => String(c[0])).join("\n");
    expect(lines).toContain("label=sub-mismatch");
    expect(lines).not.toContain("sub-lain");
    expect(lines).not.toContain("user@ex.com");
  });

  it("non-200 → '' + satu log userinfo-error (status berkode)", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 401 });
    expect(await fetchUserinfoEmail("tok", "sub-abc")).toBe("");
    expect(logSpy).toHaveBeenCalledTimes(1);
    expect(String(logSpy.mock.calls[0]?.[0])).toContain("reason=userinfo-http");
  });

  it("JSON tanpa email valid → '' + log userinfo-empty", async () => {
    fetchMock.mockResolvedValue(ok({ sub: "sub-abc" }));
    expect(await fetchUserinfoEmail("tok", "sub-abc")).toBe("");
    expect(logSpy).toHaveBeenCalledTimes(1);
    expect(String(logSpy.mock.calls[0]?.[0])).toContain("label=userinfo-empty");
  });

  it("timeout/abort → '' + log userinfo-error, TANPA retry", async () => {
    const abortErr = new Error("aborted");
    abortErr.name = "AbortError";
    fetchMock.mockRejectedValue(abortErr);
    expect(await fetchUserinfoEmail("tok", "sub-abc")).toBe("");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(logSpy.mock.calls[0]?.[0])).toContain("reason=userinfo-timeout");
  });

  it("anon key kosong → '' tanpa satu pun GET", async () => {
    delete process.env.SUPABASE_ANON_KEY;
    expect(await fetchUserinfoEmail("tok", "sub-abc")).toBe("");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
