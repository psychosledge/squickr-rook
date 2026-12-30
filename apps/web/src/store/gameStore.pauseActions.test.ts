import { describe, it, expect, vi } from "vitest";
import { applyEvent, legalCommands } from "@rook/engine";
import type { GameState } from "@rook/engine";
import { registerCheat } from "../devCheat";
import {
  DELAY,
  store,
  eventsSince,
  typesSince,
  countInLog,
  tableSnapshot,
  loadGame,
  dealtState,
  bidWonBy,
  playingState,
  trickAwaiting,
  finalTrickAwaiting,
  pauseForAWhile,
  setUpPausableTable,
} from "./gameStore.pause.fixtures";

setUpPausableTable();

describe("player actions while the flag screen is open", () => {
  const nestTaken = (): GameState => {
    const state = bidWonBy("N");
    return applyEvent(state, {
      type: "NestTaken",
      seat: "N",
      nestCards: [...state.nest],
      handNumber: 0,
      timestamp: 1002,
    });
  };
  const discardable = () => nestTaken().hands.N!.filter((c) => c !== "ROOK").slice(0, 5);

  const cases: { action: string; setUp: () => void; act: () => void }[] = [
    {
      action: "humanPlayCard",
      setUp: () => loadGame(playingState({ activePlayer: "N" })),
      act: () => store().humanPlayCard("R5"),
    },
    {
      action: "humanPlaceBid",
      setUp: () => loadGame(dealtState("W"), { overlay: "bidding" }),
      act: () => store().humanPlaceBid(100),
    },
    {
      action: "humanPassBid",
      setUp: () => loadGame(dealtState("W"), { overlay: "bidding" }),
      act: () => store().humanPassBid(),
    },
    {
      action: "humanShootMoon",
      setUp: () => loadGame(dealtState("W"), { overlay: "bidding" }),
      act: () => store().humanShootMoon(),
    },
    {
      action: "toggleDiscard",
      setUp: () => loadGame(nestTaken(), { overlay: "nest" }),
      act: () => store().toggleDiscard(discardable()[0]!),
    },
    {
      action: "confirmDiscards",
      setUp: () => loadGame(nestTaken(), { overlay: "nest", pendingDiscards: discardable() }),
      act: () => store().confirmDiscards(),
    },
    {
      action: "humanSelectTrump",
      setUp: () => loadGame({ ...nestTaken(), phase: "trump" }, { overlay: "trump" }),
      act: () => store().humanSelectTrump("Red"),
    },
    {
      action: "acknowledgeHandResult",
      setUp: () => {
        loadGame(finalTrickAwaiting("N"));
        store().humanPlayCard("R5");
        vi.advanceTimersByTime(DELAY);
      },
      act: () => store().acknowledgeHandResult(),
    },
  ];

  it.each(cases)("$action does nothing until the screen closes", ({ setUp, act }) => {
    setUp();
    const before = tableSnapshot();

    store().openFlagScreen();
    act();
    expect(tableSnapshot()).toEqual(before);
    expect(vi.getTimerCount()).toBe(0);

    store().closeFlagScreen();
    act();
    expect(tableSnapshot()).not.toEqual(before);
  });

  it("keeps the selected discards", () => {
    const selected = discardable().slice(0, 3);
    loadGame(nestTaken(), { overlay: "nest" });
    selected.forEach((c) => store().toggleDiscard(c));

    pauseForAWhile();
    store().closeFlagScreen();

    expect(store().flagScreenOpen).toBe(false);
    expect(store().pendingDiscards).toEqual(selected);
  });

  it("rejects a card on a full trick during the pause and right after it", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    loadGame(trickAwaiting("W"));
    store()._scheduleNextTurn();
    vi.advanceTimersByTime(DELAY);
    expect(store().gameState?.currentTrick).toHaveLength(4);
    expect(store().gameState?.activePlayer).toBe("N");
    const log = store().eventLog;

    store().openFlagScreen();
    expect(store().flagScreenOpen).toBe(true);
    store().humanPlayCard("G5");
    expect(store().eventLog).toEqual(log);

    store().closeFlagScreen();
    expect(store().flagScreenOpen).toBe(false);
    store().humanPlayCard("G5");
    expect(store().eventLog).toEqual(log);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("the player leading after winning a trick", () => {
  it("accepts the next card once the trick has cleared", () => {
    loadGame(trickAwaiting("N", { hands: { N: ["R14", "G5"], E: ["G6"], S: ["G7"], W: ["G8"] } }));
    store().humanPlayCard("R14");
    vi.advanceTimersByTime(DELAY);
    expect(typesSince(0)).toEqual(["CardPlayed", "TrickCompleted"]);
    expect(store().gameState?.activePlayer).toBe("N");

    store().humanPlayCard("G5");

    expect(eventsSince(2)).toHaveLength(1);
    expect(eventsSince(2)[0]).toMatchObject({ type: "CardPlayed", seat: "N", cardId: "G5" });
  });
});

describe("opening and closing the flag screen", () => {
  it("leaves one waiting bot turn after repeated taps", () => {
    loadGame(playingState({ activePlayer: "E" }));
    store()._scheduleNextTurn();

    store().openFlagScreen();
    store().openFlagScreen();
    expect(store().flagScreenOpen).toBe(true);
    expect(vi.getTimerCount()).toBe(0);

    store().closeFlagScreen();
    store().closeFlagScreen();
    expect(vi.getTimerCount()).toBe(1);

    store().openFlagScreen();
    store().closeFlagScreen();
    expect(vi.getTimerCount()).toBe(1);

    vi.advanceTimersByTime(DELAY);
    expect(countInLog("CardPlayed")).toBe(1);
  });

  it("doesn't open without a game", () => {
    store().openFlagScreen();

    expect(store().flagScreenOpen).toBe(false);
  });

  it("doesn't open on the game over screen", () => {
    loadGame(playingState({ phase: "finished", winner: "NS" }), { overlay: "game-over" });

    store().openFlagScreen();

    expect(store().flagScreenOpen).toBe(false);
  });
});

describe("leaving a paused game behind", () => {
  function pauseOnBotTurn() {
    loadGame(playingState({ activePlayer: "E" }), { misplayReportsEnabled: true });
    store()._scheduleNextTurn();
    store().openFlagScreen();
    expect(store().flagScreenOpen).toBe(true);
    expect(store().pendingStep).toEqual({ kind: "bot-turn" });
  }

  it("starts a new game running, with the setting kept", () => {
    pauseOnBotTurn();

    store().startGame({ E: 3, S: 3, W: 3 });

    expect(store().flagScreenOpen).toBe(false);
    expect(store().misplayReportsEnabled).toBe(true);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(DELAY);
    expect(store().eventLog).toHaveLength(2);
  });

  it("clears the pause and the waiting step on reset, with the setting kept", () => {
    pauseOnBotTurn();

    store().resetGame();

    expect(store().flagScreenOpen).toBe(false);
    expect(store().pendingStep).toBeNull();
    expect(store().misplayReportsEnabled).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("clears the pause and the waiting step when the dev cheat deals a hand", () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const fakeWindow: { __rookCheat?: { dealMoonHand: () => void } } = {};
    vi.stubGlobal("window", fakeWindow);
    registerCheat();
    pauseOnBotTurn();

    fakeWindow.__rookCheat!.dealMoonHand();

    expect(store().flagScreenOpen).toBe(false);
    expect(store().pendingStep).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("the waiting step while the game runs", () => {
  it("is recorded exactly while a timer waits, through a whole hand", () => {
    store().startGame({ E: 3, S: 3, W: 3 });

    for (let i = 0; i < 500 && store().overlay !== "hand-result"; i++) {
      const { gameState, botTimeoutId, pendingStep } = store();
      expect(pendingStep !== null).toBe(botTimeoutId !== null);
      expect(vi.getTimerCount()).toBe(botTimeoutId !== null ? 1 : 0);

      if (botTimeoutId !== null) {
        vi.advanceTimersToNextTimer();
      } else if (gameState!.phase === "bidding") {
        store().humanPassBid();
      } else if (gameState!.phase === "nest") {
        gameState!.hands.N!.filter((c) => c !== "ROOK").slice(0, 5).forEach((c) => store().toggleDiscard(c));
        store().confirmDiscards();
      } else if (gameState!.phase === "trump") {
        store().humanSelectTrump("Red");
      } else {
        const play = legalCommands(gameState!, "N").find((c) => c.type === "PlayCard");
        store().humanPlayCard(play!.cardId);
      }
    }

    expect(store().overlay).toBe("hand-result");
    expect(store().pendingStep).toBeNull();
    expect(countInLog("TrickCompleted")).toBe(10);
    expect(countInLog("CardPlayed")).toBe(40);
  });
});
