import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { CardId, GameEvent, GameState, Seat } from "@rook/engine";
import { useGameStore } from "./gameStore";
import type { BidEvent, BotDecisionAnnotation } from "../devLog";
import {
  DELAY,
  PLAYS,
  store,
  typesSince,
  loadGame,
  dealtState,
  bidWonBy,
  playingState,
  trickAwaiting,
  finalTrickAwaiting,
  setUpPausableTable,
} from "./gameStore.pause.fixtures";

const EIGHT_TRUMP: CardId[] = ["B1", "B2", "B3", "B4", "B5", "B6", "B7", "ROOK"];
const NINE_TRUMP: CardId[] = [...EIGHT_TRUMP, "B8"];

const eventsLogged = () => store().eventLog.length;
const logger = {
  onBotDecision: vi.fn<(annotation: BotDecisionAnnotation) => number>(eventsLogged),
  onHandComplete: vi.fn<(gameState: GameState) => number>(eventsLogged),
  onHandStart: vi.fn<(timestamp: number, gameState: GameState) => number>(eventsLogged),
  onBidEvent: vi.fn<(event: BidEvent) => number>(eventsLogged),
};

setUpPausableTable();

beforeEach(() => {
  for (const callback of Object.values(logger)) callback.mockClear();
  store()._setLoggerCallbacks(logger);
});

afterEach(() => {
  useGameStore.setState({
    _devOnBotDecision: undefined,
    _devOnHandComplete: undefined,
    _devOnHandStart: undefined,
    _devOnBidEvent: undefined,
  });
});

describe("a finished hand", () => {
  it("is reported once, scored, before the next hand is dealt", () => {
    loadGame(finalTrickAwaiting("N"));

    store().humanPlayCard("R5");
    vi.advanceTimersByTime(DELAY);

    expect(typesSince(0)).toEqual(["CardPlayed", "TrickCompleted", "HandScored", "HandStarted"]);
    const scored = store().eventLog.find((e) => e.type === "HandScored");
    expect(logger.onHandComplete).toHaveBeenCalledOnce();
    expect(logger.onHandComplete.mock.calls[0]![0]).toMatchObject({
      handHistory: [scored!.score],
      scores: { NS: scored!.score.nsDelta, EW: scored!.score.ewDelta },
      tricksPlayed: 10,
    });
    expect(logger.onHandComplete).toHaveReturnedWith(1);
  });
});

describe("a completed auction", () => {
  const auctionWonBy = (winner: Seat, forced: boolean): GameEvent => ({
    type: "BiddingComplete",
    winner,
    amount: 100,
    forced,
    shotMoon: false,
    handNumber: 0,
    timestamp: 1001,
  });

  it.each([
    { winner: "N" as const, isHuman: true },
    { winner: "E" as const, isHuman: false },
  ])("reports a bid forced on $winner once", ({ winner, isHuman }) => {
    loadGame(dealtState(winner));

    store()._applyEvents([auctionWonBy(winner, true)]);

    expect(logger.onBidEvent).toHaveBeenCalledExactlyOnceWith({
      seat: winner,
      isHuman,
      action: "forced",
      amount: 100,
      standingBid: 100,
      round: 1,
      annotation: null,
    });
    expect(logger.onBidEvent).toHaveReturnedWith(0);
  });

  it("reports nothing when the winner bid", () => {
    loadGame(dealtState("N"));

    store()._applyEvents([auctionWonBy("E", false)]);

    expect(logger.onBidEvent).not.toHaveBeenCalled();
  });
});

describe("a card the player plays", () => {
  it("is reported once when it leads the hand", () => {
    loadGame(playingState({ activePlayer: "N", bidder: "E" }));

    store().humanPlayCard("R5");

    expect(logger.onBotDecision).toHaveBeenCalledExactlyOnceWith({
      phase: "playing",
      seat: "N",
      difficulty: null,
      trickIndex: 0,
      leadOrFollow: "lead",
      trumpPulled: false,
      isBiddingTeam: false,
      teamPointsCaptured: 0,
      cardChosen: "R5",
      reasoning: "human",
    });
    expect(logger.onBotDecision).toHaveReturnedWith(0);
  });

  it("is reported with the team's bid, points and trump count when it follows later in the hand", () => {
    loadGame(trickAwaiting("N", {
      bidder: "S",
      tricksPlayed: 3,
      playedCards: NINE_TRUMP,
      capturedCards: { NS: ["B5", "G10"], EW: ["ROOK"] },
    }));

    store().humanPlayCard("R5");

    expect(logger.onBotDecision).toHaveBeenCalledExactlyOnceWith({
      phase: "playing",
      seat: "N",
      difficulty: null,
      trickIndex: 3,
      leadOrFollow: "follow",
      trumpPulled: true,
      isBiddingTeam: true,
      teamPointsCaptured: 15,
      cardChosen: "R5",
      reasoning: "human",
    });
  });

  it.each([
    { position: "second", currentTrick: [PLAYS.W] },
    { position: "third", currentTrick: [PLAYS.S, PLAYS.W] },
    { position: "fourth", currentTrick: [PLAYS.E, PLAYS.S, PLAYS.W] },
  ])("is reported as a follow when it is the $position card of the first trick", ({ currentTrick }) => {
    loadGame(trickAwaiting("N", { currentTrick }));

    store().humanPlayCard("R5");

    expect(logger.onBotDecision).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ trickIndex: 0, leadOrFollow: "follow" }),
    );
  });

  it("is reported as a lead when it leads a later trick", () => {
    loadGame(playingState({ activePlayer: "N", tricksPlayed: 3 }));

    store().humanPlayCard("R5");

    expect(logger.onBotDecision).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ trickIndex: 3, leadOrFollow: "lead" }),
    );
  });

  it.each([
    { name: "8 trump are out", playedCards: EIGHT_TRUMP, card: "R5" as const, trumpPulled: false },
    { name: "9 trump are out", playedCards: NINE_TRUMP, card: "R5" as const, trumpPulled: true },
    { name: "it is the 9th trump itself", playedCards: EIGHT_TRUMP, card: "B9" as const, trumpPulled: true },
  ])("is reported with trumpPulled $trumpPulled when $name", ({ playedCards, card, trumpPulled }) => {
    loadGame(trickAwaiting("N", { playedCards, hands: { N: [card], E: ["G6"], S: ["G7"], W: ["G8"] } }));

    store().humanPlayCard(card);

    expect(logger.onBotDecision).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ seat: "N", cardChosen: card, trumpPulled }),
    );
  });
});

