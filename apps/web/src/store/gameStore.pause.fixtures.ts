import { expect, beforeEach, afterEach, vi } from "vitest";
import { INITIAL_STATE, DEFAULT_RULES, BOT_PRESETS, applyEvent } from "@rook/engine";
import type { CardId, GameEvent, GameState, PlayedCard, Seat } from "@rook/engine";
import { useGameStore } from "./gameStore";
import type { AppStore } from "./gameStore.types";

export const DELAY = DEFAULT_RULES.botDelayMs;
export const LONG_WAIT = 60_000;

export const store = () => useGameStore.getState();

export function eventsSince(count: number): GameEvent[] {
  return store().eventLog.slice(count);
}

export function typesSince(count: number): string[] {
  return eventsSince(count).map((e) => e.type);
}

export function countInLog(type: GameEvent["type"]): number {
  return store().eventLog.filter((e) => e.type === type).length;
}

/** The game, log, overlay, discards and hand score. */
export function tableSnapshot() {
  const { gameState, eventLog, overlay, pendingDiscards, pendingHandScore } = store();
  return { gameState, eventLog, overlay, pendingDiscards, pendingHandScore };
}

export function loadGame(gameState: GameState, extra: Partial<AppStore> = {}) {
  useGameStore.setState({ gameState, ...extra });
}

export function gameStarted(dealer: Seat): GameEvent {
  return {
    type: "GameStarted",
    seed: 42,
    dealer,
    players: [
      { seat: "N", name: "You", kind: "human" },
      { seat: "E", name: "P2", kind: "bot", botProfile: BOT_PRESETS[3] },
      { seat: "S", name: "P3", kind: "bot", botProfile: BOT_PRESETS[3] },
      { seat: "W", name: "P4", kind: "bot", botProfile: BOT_PRESETS[3] },
    ],
    rules: DEFAULT_RULES,
    timestamp: 1000,
  };
}

export function dealtState(dealer: Seat): GameState {
  return applyEvent(INITIAL_STATE, gameStarted(dealer));
}

export function bidWonBy(winner: Seat): GameState {
  return applyEvent(dealtState("N"), {
    type: "BiddingComplete",
    winner,
    amount: 100,
    forced: false,
    shotMoon: false,
    handNumber: 0,
    timestamp: 1001,
  });
}

export function playingState(overrides: Partial<GameState>): GameState {
  return {
    ...bidWonBy("E"),
    phase: "playing",
    trump: "Black",
    nest: [],
    hands: {
      N: ["R5", "G5"],
      E: ["R6", "G6"],
      S: ["R7", "G7"],
      W: ["R8", "G8"],
    },
    currentTrick: [],
    ...overrides,
  };
}

export const PLAYS: Record<Seat, PlayedCard> = {
  N: { seat: "N", cardId: "R5" },
  E: { seat: "E", cardId: "R6" },
  S: { seat: "S", cardId: "R7" },
  W: { seat: "W", cardId: "R8" },
};

/** Three cards are down and `last` holds the fourth. */
export function trickAwaiting(last: "N" | "W", overrides: Partial<GameState> = {}): GameState {
  const order: Seat[] = last === "W" ? ["N", "E", "S"] : ["E", "S", "W"];
  const hands: Record<Seat, CardId[]> = { N: ["G5"], E: ["G6"], S: ["G7"], W: ["G8"] };
  hands[last] = [PLAYS[last].cardId, ...hands[last]];
  return playingState({
    hands,
    currentTrick: order.map((seat) => PLAYS[seat]),
    activePlayer: last,
    ...overrides,
  });
}

export function finalTrickAwaiting(last: "N" | "W", overrides: Partial<GameState> = {}): GameState {
  return trickAwaiting(last, {
    tricksPlayed: 9,
    hands: { N: [], E: [], S: [], W: [], [last]: [PLAYS[last].cardId] },
    ...overrides,
  });
}

/** Opens the flag screen, waits a long time, and checks nothing moved. */
export function pauseForAWhile() {
  store().openFlagScreen();
  expect(store().flagScreenOpen).toBe(true);
  const before = tableSnapshot();
  vi.advanceTimersByTime(LONG_WAIT);
  expect(tableSnapshot()).toEqual(before);
}

/** Cancels, and checks the table stays still until the full delay has passed. */
export function cancelAndWaitFullDelay() {
  const before = tableSnapshot();
  store().closeFlagScreen();
  expect(store().flagScreenOpen).toBe(false);
  vi.advanceTimersByTime(DELAY - 1);
  expect(tableSnapshot()).toEqual(before);
  vi.advanceTimersByTime(1);
}

/** Gives every test in the calling file fake timers and a table with no game on it. */
export function setUpPausableTable() {
  beforeEach(() => {
    vi.useFakeTimers();
    store().resetGame();
    useGameStore.setState({ flagScreenOpen: false, pendingStep: null });
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
}
