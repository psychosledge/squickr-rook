import { describe, it, expect, vi } from "vitest";
import { INITIAL_STATE, handLogFromEvents } from "@rook/engine";
import type { CardId, GameEvent, HandDecision, Seat } from "@rook/engine";
import { gameStarted, setUpPausableTable, store } from "@/store/gameStore.pause.fixtures";
import { playUntil, startExpertGame } from "@/store/misplayReport.fixtures";
import { decisionKey, flagScreenContent } from "./flagScreenContent";
import { sortHand } from "./sortHand";

setUpPausableTable();

const AT = { handNumber: 0, timestamp: 0 };

const placed = (seat: Seat, amount: number): GameEvent => ({ type: "BidPlaced", seat, amount, ...AT });
const passed = (seat: Seat): GameEvent => ({ type: "BidPassed", seat, ...AT });
const moon = (seat: Seat): GameEvent => ({ type: "MoonDeclared", seat, amount: 200, ...AT });
const won = (winner: Seat, forced = false): GameEvent => ({
  type: "BiddingComplete",
  winner,
  amount: 100,
  forced,
  shotMoon: false,
  ...AT,
});
const trumpChosen = (seat: Seat): GameEvent => ({ type: "TrumpSelected", seat, color: "Red", ...AT });
const played = (trickIndex: number, seat: Seat, cardId: CardId, handNumber = 0): GameEvent => ({
  type: "CardPlayed",
  seat,
  cardId,
  trickIndex,
  handNumber,
  timestamp: 0,
});

const play = (trickIndex: number, seat: Seat, cardId: CardId): HandDecision => ({
  kind: "play",
  trickIndex,
  seat,
  cardId,
});

function groupsDuring(events: GameEvent[], { handNumber = 0, tricksPlayed = 0 } = {}) {
  return flagScreenContent({
    eventLog: [gameStarted("N"), ...events],
    gameState: { ...INITIAL_STATE, handNumber, tricksPlayed },
    overlay: "none",
    pendingHandScore: null,
  }).decisionGroups;
}

const TRICK_LED_BY_PLAYER = [
  played(0, "N", "R5"),
  played(0, "E", "R6"),
  played(0, "S", "R7"),
  played(0, "W", "R8"),
];

describe("the plays offered during a hand", () => {
  it("are none before any bot has acted", () => {
    expect(groupsDuring([])).toEqual([]);
    expect(groupsDuring([played(0, "N", "R5")])).toEqual([]);
  });

  it("are the bots' plays in both tricks, in the order played", () => {
    const events = [
      ...TRICK_LED_BY_PLAYER,
      played(1, "W", "G8"),
      played(1, "N", "G5"),
      played(1, "E", "ROOK"),
    ];

    expect(groupsDuring(events, { tricksPlayed: 1 })).toEqual([
      { title: "Current trick", decisions: [play(1, "W", "G8"), play(1, "E", "ROOK")] },
      { title: "Previous trick", decisions: [play(0, "E", "R6"), play(0, "S", "R7"), play(0, "W", "R8")] },
    ]);
  });

  it("leave out tricks before the previous one", () => {
    const events = [...TRICK_LED_BY_PLAYER, played(1, "W", "G8"), played(2, "S", "Y9")];

    expect(groupsDuring(events, { tricksPlayed: 2 })).toEqual([
      { title: "Current trick", decisions: [play(2, "S", "Y9")] },
      { title: "Previous trick", decisions: [play(1, "W", "G8")] },
    ]);
  });

  it("are only the current hand's", () => {
    const events: GameEvent[] = [
      placed("E", 100),
      trumpChosen("E"),
      ...TRICK_LED_BY_PLAYER,
      { type: "HandStarted", handNumber: 1, dealer: "E", timestamp: 0 },
      played(0, "S", "Y9", 1),
    ];

    expect(groupsDuring(events, { handNumber: 1 })).toEqual([
      { title: "Current trick", decisions: [play(0, "S", "Y9")] },
    ]);
  });

  it("move from current to previous when a full trick clears from the table", () => {
    startExpertGame(1);
    playUntil(() => store().gameState!.currentTrick.length === 4);
    const tricks = () => flagScreenContent(store()).decisionGroups.filter(({ title }) => title.endsWith("trick"));
    const onTheTable = store().gameState!.currentTrick
      .filter(({ seat }) => seat !== "N")
      .map(({ seat, cardId }) => play(0, seat, cardId));
    expect(onTheTable).toHaveLength(3);

    expect(tricks()).toEqual([{ title: "Current trick", decisions: onTheTable }]);

    vi.advanceTimersToNextTimer();
    expect(store().gameState!.currentTrick).toEqual([]);
    expect(tricks()).toEqual([
      { title: "Current trick", decisions: [] },
      { title: "Previous trick", decisions: onTheTable },
    ]);
  });
});

