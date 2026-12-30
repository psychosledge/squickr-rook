import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { useGameStore } from "@/store/gameStore";
import { dealtState, loadGame } from "@/store/gameStore.pause.fixtures";
import { sampleReport } from "@/store/misplayReport.fixtures";
import { useMisplayReportStore } from "@/store/misplayReportStore";
import { installWorkingStorage, restoreStorage } from "@/utils/storage.fixtures";
import LobbyPage from "./LobbyPage";
import { forgetState, startRender } from "@/utils/reactState.fixtures";
import { collectRenderedTree } from "@/utils/reactTree.fixtures";

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  const { useStateStub } = await import("@/utils/reactState.fixtures");
  return { ...actual, useState: useStateStub, useEffect: () => {} };
});

vi.mock("react-router", () => ({
  useNavigate: () => vi.fn(),
}));

vi.mock("@/store/gameStore", async (importOriginal) => {
  const { useGameStore: real } = await importOriginal<typeof import("@/store/gameStore")>();
  const readWithoutSubscribing = (selector: (s: unknown) => unknown) => selector(real.getState());
  return { useGameStore: Object.assign(readWithoutSubscribing, real) };
});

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

function renderLobby() {
  startRender();
  return collectRenderedTree(LobbyPage());
}

const lobbyLines = () => renderLobby().strings;
const waitingLines = () => lobbyLines().filter((line) => /waiting/i.test(line));

beforeEach(() => {
  vi.stubGlobal("__APP_VERSION__", "9.8.7");
  installWorkingStorage();
  useMisplayReportStore.setState({ saved: [], unreadableIds: [] });
  useGameStore.getState().resetGame();
  forgetState();
});

afterEach(() => {
  vi.unstubAllGlobals();
  restoreStorage();
});

describe("LobbyPage Continue", () => {
  it("doesn't show with no game", () => {
    expect(lobbyLines()).not.toContain("Continue");
  });

  it.each(["none", "bidding", "nest", "trump", "hand-result"] as const)(
    "shows during a game when overlay is %s",
    (overlay) => {
      loadGame(dealtState("N"), { overlay });

      expect(lobbyLines()).toContain("Continue");
    },
  );

  it("shows while the final hand result is still open, and not once the game over screen is reached", () => {
    loadGame({ ...dealtState("N"), phase: "finished", winner: "NS" }, { overlay: "hand-result" });
    expect(lobbyLines()).toContain("Continue");

    useGameStore.getState().acknowledgeHandResult();

    expect(lobbyLines()).not.toContain("Continue");
  });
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

  it("shows nothing when every stored report is unreadable", () => {
    useMisplayReportStore.setState({ unreadableIds: ["bad"] });

    expect(waitingLines()).toEqual([]);
  });

  function press(label: string) {
    const button = renderLobby().elements.find(
      (el) => el.type === "button" && (el.props as Record<string, unknown>).children === label,
    );
    expect(button, label).toBeDefined();
    (button!.props as { onClick: () => void }).onClick();
  }

  const listIsOpen = () =>
    renderLobby().elements.some((el) => (el.props as Record<string, unknown>)["aria-label"] === "Waiting reports");

  it("opens and closes the list from the count, with the setting off", () => {
    useGameStore.setState({ misplayReportsEnabled: false });
    saveReports(1);
    expect(listIsOpen()).toBe(false);

    press("1 misplay report waiting");
    expect(listIsOpen()).toBe(true);

    press("Close");
    expect(listIsOpen()).toBe(false);
  });

  it("holds Send for the hand still in play after the player leaves the table", () => {
    loadGame(dealtState("N"), { gameId: "game", overlay: "bidding" });
    saveReports(1);

    press("1 misplay report waiting");

    expect(lobbyLines()).toContain("Available when this hand ends");
    expect(lobbyLines()).not.toContain("Send");
  });
});
