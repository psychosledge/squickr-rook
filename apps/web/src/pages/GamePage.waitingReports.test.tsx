import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ReactElement } from "react";
import { store, tableSnapshot } from "@/store/gameStore.pause.fixtures";
import { sampleReport } from "@/store/misplayReport.fixtures";
import { useMisplayReportStore } from "@/store/misplayReportStore";
import { setUpSavedReports } from "@/store/savedMisplayReports.fixtures";
import type { OverlayKind } from "@/store/gameStore.types";
import GameOverScreen from "@/components/GameOverScreen/GameOverScreen";
import HandResultOverlay from "@/components/HandResultOverlay/HandResultOverlay";
import { forgetState, startRender } from "@/utils/reactState.fixtures";
import { collectRenderedTree } from "@/utils/reactTree.fixtures";
import GamePage from "./GamePage";
import { pathOf, setUpGamePage, showTable } from "./GamePage.fixtures";

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  const { useStateStub } = await import("@/utils/reactState.fixtures");
  return { ...actual, useState: useStateStub, useEffect: () => {} };
});

vi.mock("react-router", () => ({
  useNavigate: () => () => {},
  useLocation: () => ({ key: "first" }),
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

setUpGamePage();
setUpSavedReports();
beforeEach(forgetState);

function saveReports(count: number) {
  for (let i = 0; i < count; i++) {
    useMisplayReportStore.getState().add({ gameId: "earlier game", report: sampleReport() });
  }
}

function renderPage() {
  startRender();
  const { elements, strings } = collectRenderedTree(GamePage());
  const propsOf = (el: ReactElement) => el.props as Record<string, unknown>;
  return {
    strings,
    listIsOpen: elements.some((el) => propsOf(el).role === "dialog" && propsOf(el)["aria-label"] === "Waiting reports"),
    press: (label: string) => {
      const button = elements.find((el) => el.type === "button" && propsOf(el).children === label);
      expect(button, label).toBeDefined();
      (propsOf(button!).onClick as () => void)();
    },
  };
}

function pathNow(component: unknown) {
  startRender();
  return pathOf(GamePage(), component);
}

const waitingLines = () => renderPage().strings.filter((line) => /waiting/i.test(line));

describe.each([
  { overlay: "hand-result" as const, component: HandResultOverlay, screenText: "Next Hand", settings: [true, false] },
  { overlay: "game-over" as const, component: GameOverScreen, screenText: "Play Again", settings: [false] },
])("waiting reports on the offline $overlay screen", ({ overlay, component, screenText, settings }) => {
  it("shows nothing when none are waiting", () => {
    showTable(overlay);

    expect(renderPage().strings).toContain(screenText);
    expect(waitingLines()).toEqual([]);
  });

  it.each(settings)("shows the count with the setting on: %s", (settingOn) => {
    showTable(overlay, settingOn);
    saveReports(2);

    expect(waitingLines()).toEqual(["2 misplay reports waiting"]);
  });

  it("opens and closes the list with the screen still mounted and the game unchanged", () => {
    showTable(overlay);
    saveReports(1);
    const before = { path: pathNow(component), table: tableSnapshot() };
    expect(before.path).toBeDefined();
    expect(renderPage().listIsOpen).toBe(false);

    renderPage().press("1 misplay report waiting");

    expect(renderPage().listIsOpen).toBe(true);
    expect({ path: pathNow(component), table: tableSnapshot() }).toEqual(before);
    expect(vi.getTimerCount()).toBe(0);

    renderPage().press("Close");

    expect(renderPage().listIsOpen).toBe(false);
    expect({ path: pathNow(component), table: tableSnapshot() }).toEqual(before);
    expect(store().overlay).toBe(overlay);
  });
});

it.each<OverlayKind>(["none", "bidding", "nest", "trump"])(
  "doesn't show waiting reports during play, when overlay is %s",
  (overlay) => {
    showTable(overlay);
    saveReports(1);

    expect(waitingLines()).toEqual([]);
  },
);
