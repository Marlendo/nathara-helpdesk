/**
 * Regresi /app/desk/requests kosong walau DB berisi (tiket #3 "Access:
 * Wifi", state `provisioning`, pemohon priyaardhana).
 *
 * Root cause: SPECIAL BE `desk/requests` membungkus hasil sebagai
 * `{ data: QueueData }`, lalu handler membungkus lagi menjadi envelope
 * `{ key, data: { data: QueueData } }`. `unwrapResource` hanya membongkar
 * satu lapis → FE membaca `{ data: QueueData }`, `rows`/`counts` selalu
 * `undefined` → daftar kosong + badge tab hilang di SEMUA filter.
 *
 * Tes ini mengunci `normalizeQueueData` + `parseQueueFilter` (cermin BE):
 * baris provisioning harus tampil dari bentuk payload lama maupun baru,
 * counts BE dipertahankan apa adanya (badge benar), dan payload bukan
 * antrean tidak pernah menjadi daftar palsu.
 */
import { describe, expect, it } from "vitest";
import { normalizeQueueData, parseQueueFilter, type QueueData } from "./desk-requests";
import { unwrapResource } from "./api";

/** Baris persis laporan human (id disingkat — bentuknya yang dikunci). */
const ROW_TICKET_3 = {
  id: "f679a108-00b4-4fe8-aa72-642a57c31ef4",
  ticketNumber: 3,
  appName: "Wifi",
  requesterName: "priyaardhana",
  department: null,
  createdAt: "2026-12-16T01:00:00.000Z",
  state: "provisioning",
};

const QUEUE: QueueData = {
  rows: [ROW_TICKET_3],
  counts: { all: 1, approval: 0, provision: 1, closed: 0 },
};

describe("normalizeQueueData — envelope loader desk/requests", () => {
  it("payload langsung QueueData (kontrak BE baru: {key,data:Queue} → unwrap)", () => {
    const body = normalizeQueueData(QUEUE);
    expect(body?.rows).toHaveLength(1);
    expect(body?.rows[0]).toMatchObject({ ticketNumber: 3, appName: "Wifi", state: "provisioning" });
    expect(body?.counts).toEqual({ all: 1, approval: 0, provision: 1, closed: 0 });
  });

  it("envelope penuh baru {key, data: QueueData}", () => {
    const wire = { key: "desk/requests", data: QUEUE };
    const body = normalizeQueueData(wire);
    expect(body?.rows[0]?.requesterName).toBe("priyaardhana");
    expect(body?.counts.provision).toBe(1);
  });

  it("REGRESI envelope ganda lama {key, data:{data:QueueData}} tetap menampilkan baris", () => {
    const wire = { key: "desk/requests", data: { data: QUEUE } };
    // Bukti bug lama: satu unwrapResource menyisakan {data:QueueData} dan
    // rows langsung selalu undefined.
    const once = unwrapResource<QueueData>(wire);
    expect((once as unknown as Record<string, unknown>).rows).toBeUndefined();

    const body = normalizeQueueData(wire);
    expect(body?.rows).toHaveLength(1);
    expect(body?.rows[0]?.id).toBe(ROW_TICKET_3.id);
    expect(body?.counts).toEqual(QUEUE.counts);
  });

  it("hasil satu unwrapResource dari wire lama {data:QueueData} juga dinormalisasi", () => {
    const wire = { key: "desk/requests", data: { data: QUEUE } };
    const body = normalizeQueueData(unwrapResource(wire));
    expect(body?.rows).toHaveLength(1);
    expect(body?.rows[0]?.ticketNumber).toBe(3);
  });

  it("counts dari BE dipertahankan (badge = total tenant, bukan hitungan baris halaman filter)", () => {
    // Filter provision hanya mengembalikan 1 baris tampil, counts BE tetap
    // melaporkan total semua bucket — jangan ditimpa hitungan baris.
    const wire = {
      key: "desk/requests",
      data: { rows: [ROW_TICKET_3], counts: { all: 7, approval: 3, provision: 1, closed: 3 } },
    };
    expect(normalizeQueueData(wire)?.counts).toEqual({ all: 7, approval: 3, provision: 1, closed: 3 });
  });

  it("counts absen → diturunkan dari baris per bucket state", () => {
    const body = normalizeQueueData({
      rows: [
        ROW_TICKET_3,
        { ...ROW_TICKET_3, id: "r2", state: "awaiting_owner" },
        { ...ROW_TICKET_3, id: "r3", state: "active" },
        { ...ROW_TICKET_3, id: "r4", state: "provisioning_failed" },
      ],
    });
    expect(body?.counts).toEqual({ all: 4, approval: 1, provision: 2, closed: 1 });
  });

  it("baris tanpa tiket terbaca tetap tampil (ticketNumber null, label fallback)", () => {
    const body = normalizeQueueData({
      rows: [{ id: "r9", ticketNumber: null, state: "provisioning" }],
      counts: { all: 1, approval: 0, provision: 1, closed: 0 },
    });
    expect(body?.rows).toHaveLength(1);
    expect(body?.rows[0]?.ticketNumber).toBeNull();
    expect(body?.rows[0]?.appName).toBe("Layanan tidak diketahui");
    expect(body?.rows[0]?.requesterName).toBe("Pemohon tidak diketahui");
  });

  it("baris rusak (tanpa id/state) dibuang, baris sah tidak ikut hilang", () => {
    const body = normalizeQueueData({
      rows: [{ appName: "Wifi" }, null, "sampah", ROW_TICKET_3],
      counts: { all: 1, approval: 0, provision: 1, closed: 0 },
    });
    expect(body?.rows).toHaveLength(1);
    expect(body?.rows[0]?.id).toBe(ROW_TICKET_3.id);
  });

  it("payload bukan antrean → null (bukan daftar palsu)", () => {
    expect(normalizeQueueData(null)).toBeNull();
    expect(normalizeQueueData(undefined)).toBeNull();
    expect(normalizeQueueData({ redirect: "/login" })).toBeNull();
    expect(normalizeQueueData({ rows: "bukan-array" })).toBeNull();
    expect(normalizeQueueData([ROW_TICKET_3])).toBeNull();
  });
});

describe("parseQueueFilter — cermin BE (it-data.ts)", () => {
  it.each([
    ["all", "all"],
    ["approval", "approval"],
    ["provision", "provision"],
    ["closed", "closed"],
  ] as const)("filter '%s' → '%s'", (raw, expected) => {
    expect(parseQueueFilter(raw)).toBe(expected);
  });

  it("nilai tak dikenal/kosong → all (provisioning tetap masuk tab Semua)", () => {
    expect(parseQueueFilter("provisioning")).toBe("all");
    expect(parseQueueFilter("")).toBe("all");
    expect(parseQueueFilter(null)).toBe("all");
    expect(parseQueueFilter(undefined)).toBe("all");
    expect(parseQueueFilter("PROVISION")).toBe("all");
  });

  it("array query → elemen pertama", () => {
    expect(parseQueueFilter(["provision", "all"])).toBe("provision");
    expect(parseQueueFilter([])).toBe("all");
  });
});
