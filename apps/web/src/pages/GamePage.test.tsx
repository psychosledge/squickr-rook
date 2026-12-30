import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { INITIAL_STATE, DEFAULT_RULES, BOT_PRESETS, applyEvent } from "@rook/engine";
import type { GameState, HandScore } from "@rook/engine";
import { useGameStore } from "@/store/gameStore";
import type { OverlayKind } from "@/store/gameStore.types";
import BiddingOverlay from "@/components/BiddingOverlay/BiddingOverlay";
import NestOverlay from "@/components/NestOverlay/NestOverlay";
import TrumpPicker from "@/components/TrumpPicker/TrumpPicker";
import HandResultOverlay from "@/components/HandResultOverlay/HandResultOverlay";
import GameOverScreen from "@/components/GameOverScreen/GameOverScreen";
import GameTable from "@/components/GameTable/GameTable";
import LastTrickOverlay from "@/components/LastTrickOverlay/LastTrickOverlay";
import ReportMisplayOverlay from "@/components/ReportMisplayOverlay/ReportMisplayOverlay";
import GamePage, { GameOverlayLayer } from "./GamePage";
import type { GameOverlayLayerProps } from "./GamePage";

type Effect = { run: () => void | (() => void); deps: readonly unknown[] | undefined };

const fake = vi.hoisted(() => ({
  locationKey: "first",
  effects: [] as unknown[],
  navigate: vi.fn(),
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

const DELAY = DEFAULT_RULES.botDelayMs;
const store = () => useGameStore.getState();

function mountPage() {
  let mounted: { deps: Effect["deps"]; cleanup: void | (() => void) }[] = [];

  function render() {
    fake.effects = [];
    const output = GamePage();
    const effects = fake.effects as Effect[];
    const changed = effects.map(({ deps }, i) => {
      const previous = mounted[i]?.deps;
      return !deps || !previous || deps.some((dep, j) => !Object.is(dep, previous[j]));
    });
    mounted.forEach(({ cleanup }, i) => {
      if (changed[i] && cleanup) cleanup();
    });
    mounted = effects.map(({ run, deps }, i) =>
      changed[i] ? { deps, cleanup: run() } : mounted[i]!,
    );
    return output;
  }

  render();
  return {
    render,
    unmount: () => mounted.forEach(({ cleanup }) => cleanup && cleanup()),
  };
}

type Placed = { element: React.ReactElement; path: string };

/** React keeps an element's state while its path holds. */
function placedElements(node: React.ReactNode, parentPath = "", slot = 0): Placed[] {
  if (Array.isArray(node)) return node.flatMap((child, i) => placedElements(child, parentPath, i));
  if (!React.isValidElement<{ children?: React.ReactNode }>(node)) return [];
  const type = typeof node.type === "function" ? node.type.name : String(node.type);
  const path = `${parentPath}/${slot}:${type}:${node.key}`;
  const children = node.type === GameOverlayLayer
    ? GameOverlayLayer(node.props as GameOverlayLayerProps)
    : node.props.children;
  return [{ element: node, path }, ...placedElements(children, path)];
}

const elementsOf = (output: React.ReactNode) => placedElements(output).map(({ element }) => element);

const findFlagButton = (output: React.ReactNode) =>
  elementsOf(output).find(
    (el) => el.type === "button" && (el.props as Record<string, unknown>)["aria-label"] === "Report misplay",
  );

const pathOf = (output: React.ReactNode, component: unknown) =>
  placedElements(output).find(({ element }) => element.type === component)?.path;

function propsOf(output: React.ReactNode, component: unknown): Record<string, unknown> {
  const element = elementsOf(output).find((el) => el.type === component);
  expect(element).toBeDefined();
  return element!.props as Record<string, unknown>;
}

const HAND_SCORE = { hand: 0, bidder: "N", bidAmount: 100 } as HandScore;

function dealtState(): GameState {
  return applyEvent(INITIAL_STATE, {
    type: "GameStarted",
    seed: 42,
    dealer: "N",
    players: [
      { seat: "N", name: "You", kind: "human" },
      { seat: "E", name: "P2", kind: "bot", botProfile: BOT_PRESETS[3] },
      { seat: "S", name: "P3", kind: "bot", botProfile: BOT_PRESETS[3] },
      { seat: "W", name: "P4", kind: "bot", botProfile: BOT_PRESETS[3] },
    ],
    rules: DEFAULT_RULES,
    timestamp: 1000,
  });
}

function showTable(overlay: OverlayKind, misplayReportsEnabled = true) {
  useGameStore.setState({
    gameState: { ...dealtState(), winner: overlay === "game-over" ? "NS" : null },
    overlay,
    misplayReportsEnabled,
    pendingHandScore: overlay === "hand-result" ? HAND_SCORE : null,
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  fake.locationKey = "first";
  fake.navigate.mockClear();
  store().resetGame();
  useGameStore.setState({ misplayReportsEnabled: false, flagScreenOpen: false, pendingStep: null });
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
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

    (screens[0]!.props as { onCancel: () => void }).onCancel();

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

describe("GamePage wiring to its screens", () => {
  function renderLastTrick(onCloseLastTrick = vi.fn()) {
    showTable("none");
    const gameState: GameState = {
      ...store().gameState!,
      completedTricks: [{ plays: [{ seat: "E", cardId: "R6" }], winner: "E", leadColor: "Red" }],
    };
    return GameOverlayLayer({ gameState, showLastTrick: true, onCloseLastTrick, onPlayAgain: vi.fn() });
  }

  it("labels the bots' difficulty on the table", () => {
    showTable("none");

    expect(propsOf(GamePage(), GameTable).difficultyLabels).toEqual({ E: "Normal", S: "Normal", W: "Normal" });
  });

  it("resets the game and goes to the lobby on Play Again", () => {
    showTable("game-over");

    (propsOf(GamePage(), GameOverScreen).onPlayAgain as () => void)();

    expect(store().gameState).toBeNull();
    expect(store().overlay).toBe("none");
    expect(fake.navigate).toHaveBeenCalledExactlyOnceWith("/");
  });

  it("closes the last trick through onCloseLastTrick", () => {
    const onCloseLastTrick = vi.fn();

    (propsOf(renderLastTrick(onCloseLastTrick), LastTrickOverlay).onClose as () => void)();

    expect(onCloseLastTrick).toHaveBeenCalledOnce();
  });

  it("names the seats on the last trick", () => {
    expect(propsOf(renderLastTrick(), LastTrickOverlay).seatNames).toEqual({ N: "You", E: "P2", S: "P3", W: "P4" });
  });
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
