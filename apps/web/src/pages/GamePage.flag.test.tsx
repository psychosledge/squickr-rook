import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { useGameStore } from "@/store/gameStore";
import { DELAY, store } from "@/store/gameStore.pause.fixtures";
import type { OverlayKind } from "@/store/gameStore.types";
import { playUntil, startExpertGame } from "@/store/misplayReport.fixtures";
import { useMisplayReportStore } from "@/store/misplayReportStore";
import { createEffectRunner } from "@/utils/reactEffects.fixtures";
import type { RecordedEffect } from "@/utils/reactEffects.fixtures";
import { installWorkingStorage, restoreStorage } from "@/utils/storage.fixtures";
import BiddingOverlay from "@/components/BiddingOverlay/BiddingOverlay";
import NestOverlay from "@/components/NestOverlay/NestOverlay";
import TrumpPicker from "@/components/TrumpPicker/TrumpPicker";
import HandResultOverlay from "@/components/HandResultOverlay/HandResultOverlay";
import ReportMisplayOverlay from "@/components/ReportMisplayOverlay/ReportMisplayOverlay";
import type { ReportMisplayOverlayProps } from "@/components/ReportMisplayOverlay/ReportMisplayOverlay";
import GamePage from "./GamePage";
import { elementsOf, pathOf, propsOf, setUpGamePage, showTable } from "./GamePage.fixtures";

const fake = vi.hoisted(() => ({
  locationKey: "first",
  effects: [] as unknown[],
  navigate: () => {},
}));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useState: <T,>(initial: T) => [initial, () => {}],
    useEffect: (run: () => void, deps?: readonly unknown[]) => {
      fake.effects.push({ run, deps });
    },
  };
});

vi.mock("react-router", () => ({
  useNavigate: () => fake.navigate,
  useLocation: () => ({ key: fake.locationKey }),
}));

vi.mock("@/store/gameStore", async (importOriginal) => {
  const { useGameStore: real } = await importOriginal<typeof import("@/store/gameStore")>();
  const readWithoutSubscribing = (selector: (s: unknown) => unknown) => selector(real.getState());
  return { useGameStore: Object.assign(readWithoutSubscribing, real) };
});

vi.mock("./GamePage.module.css", () => ({
  default: { page: "page", flagButton: "flagButton", flagButtonCorner: "flagButtonCorner" },
}));

function mountPage() {
  const effects = createEffectRunner();

  function render() {
    fake.effects = [];
    const output = GamePage();
    effects.commit(fake.effects as RecordedEffect[]);
    return output;
  }

  render();
  return { render, unmount: effects.unmount };
}

const findFlagButton = (output: ReactNode) =>
  elementsOf(output).find(
    (el) => el.type === "button" && (el.props as Record<string, unknown>)["aria-label"] === "Report misplay",
  );

setUpGamePage();

beforeEach(() => {
  fake.locationKey = "first";
});

describe("GamePage flag button", () => {
  const TABLE_OVERLAYS: OverlayKind[] = ["none", "bidding", "nest", "trump", "hand-result"];

  it.each(TABLE_OVERLAYS)("shows with the setting on when overlay is %s", (overlay) => {
    showTable(overlay);

    const button = findFlagButton(GamePage());

    expect(button && (button.props as Record<string, unknown>).children).toBe("🚩");
  });

  it.each([...TABLE_OVERLAYS, "game-over" as const])(
    "never shows with the setting off when overlay is %s",
    (overlay) => {
      showTable(overlay, false);

      expect(findFlagButton(GamePage())).toBeUndefined();
    },
  );

  it("doesn't show on the game over screen", () => {
    showTable("game-over");

    expect(findFlagButton(GamePage())).toBeUndefined();
  });

  it("opens the flag screen and hides until Cancel", () => {
    showTable("none");
    const button = findFlagButton(GamePage());
    expect(button).toBeDefined();

    (button!.props as { onClick: () => void }).onClick();

    const paused = GamePage();
    const screens = elementsOf(paused).filter((el) => el.type === ReportMisplayOverlay);
    expect(screens).toHaveLength(1);
    expect(findFlagButton(paused)).toBeUndefined();

    (screens[0]!.props as { onClose: () => void }).onClose();

    const resumed = GamePage();
    expect(elementsOf(resumed).some((el) => el.type === ReportMisplayOverlay)).toBe(false);
    expect(findFlagButton(resumed)).toBeDefined();
  });
});

