import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { useGameStore } from "./gameStore";
import { INITIAL_STATE, DEFAULT_RULES, BOT_PRESETS, applyEvent } from "@rook/engine";
import type { GameCommand, GameEvent } from "@rook/engine";

const bot = vi.hoisted(() => ({ command: null as unknown }));

vi.mock("@rook/engine", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@rook/engine")>();
  const botChooseCommand: typeof actual.botChooseCommand = (...args) =>
    (bot.command as GameCommand | null) ?? actual.botChooseCommand(...args);
  return { ...actual, botChooseCommand };
});

function resetStore() {
  useGameStore.setState({
    gameState: null,
    eventLog: [],
    overlay: "none",
    pendingDiscards: [],
    pendingHandScore: null,
    botTimeoutId: null,
    botDifficulties: { E: 3, S: 3, W: 3 },
    announcement: null,
    gameOverReason: null,
    _devOnHandStart: undefined,
    _devOnHandComplete: undefined,
    _devOnBidEvent: undefined,
    _devOnBotDecision: undefined,
  });
}

const GAME_STARTED_EVENT: GameEvent = {
  type: "GameStarted",
  seed: 42,
  dealer: "N",
  players: [
    { seat: "N", name: "You",  kind: "human" },
    { seat: "E", name: "P2", kind: "bot", botProfile: BOT_PRESETS[3] },
    { seat: "S", name: "P3", kind: "bot", botProfile: BOT_PRESETS[3] },
    { seat: "W", name: "P4", kind: "bot", botProfile: BOT_PRESETS[3] },
  ],
  rules: DEFAULT_RULES,
  timestamp: 1000,
};

const HAND_STARTED_EVENT: GameEvent = {
  type: "HandStarted",
  handNumber: 1,
  dealer: "E",
  timestamp: 5000,
};

describe("gameStore _applyEvents — _devOnHandStart callback", () => {
  beforeEach(() => {
    resetStore();
  });

  it("fires _devOnHandStart when a HandStarted event is processed", () => {
    // Arrange: pre-seed a game state so HandStarted can be applied
    const stateAfterGame = applyEvent(INITIAL_STATE, GAME_STARTED_EVENT);
    useGameStore.setState({ gameState: stateAfterGame });

    const callback = vi.fn();
    useGameStore.setState({ _devOnHandStart: callback });

    // Act
    useGameStore.getState()._applyEvents([HAND_STARTED_EVENT]);

    // Assert
    expect(callback).toHaveBeenCalledOnce();
    expect(callback).toHaveBeenCalledWith(
      HAND_STARTED_EVENT.timestamp,
      expect.objectContaining({ phase: "bidding" }),
    );
  });

  it("fires _devOnHandStart when a GameStarted event is processed (Hand 0 regression)", () => {
    // Arrange: the very first event of a game is GameStarted — there is NO
    // preceding HandStarted for hand 0, so _devOnHandStart must fire here too.
    const callback = vi.fn();
    useGameStore.setState({ _devOnHandStart: callback });

    // Act: process the GameStarted event through _applyEvents, simulating
    // the event being processed by the store.
    useGameStore.getState()._applyEvents([GAME_STARTED_EVENT]);

    // Assert: the callback should have been called exactly once, with the
    // timestamp from the GameStarted event and the resulting GameState.
    expect(callback).toHaveBeenCalledOnce();
    expect(callback).toHaveBeenCalledWith(
      GAME_STARTED_EVENT.timestamp,
      expect.objectContaining({ phase: "bidding" }),
    );
  });

  it("does not fire _devOnHandStart when _devOnHandStart is undefined", () => {
    // Sanity check: no error is thrown when the callback is not registered.
    useGameStore.setState({ _devOnHandStart: undefined });
    expect(() => {
      useGameStore.getState()._applyEvents([GAME_STARTED_EVENT]);
    }).not.toThrow();
  });

  it("fires _devOnHandStart when startGame() is called (production path)", () => {
    // Arrange: register the callback before starting a game.
    // This is the real production path — startGame() must route through
    // _applyEvents so the callback fires for Hand 0.
    const callback = vi.fn();
    useGameStore.setState({ _devOnHandStart: callback });

    // Act
    useGameStore.getState().startGame({ E: 3, S: 3, W: 3 });

    // Assert: callback fired exactly once with (timestamp: number, gameState)
    expect(callback).toHaveBeenCalledOnce();
    const [timestamp, gameState] = callback.mock.calls[0]!;
    expect(typeof timestamp).toBe("number");
    expect(gameState).toMatchObject({ phase: "bidding" });
  });
});

describe("gameStore human bids — _devOnBidEvent callback", () => {
  const BIDS = [
    { action: "place", amount: 105, logged: "BidPlaced", bid: () => useGameStore.getState().humanPlaceBid(105) },
    { action: "pass", amount: null, logged: "BidPassed", bid: () => useGameStore.getState().humanPassBid() },
    { action: "moon", amount: null, logged: "MoonDeclared", bid: () => useGameStore.getState().humanShootMoon() },
  ];

  beforeEach(() => {
    vi.useFakeTimers();
    resetStore();
    const dealt = applyEvent(INITIAL_STATE, { ...GAME_STARTED_EVENT, dealer: "W" });
    useGameStore.setState({ gameState: { ...dealt, currentBid: 100 } });
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each(BIDS)("reports a $action once, before the bid is applied", ({ action, amount, logged, bid }) => {
    const eventsAlreadyApplied: number[] = [];
    const callback = vi.fn(() => {
      eventsAlreadyApplied.push(useGameStore.getState().eventLog.length);
    });
    useGameStore.setState({ _devOnBidEvent: callback });

    bid();

    expect(callback).toHaveBeenCalledExactlyOnceWith({
      seat: "N",
      isHuman: true,
      action,
      amount,
      standingBid: 100,
      round: 1,
      annotation: null,
    });
    expect(eventsAlreadyApplied).toEqual([0]);
    expect(useGameStore.getState().eventLog[0]).toMatchObject({ type: logged, seat: "N" });
  });

  it("reports nothing and warns when the bid is illegal", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const callback = vi.fn();
    useGameStore.setState({ _devOnBidEvent: callback });

    useGameStore.getState().humanPlaceBid(100);

    expect(callback).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledExactlyOnceWith("Illegal PlaceBid:", expect.any(String));
    expect(useGameStore.getState().eventLog).toEqual([]);
  });
});

describe("gameStore bot bids — _devOnBidEvent callback", () => {
  const BIDS: { action: string; amount: number | null; command: GameCommand }[] = [
    { action: "place", amount: 105, command: { type: "PlaceBid", seat: "E", amount: 105 } },
    { action: "pass", amount: null, command: { type: "PassBid", seat: "E" } },
    { action: "moon", amount: null, command: { type: "ShootMoon", seat: "E" } },
  ];

  beforeEach(() => {
    vi.useFakeTimers();
    resetStore();
    const dealt = applyEvent(INITIAL_STATE, GAME_STARTED_EVENT);
    useGameStore.setState({ gameState: { ...dealt, currentBid: 100 } });
  });

  afterEach(() => {
    bot.command = null;
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it.each(BIDS)("reports the bot's $action with amount $amount", ({ action, amount, command }) => {
    bot.command = command;
    const callback = vi.fn();
    useGameStore.setState({ _devOnBidEvent: callback });

    useGameStore.getState()._dispatchBotTurn();

    expect(callback).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ seat: "E", isHuman: false, action, amount, standingBid: 100 }),
    );
  });
});