describe("a bot's decision", () => {
  it("is reported once with the card it plays", () => {
    loadGame(playingState({ activePlayer: "E" }));
    store()._scheduleNextTurn();

    vi.advanceTimersByTime(DELAY);

    const [played] = store().eventLog;
    expect(played).toMatchObject({ type: "CardPlayed", seat: "E" });
    expect(logger.onBotDecision).toHaveBeenCalledExactlyOnceWith({
      phase: "playing",
      seat: "E",
      difficulty: 3,
      trickIndex: 0,
      leadOrFollow: "lead",
      trumpPulled: false,
      isBiddingTeam: true,
      teamPointsCaptured: 0,
      cardChosen: (played as Extract<GameEvent, { type: "CardPlayed" }>).cardId,
      reasoning: "default_lead",
    });
    expect(logger.onBotDecision).toHaveReturnedWith(0);
  });

  it("is reported with its own team's points when it follows later in the hand", () => {
    loadGame(trickAwaiting("W", {
      tricksPlayed: 3,
      playedCards: NINE_TRUMP,
      capturedCards: { NS: ["B5", "G10"], EW: ["ROOK"] },
    }));
    store()._scheduleNextTurn();

    vi.advanceTimersByTime(DELAY);

    expect(logger.onBotDecision).toHaveBeenCalledExactlyOnceWith({
      phase: "playing",
      seat: "W",
      difficulty: 3,
      trickIndex: 3,
      leadOrFollow: "follow",
      trumpPulled: true,
      isBiddingTeam: true,
      teamPointsCaptured: 20,
      cardChosen: "R8",
      reasoning: "lowest_losing",
    });
  });

  it("is reported with trumpPulled false when it is the 9th trump itself", () => {
    loadGame(trickAwaiting("W", {
      playedCards: EIGHT_TRUMP,
      hands: { N: ["G5"], E: ["G6"], S: ["G7"], W: ["B9"] },
    }));
    store()._scheduleNextTurn();

    vi.advanceTimersByTime(DELAY);

    expect(logger.onBotDecision).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ seat: "W", cardChosen: "B9", trumpPulled: false }),
    );
  });

  it("is reported once when it bids, and the bid carries the same annotation", () => {
    loadGame(dealtState("N"));
    store()._scheduleNextTurn();

    vi.advanceTimersByTime(DELAY);

    expect(logger.onBotDecision).toHaveBeenCalledOnce();
    const annotation = logger.onBotDecision.mock.calls[0]![0];
    expect(annotation).toMatchObject({ phase: "bidding", seat: "E", difficulty: 3, minNextBid: 100 });
    expect(logger.onBidEvent).toHaveBeenCalledOnce();
    expect(logger.onBidEvent.mock.calls[0]![0].annotation).toBe(annotation);
  });

  it("is reported once for each nest discard and for the trump choice", () => {
    loadGame(bidWonBy("E"));
    store()._scheduleNextTurn();

    vi.advanceTimersToNextTimer();
    expect(typesSince(0)).toEqual(["NestTaken"]);
    expect(logger.onBotDecision).not.toHaveBeenCalled();
    for (let step = 0; step < 6; step++) vi.advanceTimersToNextTimer();

    const reported = logger.onBotDecision.mock.calls.map(([annotation]) => annotation);
    const expected = store().eventLog.slice(1).map((ev) => {
      if (ev.type === "CardDiscarded") return { phase: "discard", seat: "E", cardDiscarded: ev.cardId };
      if (ev.type === "TrumpSelected") return { phase: "trump", seat: "E", chosenTrump: ev.color };
      return ev;
    });
    expect(expected.map((e) => "phase" in e && e.phase)).toEqual([...Array<string>(5).fill("discard"), "trump"]);
    expect(reported).toHaveLength(6);
    expect(reported).toMatchObject(expected);
  });
});
