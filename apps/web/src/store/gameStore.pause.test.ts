import { describe, it, expect, vi } from "vitest";
import {
  DELAY,
  store,
  eventsSince,
  typesSince,
  tableSnapshot,
  loadGame,
  dealtState,
  bidWonBy,
  playingState,
  trickAwaiting,
  finalTrickAwaiting,
  pauseForAWhile,
  cancelAndWaitFullDelay,
  setUpPausableTable,
} from "./gameStore.pause.fixtures";

setUpPausableTable();

describe("resuming a bot about to act", () => {
  it("bids once after the full delay", () => {
    store().startGame({ E: 5, S: 5, W: 5 });
    const logged = store().eventLog.length;
    vi.advanceTimersByTime(DELAY - 100);

    pauseForAWhile();
    cancelAndWaitFullDelay();

    expect(eventsSince(logged)).toHaveLength(1);
    expect(eventsSince(logged)[0]).toMatchObject({ seat: "E" });
    expect(vi.getTimerCount()).toBe(1);
  });

  it("plays one card after the full delay", () => {
    loadGame(playingState({ activePlayer: "E" }));
    store()._scheduleNextTurn();
    vi.advanceTimersByTime(DELAY - 100);

    pauseForAWhile();
    cancelAndWaitFullDelay();

    expect(store().eventLog).toHaveLength(1);
    expect(store().eventLog[0]).toMatchObject({ type: "CardPlayed", seat: "E" });
    expect(vi.getTimerCount()).toBe(1);
  });

  it("takes the nest, discards and picks trump once each when paused before every step", () => {
    loadGame(bidWonBy("E"));
    store()._scheduleNextTurn();
    const expected = ["NestTaken", ...Array<string>(5).fill("CardDiscarded"), "TrumpSelected"];

    for (const [i, type] of expected.entries()) {
      pauseForAWhile();
      store().closeFlagScreen();
      expect(store().eventLog).toHaveLength(i);
      expect(vi.getTimerCount()).toBe(1);

      vi.advanceTimersByTime(0);
      expect(typesSince(i)).toEqual([type]);
    }
    expect(store().eventLog.map((e) => e.type)).toEqual(expected);
  });
});

describe("resuming a completed trick", () => {
  it("clears a trick a bot completed once, then schedules the next turn", () => {
    loadGame(trickAwaiting("W"));
    store()._scheduleNextTurn();
    vi.advanceTimersByTime(DELAY + 100);
    expect(typesSince(0)).toEqual(["CardPlayed"]);

    pauseForAWhile();
    cancelAndWaitFullDelay();

    expect(typesSince(0)).toEqual(["CardPlayed", "TrickCompleted"]);
    expect(store().gameState?.currentTrick).toEqual([]);
    expect(store().gameState?.activePlayer).toBe("W");
    expect(vi.getTimerCount()).toBe(1);

    vi.advanceTimersByTime(DELAY);
    expect(typesSince(0)).toEqual(["CardPlayed", "TrickCompleted", "CardPlayed"]);
  });

  it("clears a trick the player completed once, then schedules the next turn", () => {
    loadGame(trickAwaiting("N"));
    store().humanPlayCard("R5");
    vi.advanceTimersByTime(100);
    expect(typesSince(0)).toEqual(["CardPlayed"]);

    pauseForAWhile();
    cancelAndWaitFullDelay();

    expect(typesSince(0)).toEqual(["CardPlayed", "TrickCompleted"]);
    expect(store().gameState?.currentTrick).toEqual([]);
    expect(vi.getTimerCount()).toBe(1);

    vi.advanceTimersByTime(DELAY);
    expect(typesSince(0)).toEqual(["CardPlayed", "TrickCompleted", "CardPlayed"]);
  });

  it.each([
    { last: "W" as const, ending: "HandStarted", scores: { NS: 0, EW: 0 } },
    { last: "W" as const, ending: "GameFinished", scores: { NS: 900, EW: 0 } },
    { last: "N" as const, ending: "HandStarted", scores: { NS: 0, EW: 0 } },
    { last: "N" as const, ending: "GameFinished", scores: { NS: 900, EW: 0 } },
  ])("scores the tenth trick once when $last completes it and $ending follows", ({ last, ending, scores }) => {
    loadGame(finalTrickAwaiting(last, { scores }));
    if (last === "N") {
      store().humanPlayCard("R5");
    } else {
      store()._scheduleNextTurn();
      vi.advanceTimersByTime(DELAY);
    }
    expect(typesSince(0)).toEqual(["CardPlayed"]);

    pauseForAWhile();
    cancelAndWaitFullDelay();

    expect(typesSince(0)).toEqual(["CardPlayed", "TrickCompleted", "HandScored", ending]);
    expect(store().overlay).toBe("hand-result");
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("resuming with nothing waiting", () => {
  it.each([
    { name: "bidding", state: () => dealtState("W"), overlay: "bidding" },
    { name: "nest", state: () => bidWonBy("N"), overlay: "nest" },
    { name: "trump", state: () => ({ ...bidWonBy("N"), phase: "trump" as const }), overlay: "trump" },
    { name: "card play", state: () => playingState({ activePlayer: "N" }), overlay: "none" },
  ])("starts no timer and changes nothing on the player's $name turn", ({ state, overlay }) => {
    loadGame(state());
    store()._scheduleNextTurn();
    expect(store().overlay).toBe(overlay);
    const before = tableSnapshot();

    pauseForAWhile();
    store().closeFlagScreen();

    expect(store().flagScreenOpen).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    expect(tableSnapshot()).toEqual(before);
  });

  it("leaves the hand result screen showing", () => {
    loadGame(finalTrickAwaiting("N"));
    store().humanPlayCard("R5");
    vi.advanceTimersByTime(DELAY);
    expect(store().overlay).toBe("hand-result");
    const before = tableSnapshot();

    pauseForAWhile();
    store().closeFlagScreen();

    expect(store().flagScreenOpen).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    expect(tableSnapshot()).toEqual(before);
  });
});
