import { it, expect, vi, beforeEach } from "vitest";
import type { HandScore } from "@rook/engine";
import { dealtState, setUpPausableTable } from "@/store/gameStore.pause.fixtures";
import { sampleReport } from "@/store/misplayReport.fixtures";
import { useMisplayReportStore } from "@/store/misplayReportStore";
import { INITIAL_ONLINE_STATE } from "@/store/onlineGameStore";
import { savedReports, setUpSavedReports } from "@/store/savedMisplayReports.fixtures";
import { forgetState, startRender } from "@/utils/reactState.fixtures";
import { collectRenderedTree } from "@/utils/reactTree.fixtures";
import OnlineGamePage from "./OnlineGamePage";

const fake = vi.hoisted(() => ({ store: {} as Record<string, unknown> }));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  const { useStateStub } = await import("@/utils/reactState.fixtures");
  return { ...actual, useState: useStateStub, useEffect: () => {} };
});

vi.mock("react-router", () => ({
  useParams: () => ({ code: "ABCD" }),
  useNavigate: () => () => {},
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

vi.mock("@/store/onlineGameStore", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/store/onlineGameStore")>();
  return { ...actual, useOnlineGameStore: (selector: (s: unknown) => unknown) => selector(fake.store) };
});

setUpPausableTable();
setUpSavedReports();
beforeEach(forgetState);

it.each([
  { overlay: "hand-result", screenText: "Next Hand" },
  { overlay: "game-over", screenText: "Play Again" },
])("never shows saved reports online when overlay is $overlay", ({ overlay, screenText }) => {
  useMisplayReportStore.getState().add({ gameId: "offline game", report: sampleReport() });
  expect(savedReports()).toHaveLength(1);
  fake.store = {
    ...INITIAL_ONLINE_STATE,
    gameState: { ...dealtState("N"), winner: "NS" },
    overlay,
    mySeat: "N",
    pendingHandScore: { hand: 0, bidder: "N", bidAmount: 100 } as HandScore,
  };
  startRender();

  const { strings } = collectRenderedTree(OnlineGamePage());

  expect(strings).toContain(screenText);
  expect(strings.filter((line) => /misplay|waiting report/i.test(line))).toEqual([]);
});
