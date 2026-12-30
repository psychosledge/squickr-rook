import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { formatMisplayReport } from "@rook/engine";
import {
  BROKEN_STORAGE,
  installStorage,
  installWorkingStorage,
  restoreStorage,
  throws,
} from "@/utils/storage.fixtures";
import { sampleReport } from "./misplayReport.fixtures";

const PREFIX = "rookMisplayReport:";
const report = sampleReport("P2 threw away a trump");

async function openApp() {
  vi.resetModules();
  const { useMisplayReportStore } = await import("./misplayReportStore");
  return useMisplayReportStore.getState;
}

const storedEntry = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({ savedAt: 1000, gameId: "game", text: formatMisplayReport(report), ...overrides });

beforeEach(() => {
  vi.useFakeTimers({ now: 1000 });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  restoreStorage();
});

describe("adding and removing reports", () => {
  it("stores one entry with its time, game and text, and lists it", async () => {
    const values = installWorkingStorage();
    const reports = await openApp();

    expect(reports().add({ gameId: "game", report })).toBe(true);

    expect(reports().saved).toEqual([{ id: expect.any(String), savedAt: 1000, gameId: "game", report }]);
    expect([...values]).toEqual([[`${PREFIX}${reports().saved[0]!.id}`, storedEntry()]]);
  });

  it("keeps each report under its own identifier, oldest first", async () => {
    installWorkingStorage({ [`${PREFIX}late`]: storedEntry({ savedAt: 3000 }) });
    const reports = await openApp();

    reports().add({ gameId: "game", report });
    vi.setSystemTime(2000);
    reports().add({ gameId: "game", report });

    expect(reports().saved.map((r) => r.savedAt)).toEqual([1000, 2000, 3000]);
    expect(new Set(reports().saved.map((r) => r.id)).size).toBe(3);
  });

  it("removes only the report with that identifier", async () => {
    const values = installWorkingStorage({ [`${PREFIX}a`]: storedEntry(), [`${PREFIX}b`]: storedEntry() });
    const reports = await openApp();

    expect(reports().remove("a")).toBe(true);

    expect(reports().saved.map((r) => r.id)).toEqual(["b"]);
    expect([...values.keys()]).toEqual([`${PREFIX}b`]);
  });

  it("still lists the reports after the app is closed and reopened", async () => {
    installWorkingStorage();
    const firstRun = await openApp();
    firstRun().add({ gameId: "game", report });

    const secondRun = await openApp();

    expect(secondRun).not.toBe(firstRun);
    expect(secondRun().saved).toHaveLength(1);
    expect(secondRun().saved).toEqual(firstRun().saved);
  });
});

describe("storage that refuses", () => {
  it("reports a refused write, leaves earlier reports alone, and stores a retry once", async () => {
    const values = installWorkingStorage({ [`${PREFIX}earlier`]: storedEntry(), [`${PREFIX}bad`]: "{" });
    const reports = await openApp();
    const before = reports();
    const storedBefore = [...values];
    const refusal = vi.spyOn(localStorage, "setItem").mockImplementation(throws);

    expect(reports().add({ gameId: "game", report })).toBe(false);

    expect(reports().saved).toBe(before.saved);
    expect(reports().saved).toHaveLength(1);
    expect(reports().unreadableIds).toBe(before.unreadableIds);
    expect([...values]).toEqual(storedBefore);

    refusal.mockRestore();
    expect(reports().add({ gameId: "game", report })).toBe(true);
    expect(reports().saved).toHaveLength(2);
  });

  it("keeps the report when a removal is refused", async () => {
    installWorkingStorage({ [`${PREFIX}a`]: storedEntry() });
    const reports = await openApp();
    vi.spyOn(localStorage, "removeItem").mockImplementation(throws);

    expect(reports().remove("a")).toBe(false);

    expect(reports().saved.map((r) => r.id)).toEqual(["a"]);
  });

  it.each(BROKEN_STORAGE)("loads an empty list and refuses changes when storage $name", async ({ descriptor }) => {
    installStorage(descriptor);

    const reports = await openApp();

    expect(reports().saved).toEqual([]);
    expect(reports().unreadableIds).toEqual([]);
    expect(reports().add({ gameId: "game", report })).toBe(false);
    expect(reports().remove("a")).toBe(false);
  });
});

describe("unreadable entries", () => {
  const damagedText = formatMisplayReport(report).replace("Dealer: N", "Dealer: E");

  it.each([
    { name: "bad JSON", value: "{" },
    { name: "JSON that isn't an entry", value: "null" },
    { name: "a missing game", value: storedEntry({ gameId: undefined }) },
    { name: "a mistyped game", value: storedEntry({ gameId: 7 }) },
    { name: "a mistyped time", value: storedEntry({ savedAt: "1000" }) },
    { name: "an endless time", value: storedEntry().replace("1000", "1e999") },
    { name: "missing text", value: storedEntry({ text: undefined }) },
    { name: "damaged text", value: storedEntry({ text: damagedText }) },
  ])("$name is listed apart, hides nothing, and survives a later save and removal", async ({ value }) => {
    const values = installWorkingStorage({ [`${PREFIX}bad`]: value, [`${PREFIX}good`]: storedEntry() });

    const reports = await openApp();

    expect(reports().saved.map((r) => r.id)).toEqual(["good"]);
    expect(reports().unreadableIds).toEqual(["bad"]);

    reports().add({ gameId: "game", report });
    reports().remove("good");

    expect(reports().saved).toHaveLength(1);
    expect(reports().unreadableIds).toEqual(["bad"]);
    expect(values.get(`${PREFIX}bad`)).toBe(value);
  });

  it("can be removed by identifier", async () => {
    const values = installWorkingStorage({ [`${PREFIX}bad`]: "{" });
    const reports = await openApp();
    expect(reports().unreadableIds).toEqual(["bad"]);

    expect(reports().remove("bad")).toBe(true);

    expect(reports().unreadableIds).toEqual([]);
    expect(values.size).toBe(0);
  });
});

describe("other stored keys", () => {
  it("are never listed, and an add and a remove leave them unchanged", async () => {
    const others = { rookReportMisplays: "on", rookDisplayName: "Ann" };
    const values = installWorkingStorage(others);
    const reports = await openApp();
    expect(reports().saved).toEqual([]);
    expect(reports().unreadableIds).toEqual([]);

    expect(reports().add({ gameId: "game", report })).toBe(true);
    expect(reports().unreadableIds).toEqual([]);
    expect(reports().remove(reports().saved[0]!.id)).toBe(true);

    expect(Object.fromEntries(values)).toEqual(others);
  });
});
