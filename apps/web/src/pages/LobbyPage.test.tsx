import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { sampleReport } from "@/store/misplayReport.fixtures";
import { useMisplayReportStore } from "@/store/misplayReportStore";
import { installWorkingStorage, restoreStorage } from "@/utils/storage.fixtures";
import LobbyPage from "./LobbyPage";
import { collectTree } from "@/utils/reactTree.fixtures";

vi.mock("react-router", () => ({
  useNavigate: () => vi.fn(),
}));

vi.mock("@/store/misplayReportStore", async (importOriginal) => {
  const { useMisplayReportStore: real } = await importOriginal<typeof import("@/store/misplayReportStore")>();
  const readWithoutSubscribing = (selector: (s: unknown) => unknown) => selector(real.getState());
  return { useMisplayReportStore: Object.assign(readWithoutSubscribing, real) };
});

const report = sampleReport();

function saveReports(count: number) {
  for (let i = 0; i < count; i++) {
    expect(useMisplayReportStore.getState().add({ gameId: "game", report })).toBe(true);
  }
}

const lobbyLines = () => collectTree(LobbyPage()).strings;
const waitingLines = () => lobbyLines().filter((line) => /waiting/i.test(line));

beforeEach(() => {
  vi.stubGlobal("__APP_VERSION__", "9.8.7");
  installWorkingStorage();
  useMisplayReportStore.setState({ saved: [], unreadableIds: [] });
});

afterEach(() => {
  vi.unstubAllGlobals();
  restoreStorage();
});

describe("LobbyPage waiting reports", () => {
  it("shows nothing when none are waiting", () => {
    expect(lobbyLines()).toContain("Play Online");
    expect(waitingLines()).toEqual([]);
  });

  it.each([
    { count: 1, line: "1 misplay report waiting" },
    { count: 3, line: "3 misplay reports waiting" },
  ])("shows $line below Play Online", ({ count, line }) => {
    saveReports(count);

    const lines = lobbyLines();

    expect(lines[lines.indexOf("Play Online") + 1]).toBe(line);
  });

  it("still loads with an unreadable report, and leaves it out of the count", () => {
    localStorage.setItem("rookMisplayReport:bad", "{");
    saveReports(1);
    expect(useMisplayReportStore.getState().unreadableIds).toEqual(["bad"]);

    expect(waitingLines()).toEqual(["1 misplay report waiting"]);
  });
});