describe("the bids and trump offered during a hand", () => {
  const AUCTION = [
    placed("E", 100),
    placed("S", 105),
    passed("W"),
    placed("N", 110),
    placed("E", 115),
    moon("S"),
    passed("N"),
    passed("E"),
    won("S"),
  ];
  const BOT_BIDS: HandDecision[] = [
    { kind: "bid", bidIndex: 0, seat: "E", action: "bid", amount: 100 },
    { kind: "bid", bidIndex: 1, seat: "S", action: "bid", amount: 105 },
    { kind: "bid", bidIndex: 2, seat: "W", action: "pass" },
    { kind: "bid", bidIndex: 4, seat: "E", action: "bid", amount: 115 },
    { kind: "bid", bidIndex: 5, seat: "S", action: "moon", amount: 200 },
    { kind: "bid", bidIndex: 7, seat: "E", action: "pass" },
  ];

  it("are every bot's bids, repeats, passes and moons in auction order", () => {
    expect(groupsDuring(AUCTION)).toEqual([{ title: "Bids", decisions: BOT_BIDS }]);
  });

  it("include the bids made so far while bidding is under way", () => {
    expect(groupsDuring(AUCTION.slice(0, 2))).toEqual([{ title: "Bids", decisions: BOT_BIDS.slice(0, 2) }]);
  });

  it("leave out a bid the rules forced", () => {
    const events = [passed("E"), passed("S"), passed("N"), won("W", true)];

    expect(groupsDuring(events)).toEqual([
      {
        title: "Bids",
        decisions: [
          { kind: "bid", bidIndex: 0, seat: "E", action: "pass" },
          { kind: "bid", bidIndex: 1, seat: "S", action: "pass" },
        ],
      },
    ]);
  });

  it("include a bot's trump choice, and none when the player chose", () => {
    const trumpGroup = { title: "Trump", decisions: [{ kind: "trump", seat: "S", color: "Red" }] };

    expect(groupsDuring([...AUCTION, trumpChosen("S")])).toContainEqual(trumpGroup);
    expect(groupsDuring([...AUCTION, trumpChosen("N")]).map(({ title }) => title)).toEqual(["Bids"]);
  });

  it("stay for the whole hand", () => {
    startExpertGame(1);
    playUntil(() => store().gameState!.phase === "playing");
    const bidsAndTrump = () =>
      flagScreenContent(store()).decisionGroups.filter(({ title }) => title === "Bids" || title === "Trump");
    const atFirstCard = bidsAndTrump();
    expect(atFirstCard.map(({ title }) => title)).toEqual(["Trump", "Bids"]);
    let mostTricks = 0;

    playUntil(() => {
      expect(bidsAndTrump()).toEqual(atFirstCard);
      mostTricks = Math.max(mostTricks, store().gameState!.tricksPlayed);
      return store().overlay === "hand-result";
    });

    expect(mostTricks).toBe(9);
    expect(bidsAndTrump()).toEqual(atFirstCard);
  });
});