describe("GamePage flag button placement", () => {
  const ABOVE_HAND = "flagButton";
  const BOTTOM_CORNER = "flagButton flagButtonCorner";

  it.each([
    { overlay: "none", historyModalOpen: false, placement: ABOVE_HAND },
    { overlay: "bidding", historyModalOpen: false, placement: ABOVE_HAND },
    { overlay: "nest", historyModalOpen: false, placement: ABOVE_HAND },
    { overlay: "trump", historyModalOpen: false, placement: ABOVE_HAND },
    { overlay: "hand-result", historyModalOpen: false, placement: BOTTOM_CORNER },
    { overlay: "none", historyModalOpen: true, placement: BOTTOM_CORNER },
    { overlay: "bidding", historyModalOpen: true, placement: BOTTOM_CORNER },
    { overlay: "trump", historyModalOpen: true, placement: BOTTOM_CORNER },
  ] as const)(
    "is $placement when overlay is $overlay and history open is $historyModalOpen",
    ({ overlay, historyModalOpen, placement }) => {
      showTable(overlay);
      useGameStore.setState({ historyModalOpen });

      const button = findFlagButton(GamePage());

      expect(button && (button.props as Record<string, unknown>).className).toBe(placement);
    },
  );
});

describe("GamePage under the flag screen", () => {
  it.each([
    { overlay: "bidding" as const, component: BiddingOverlay },
    { overlay: "nest" as const, component: NestOverlay },
    { overlay: "trump" as const, component: TrumpPicker },
    { overlay: "hand-result" as const, component: HandResultOverlay },
  ])("keeps the $overlay overlay mounted", ({ overlay, component }) => {
    showTable(overlay);
    const before = pathOf(GamePage(), component);
    expect(before).toBeDefined();

    store().openFlagScreen();
    const paused = GamePage();

    expect(elementsOf(paused).some((el) => el.type === ReportMisplayOverlay)).toBe(true);
    expect(pathOf(paused, component)).toBe(before);

    store().closeFlagScreen();
    expect(pathOf(GamePage(), component)).toBe(before);
  });
});

describe("GamePage flag screen", () => {
  const flagScreenProps = () => propsOf(GamePage(), ReportMisplayOverlay) as ReportMisplayOverlayProps;

  beforeEach(() => {
    installWorkingStorage();
    useMisplayReportStore.setState({ saved: [], unreadableIds: [] });
    vi.stubGlobal("__APP_VERSION__", "9.8.7");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    restoreStorage();
  });

  it("saves the offered play to the phone and passes the outcome back", () => {
    startExpertGame(1);
    playUntil(() => store().gameState!.currentTrick.some(({ seat }) => seat !== "N"));
    store().openFlagScreen();
    const { plays, saveStatus, onSave } = flagScreenProps();
    expect(saveStatus).toBe("idle");

    onSave(plays.current[0]!, "why?");

    const { saved } = useMisplayReportStore.getState();
    expect(saved).toHaveLength(1);
    expect(saved[0]!.report).toMatchObject({ flagged: plays.current[0], note: "why?" });
    expect(flagScreenProps().saveStatus).toBe("saved");
  });

  it.each(["pass", "highest"] as const)(
    "is given only cards already played, through whole hands where the player bids %s",
    (playerBid) => {
      startExpertGame(4);
      const bidders = new Set<string>();
      let mostShown = 0;

      playUntil(() => {
        const { eventLog, gameState } = store();
        const { handNumber, bidder } = gameState!;
        const played = eventLog.flatMap((e) =>
          e.type === "CardPlayed" && e.handNumber === handNumber ? [e.cardId] : [],
        );
        store().openFlagScreen();
        if (!store().flagScreenOpen) return true;
        const shown = JSON.stringify(flagScreenProps()).match(/\b(?:ROOK|[BRGY]\d+)\b/g) ?? [];
        store().closeFlagScreen();

        expect(played).toEqual(expect.arrayContaining(shown));
        if (bidder) bidders.add(bidder);
        mostShown = Math.max(mostShown, shown.length);
        return handNumber === 2;
      }, playerBid);

      expect(mostShown).toBe(6);
      expect(bidders.has("N")).toBe(playerBid === "highest");
    },
  );
});

describe("GamePage leaving a paused table", () => {
  function pauseOnBotTurn() {
    showTable("bidding");
    store()._scheduleNextTurn();
    const page = mountPage();
    store().openFlagScreen();
    page.render();
    expect(store().flagScreenOpen).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    return page;
  }

  it("closes the flag screen and restarts the bot when the history entry changes", () => {
    const page = pauseOnBotTurn();

    fake.locationKey = "second";
    page.render();

    expect(store().flagScreenOpen).toBe(false);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(DELAY - 1);
    expect(store().eventLog).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(store().eventLog).toHaveLength(1);
  });

  it("closes the flag screen on unmount, and the bot acts once with no page mounted", () => {
    const page = pauseOnBotTurn();

    page.unmount();

    expect(store().flagScreenOpen).toBe(false);
    vi.advanceTimersByTime(DELAY - 1);
    expect(store().eventLog).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(store().eventLog).toHaveLength(1);
    expect(store().eventLog[0]).toMatchObject({ seat: "E" });
  });
});
