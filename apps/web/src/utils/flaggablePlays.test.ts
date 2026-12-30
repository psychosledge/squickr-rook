import { describe, it, expect, vi } from "vitest";
import type { CardId, GameEvent, Seat } from "@rook/engine";
import { gameStarted, setUpPausableTable, store } from "@/store/gameStore.pause.fixtures";
import { playUntil, startExpertGame } from "@/store/misplayReport.fixtures";
import { decisionKey, flaggablePlays } from "./flaggablePlays";
import type { PlayDecision } from "./flaggablePlays";

setUpPausableTable();

const played = (trickIndex: number, seat: Seat, cardId: CardId, handNumber = 0): GameEvent => ({
  type: "CardPlayed",
  seat,
  cardId,
  trickIndex,
  handNumber,
  timestamp: 0,
});

const play = (trickIndex: number, seat: Seat, cardId: CardId): PlayDecision => ({
  kind: "play",
  trickIndex,
  seat,
  cardId,
});

const TRICK_LED_BY_PLAYER = [
  played(0, "N", "R5"),
  played(0, "E", "R6"),
  played(0, "S", "R7"),
  played(0, "W", "R8"),
];

describe("flaggablePlays", () => {
  it("is empty before any card is played", () => {
    expect(flaggablePlays([gameStarted("N")], { handNumber: 0, tricksPlayed: 0 })).toEqual({
      current: [],
      previous: [],
    });
  });

  it("is empty when only the player has played", () => {
    const log = [gameStarted("N"), played(0, "N", "R5")];

    expect(flaggablePlays(log, { handNumber: 0, tricksPlayed: 0 })).toEqual({ current: [], previous: [] });
  });

  it("lists the bots' plays in the order played and leaves out the player's", () => {
    const log = [
      gameStarted("N"),
      ...TRICK_LED_BY_PLAYER,
      played(1, "W", "G8"),
      played(1, "N", "G5"),
      played(1, "E", "ROOK"),
    ];

    expect(flaggablePlays(log, { handNumber: 0, tricksPlayed: 1 })).toEqual({
      current: [play(1, "W", "G8"), play(1, "E", "ROOK")],
      previous: [play(0, "E", "R6"), play(0, "S", "R7"), play(0, "W", "R8")],
    });
  });

  it("leaves out tricks before the previous one", () => {
    const log = [gameStarted("N"), ...TRICK_LED_BY_PLAYER, played(1, "W", "G8"), played(2, "S", "Y9")];

    expect(flaggablePlays(log, { handNumber: 0, tricksPlayed: 2 })).toEqual({
      current: [play(2, "S", "Y9")],
      previous: [play(1, "W", "G8")],
    });
  });

  it("offers only the current hand's plays", () => {
    const log: GameEvent[] = [
      gameStarted("N"),
      ...TRICK_LED_BY_PLAYER,
      { type: "HandStarted", handNumber: 1, dealer: "E", timestamp: 0 },
      played(0, "S", "Y9", 1),
    ];

    expect(flaggablePlays(log, { handNumber: 1, tricksPlayed: 0 })).toEqual({
      current: [play(0, "S", "Y9")],
      previous: [],
    });
  });

  it("is empty when the log doesn't hold the hand", () => {
    const log = [gameStarted("N"), ...TRICK_LED_BY_PLAYER];

    expect(flaggablePlays(log, { handNumber: 4, tricksPlayed: 0 })).toEqual({ current: [], previous: [] });
    expect(flaggablePlays([], { handNumber: 0, tricksPlayed: 0 })).toEqual({ current: [], previous: [] });
  });

  it("moves a full trick from current to previous when it clears from the table", () => {
    startExpertGame(1);
    playUntil(() => store().gameState!.currentTrick.length === 4);
    const plays = () => flaggablePlays(store().eventLog, store().gameState!);
    const onTheTable = store().gameState!.currentTrick
      .filter(({ seat }) => seat !== "N")
      .map(({ seat, cardId }) => play(0, seat, cardId));
    expect(onTheTable).toHaveLength(3);

    expect(plays()).toEqual({ current: onTheTable, previous: [] });

    vi.advanceTimersToNextTimer();
    expect(store().gameState!.currentTrick).toEqual([]);
    expect(plays()).toEqual({ current: [], previous: onTheTable });
  });
});

describe("decisionKey", () => {
  it("is the same for equal plays and differs between plays in a hand", () => {
    expect(decisionKey(play(1, "E", "R6"))).toBe(decisionKey(play(1, "E", "R6")));

    const keys = [play(1, "E", "R6"), play(1, "S", "R7"), play(2, "E", "R9"), play(0, "E", "G6")].map(decisionKey);
    expect(new Set(keys).size).toBe(4);
  });
});