describe("on the hand result screen", () => {
  const onResultOfHand = (handNumber: number) => () =>
    store().overlay === "hand-result" && store().pendingHandScore!.hand === handNumber;

  it("offers the finished hand's final trick, trump and bids when the next hand is dealt", () => {
    startExpertGame(3);
    playUntil(onResultOfHand(1));
    const finished = handLogFromEvents(store().eventLog, 1)!;
    const byBots = finished.decisions.filter(({ seat }) => seat !== "N");
    const finalTrick = byBots.filter((d) => d.kind === "play" && d.trickIndex === 9);
    expect(finalTrick).toHaveLength(3);

    expect(flagScreenContent(store()).decisionGroups).toEqual([
      { title: "Final trick", decisions: finalTrick },
      { title: "Trump", decisions: byBots.filter(({ kind }) => kind === "trump") },
      { title: "Bids", decisions: byBots.filter(({ kind }) => kind === "bid") },
    ]);
  });

  it("shows the finished hand's dealt cards, bids and starting scores", () => {
    startExpertGame(3);
    playUntil(() => store().gameState!.handNumber === 1 && store().overlay === "bidding");
    const { hands, scores } = store().gameState!;
    playUntil(onResultOfHand(1));
    const { decisions } = handLogFromEvents(store().eventLog, 1)!;

    const { finishedHand } = flagScreenContent(store());

    expect(finishedHand!.startingScores).toEqual(scores);
    expect(finishedHand!.seats.map(({ seat }) => seat)).toEqual(["N", "E", "S", "W"]);
    for (const { seat, cards, bids } of finishedHand!.seats) {
      expect(cards).toHaveLength(10);
      expect([...cards].sort()).toEqual([...hands[seat]].sort());
      expect(bids).toEqual(decisions.filter((d) => d.kind === "bid" && d.seat === seat));
    }
  });

  it("sorts each seat's dealt cards by color and strength", () => {
    startExpertGame(3);
    const { hands } = store().gameState!;
    playUntil(onResultOfHand(0));

    for (const { seat, cards } of flagScreenContent(store()).finishedHand!.seats) {
      expect(cards).not.toEqual(hands[seat]);
      expect(cards).toEqual(sortHand(hands[seat], null));
    }
  });

  it("shows a forced bid on its own seat and hand, and doesn't offer it", () => {
    const FORCED_SEED = 9;
    startExpertGame(FORCED_SEED);
    const forcedBids = () =>
      flagScreenContent(store()).finishedHand!.seats.map(({ seat, forcedBid }) => [seat, forcedBid]);
    const noneForced = [["N", null], ["E", null], ["S", null], ["W", null]];

    playUntil(onResultOfHand(1));
    expect(forcedBids()).toEqual(noneForced);

    playUntil(onResultOfHand(2));
    expect(forcedBids()).toEqual([["N", null], ["E", null], ["S", 100], ["W", null]]);
    const { decisionGroups } = flagScreenContent(store());
    const offeredBids = decisionGroups.find(({ title }) => title === "Bids")!.decisions;
    expect(offeredBids.map(({ seat }) => seat).sort()).toEqual(["E", "W"]);

    playUntil(onResultOfHand(3));
    expect(forcedBids()).toEqual(noneForced);
  });

  it("shows dealt cards at no other time", () => {
    startExpertGame(3);
    let checked = 0;

    playUntil(() => {
      if (store().overlay === "hand-result") return store().gameState!.handNumber === 2;
      expect(flagScreenContent(store()).finishedHand).toBeNull();
      checked++;
      return false;
    });

    expect(checked).toBeGreaterThan(80);
  });

  it("is empty without a finished hand", () => {
    const content = flagScreenContent({
      eventLog: [gameStarted("N")],
      gameState: INITIAL_STATE,
      overlay: "hand-result",
      pendingHandScore: null,
    });

    expect(content).toEqual({ decisionGroups: [], finishedHand: null });
  });
});

describe("decisionKey", () => {
  it("is the same for a rebuilt decision, and unique within a hand", () => {
    startExpertGame(3);
    playUntil(() => store().overlay === "hand-result");
    const decisions = () => handLogFromEvents(store().eventLog, 0)!.decisions;
    const keys = decisions().map(decisionKey);
    expect(keys.length).toBeGreaterThan(44);

    expect(new Set(keys).size).toBe(keys.length);
    expect(decisions().map(decisionKey)).toEqual(keys);
  });
});
