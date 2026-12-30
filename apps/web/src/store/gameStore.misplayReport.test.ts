import { describe, it, expect, vi } from "vitest";
import type { GameState, HandDecision } from "@rook/engine";
import { flagScreenContent } from "@/utils/flagScreenContent";
import { throws } from "@/utils/storage.fixtures";
import {
  DELAY,
  LONG_WAIT,
  cancelAndWaitFullDelay,
  eventsSince,
  setUpPausableTable,
  store,
} from "./gameStore.pause.fixtures";
import { useGameStore } from "./gameStore";
import { playUntil, startExpertGame } from "./misplayReport.fixtures";
import {
  expectSavedPosition,
  phoneStorage,
  rebuiltFromStorage,
  savedReports,
  setUpSavedReports,
} from "./savedMisplayReports.fixtures";

setUpPausableTable();
setUpSavedReports();

function offeredPlays(): HandDecision[] {
  return flagScreenContent(store())
    .decisionGroups.flatMap(({ decisions }) => decisions)
    .filter(({ kind }) => kind === "play");
}

function openOnBotPlay(): HandDecision {
  startExpertGame(1);
  playUntil(() => offeredPlays().length > 0);
  store().openFlagScreen();
  return offeredPlays()[0]!;
}

describe("the position a saved report rebuilds", () => {
  const playedTricks = (count: number) => () =>
    store().gameState!.phase === "playing" &&
    store().gameState!.tricksPlayed === count &&
    store().gameState!.currentTrick.length === 4;

  it.each([
    {
      name: "the first hand",
      playerBid: "pass" as const,
      reached: playedTricks(4),
      check: (hand: GameState) => expect(hand.handNumber).toBe(0),
    },
    {
      name: "a later hand with scores",
      playerBid: "pass" as const,
      reached: () => store().gameState!.handNumber === 2 && playedTricks(6)(),
      check: (hand: GameState) => expect(hand.scores).not.toEqual({ NS: 0, EW: 0 }),
    },
    {
      name: "a hand the player won and discarded in",
      playerBid: "highest" as const,
      reached: () => store().gameState!.bidder === "N" && playedTricks(3)(),
      check: (hand: GameState) => {
        expect(hand.bidder).toBe("N");
        expect(hand.discarded).toHaveLength(5);
      },
    },
  ])("is the one each bot faced in $name", ({ playerBid, reached, check }) => {
    startExpertGame(3);
    playUntil(reached, playerBid);
    check(store().gameState!);
    const offered = offeredPlays();
    expect(offered).toHaveLength(6);

    offered.forEach((flagged) => expectSavedPosition(flagged, store().gameState!.handNumber));
  });
});

describe("saving a report", () => {
  it("stores one report with the note and the running app's version", () => {
    const flagged = openOnBotPlay();

    store().saveMisplayReport(flagged, "Why the 9?");

    expect(store().misplaySaveStatus).toBe("saved");
    expect(savedReports()).toHaveLength(1);
    expect(phoneStorage().size).toBe(1);
    expect(rebuiltFromStorage().report).toMatchObject({ appVersion: "9.8.7", flagged, note: "Why the 9?" });
  });

  it("works without a note", () => {
    store().saveMisplayReport(openOnBotPlay(), "");

    expect(savedReports()).toHaveLength(1);
    expect(savedReports()[0]!.report.note).toBeNull();
  });

  it("stays on the flag screen, and a second save adds nothing", () => {
    const flagged = openOnBotPlay();

    store().saveMisplayReport(flagged, "");
    store().saveMisplayReport(flagged, "");

    expect(store().flagScreenOpen).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    expect(savedReports()).toHaveLength(1);
    expect(phoneStorage().size).toBe(1);
  });

  it("does nothing while the flag screen is closed", () => {
    const flagged = openOnBotPlay();
    store().closeFlagScreen();

    store().saveMisplayReport(flagged, "");

    expect(phoneStorage().size).toBe(0);
    expect(store().misplaySaveStatus).toBe("idle");
  });

  it("resumes the waiting step once with its full delay, and the same play can be reported again", () => {
    const flagged = openOnBotPlay();
    const logged = store().eventLog.length;
    store().saveMisplayReport(flagged, "");
    vi.advanceTimersByTime(LONG_WAIT);
    expect(eventsSince(logged)).toEqual([]);

    cancelAndWaitFullDelay();

    expect(eventsSince(logged)).toHaveLength(1);
    expect(store().misplaySaveStatus).toBe("idle");

    store().openFlagScreen();
    store().saveMisplayReport(flagged, "");
    expect(savedReports()).toHaveLength(2);
  });
});

describe("a save that fails", () => {
  it("says the phone refused, then stores one report on retry", () => {
    const flagged = openOnBotPlay();
    const refusal = vi.spyOn(localStorage, "setItem").mockImplementation(throws);

    store().saveMisplayReport(flagged, "note");

    expect(store().misplaySaveStatus).toBe("not-stored");
    expect(store().flagScreenOpen).toBe(true);
    expect(savedReports()).toEqual([]);

    refusal.mockRestore();
    store().saveMisplayReport(flagged, "note");
    expect(store().misplaySaveStatus).toBe("saved");
    expect(savedReports()).toHaveLength(1);
  });

  it("can be canceled, which clears the failure and resumes", () => {
    const flagged = openOnBotPlay();
    const logged = store().eventLog.length;
    vi.spyOn(localStorage, "setItem").mockImplementation(throws);
    store().saveMisplayReport(flagged, "");
    expect(store().misplaySaveStatus).toBe("not-stored");

    store().closeFlagScreen();

    expect(store().misplaySaveStatus).toBe("idle");
    vi.advanceTimersByTime(DELAY);
    expect(eventsSince(logged)).toHaveLength(1);
  });

  it.each([
    { name: "a play that isn't in the hand", breakIt: () => ({ cardId: "R99" }) },
    {
      name: "a table with no game identifier",
      breakIt: () => {
        useGameStore.setState({ gameId: null });
        return {};
      },
    },
    {
      name: "a log without the hand",
      breakIt: () => {
        useGameStore.setState({ eventLog: [] });
        return {};
      },
    },
  ])("stores nothing and logs the reason for $name", ({ breakIt }) => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const flagged = { ...openOnBotPlay(), ...breakIt() };

    store().saveMisplayReport(flagged, "");

    expect(store().misplaySaveStatus).toBe("not-rebuildable");
    expect(store().flagScreenOpen).toBe(true);
    expect(phoneStorage().size).toBe(0);
    expect(logged).toHaveBeenCalledOnce();
  });
});

describe("a report's game and hand", () => {
  it("match the store's, and a new game gets a different identifier", () => {
    startExpertGame(2);
    const firstGame = store().gameId;
    expect(firstGame).toEqual(expect.any(String));
    playUntil(() => store().gameState!.handNumber === 1 && store().gameState!.currentTrick.length === 4);
    expect(store().gameId).toBe(firstGame);
    store().openFlagScreen();

    store().saveMisplayReport(offeredPlays()[0]!, "");

    expect(savedReports()[0]!.gameId).toBe(firstGame);
    expect(savedReports()[0]!.report.hand.handNumber).toBe(1);

    store().startGame({ E: 5, S: 5, W: 5 });
    expect(store().gameId).toEqual(expect.any(String));
    expect(store().gameId).not.toBe(firstGame);
    expect(store().misplaySaveStatus).toBe("idle");
    store().resetGame();
    expect(store().gameId).toBeNull();
  });
});
