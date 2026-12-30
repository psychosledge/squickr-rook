import { describe, it, expect, vi, afterEach } from "vitest";
import { readMisplayReportsEnabled, writeMisplayReportsEnabled } from "./misplayReportSetting";
import { BROKEN_STORAGE, installStorage, installWorkingStorage, restoreStorage, throws } from "./storage.fixtures";

const KEY = "rookReportMisplays";

async function loadStore() {
  vi.resetModules();
  const { useGameStore } = await import("@/store/gameStore");
  return useGameStore;
}

afterEach(restoreStorage);

describe("readMisplayReportsEnabled", () => {
  it("is on for the stored value on", () => {
    installWorkingStorage({ [KEY]: "on" });

    expect(readMisplayReportsEnabled()).toBe(true);
  });

  it.each(["off", "ON", "true", "1", ""])("is off for the stored value %j", (value) => {
    installWorkingStorage({ [KEY]: value });

    expect(readMisplayReportsEnabled()).toBe(false);
  });

  it("is off when nothing is stored", () => {
    installWorkingStorage();

    expect(readMisplayReportsEnabled()).toBe(false);
  });

  it.each(BROKEN_STORAGE)("is off when storage $name", ({ descriptor }) => {
    installStorage(descriptor);

    expect(readMisplayReportsEnabled()).toBe(false);
  });
});

describe("writeMisplayReportsEnabled", () => {
  it.each([
    [true, "on"],
    [false, "off"],
  ])("stores %s as %s", (enabled, stored) => {
    const values = installWorkingStorage();

    writeMisplayReportsEnabled(enabled);

    expect(values.get(KEY)).toBe(stored);
  });

  it.each(BROKEN_STORAGE)("doesn't throw when storage $name", ({ descriptor }) => {
    installStorage(descriptor);

    expect(() => writeMisplayReportsEnabled(true)).not.toThrow();
  });
});

describe("the setting in the game store", () => {
  it("is off by default", async () => {
    installWorkingStorage();

    const useGameStore = await loadStore();

    expect(useGameStore.getState().misplayReportsEnabled).toBe(false);
  });

  it("is remembered after the app is closed and reopened", async () => {
    installWorkingStorage();
    const firstRun = await loadStore();
    firstRun.getState().setMisplayReportsEnabled(true);

    const secondRun = await loadStore();
    expect(secondRun.getState().misplayReportsEnabled).toBe(true);
    secondRun.getState().setMisplayReportsEnabled(false);

    const thirdRun = await loadStore();
    expect(thirdRun.getState().misplayReportsEnabled).toBe(false);
  });

  it("still loads and applies until the app closes when storage throws on access", async () => {
    installStorage({ get: throws });

    const useGameStore = await loadStore();
    expect(useGameStore.getState().misplayReportsEnabled).toBe(false);
    useGameStore.getState().setMisplayReportsEnabled(true);

    expect(useGameStore.getState().misplayReportsEnabled).toBe(true);
  });
});
