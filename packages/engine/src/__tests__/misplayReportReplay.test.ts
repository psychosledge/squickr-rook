import { describe, expect, it } from "vitest";
import { botChooseCommand } from "../bot.js";
import { createMisplayReport } from "../misplayReport.js";
import { formatMisplayReport, parseMisplayReport } from "../misplayReportText.js";
import { BOT_PRESETS } from "../types.js";
import type { BotDifficulty } from "../types.js";
import {
  APP_VERSION,
  botTurns,
  expectedPosition,
  forged,
  handOf,
  parsed,
  reportOn,
} from "./misplayReportFixtures.js";
import { ALL_EXPERT, SAMPLE_REPORT, playGame, winBidAndDiscardLast } from "./playGame.js";
import type { PlayedGame, Turn } from "./playGame.js";

function expectRoundTrips(game: PlayedGame, logLengthFor: (turn: Turn) => number | undefined): void {
  for (const turn of botTurns(game)) {
    const report = reportOn(
      handOf(game, turn.before.handNumber, logLengthFor(turn)),
      turn.decision,
      "why?",
    );
    const rebuilt = parsed(formatMisplayReport(report));
    expect(rebuilt.report).toStrictEqual(report);
    expect(rebuilt.position).toStrictEqual(expectedPosition(turn));
  }
}

const wholeLog = () => undefined;
const logWhenFlagged = (turn: Turn) => turn.logLength;

const expertGames = [1, 2, 3].map((seed) => playGame({ seed, players: ALL_EXPERT, maxHands: 6 }));

describe("misplay report round trip", () => {
  it("rebuilds every decision of multi-hand Expert games, made after the hand", () => {
    for (const game of expertGames) expectRoundTrips(game, wholeLog);
  });

  it("rebuilds every decision when the report is made at the moment of flagging", () => {
    expectRoundTrips(expertGames[0]!, logWhenFlagged);
  });

  it("covers later hands, non-zero scores, moons, passes and repeat bids", () => {
    const turns = expertGames.flatMap(botTurns);
    const bids = turns.flatMap((t) => (t.decision.kind === "bid" ? [t.decision] : []));

    expect(turns.some((t) => t.before.handNumber >= 3)).toBe(true);
    expect(turns.some((t) => t.before.scores.NS !== 0 && t.before.scores.EW < 0)).toBe(true);
    expect(new Set(bids.map((b) => b.action))).toEqual(new Set(["bid", "pass", "moon"]));
    expect(bids.some((b) => b.bidIndex >= 4 && b.action === "bid")).toBe(true);
  });

  it("gets the same Expert trump choice and play again from the rebuilt position", () => {
    for (const game of expertGames) {
      for (const turn of botTurns(game)) {
        if (turn.decision.kind === "bid") continue;
        const report = reportOn(handOf(game, turn.before.handNumber), turn.decision);
        const { position } = parsed(formatMisplayReport(report));

        expect(
          botChooseCommand(position, turn.decision.seat, BOT_PRESETS[5], () => 0.5),
        ).toStrictEqual(turn.command);
      }
    }
  });

  it.each([1, 2, 3, 4] as BotDifficulty[])("rebuilds hands with level %i bots", (level) => {
    const game = playGame({
      seed: 40 + level,
      players: { N: "human", E: level, S: 5, W: level },
      maxHands: 2,
    });

    expectRoundTrips(game, wholeLog);
  });

  it("rebuilds hands where the human bids and discards", () => {
    const game = playGame({
      seed: 7,
      players: { ...ALL_EXPERT, N: "human" },
      maxHands: 3,
      choose: winBidAndDiscardLast("N"),
    });

    expect(game.turns.filter((t) => t.command.type === "DiscardCard" && t.command.seat === "N")).toHaveLength(15);
    expectRoundTrips(game, wholeLog);
    expectRoundTrips(game, logWhenFlagged);
  });

  it("rebuilds a hand where the dealer was forced to take the bid", () => {
    const game = playGame({
      seed: 11,
      players: ALL_EXPERT,
      maxHands: 1,
      choose: (state, seat) => (state.phase === "bidding" ? { type: "PassBid", seat } : undefined),
    });

    expect(game.eventLog.find((e) => e.type === "BiddingComplete")).toMatchObject({ forced: true });
    expectRoundTrips(game, wholeLog);
  });

  it.each([2, 5])("rebuilds a flagged bid when the hand stops after discard %i", (discardCount) => {
    const game = playGame({
      seed: 7,
      players: { ...ALL_EXPERT, N: "human" },
      maxHands: 1,
      choose: winBidAndDiscardLast("N"),
    });
    const lastDiscard = game.turns.filter((t) => t.command.type === "DiscardCard")[discardCount - 1]!;
    const hand = handOf(game, 0, lastDiscard.logLength);
    const flaggedTurn = botTurns(game)[0]!;

    const rebuilt = parsed(formatMisplayReport(reportOn(hand, flaggedTurn.decision)));

    expect(rebuilt.report.hand.discards).toHaveLength(discardCount);
    expect(rebuilt.report.hand).toStrictEqual(hand);
    expect(rebuilt.position).toStrictEqual(expectedPosition(flaggedTurn));
  });

  it("identifies which of a bot's repeat bids was flagged", () => {
    const { report } = parsed(SAMPLE_REPORT);
    const [first, second] = [0, 4].map((i) => report.hand.decisions[i]!);

    const positions = [first!, second!].map(
      (flagged) => parsed(formatMisplayReport(reportOn(report.hand, flagged))).position,
    );

    expect(positions.map((p) => [p.activePlayer, p.currentBid])).toEqual([["W", 0], ["W", 135]]);
  });
});

describe("replaying an illegal hand", () => {
  it.each<[string, string, string, RegExp]>([
    ["a card dealt twice", "Dealt N: B7", "Dealt N: R8", /45 cards/],
    ["a card that doesn't exist", "Dealt N: B7", "Dealt N: B2", /45 cards/],
    ["eleven cards in one hand", "B5 R5\nDealt E: R14", "B5\nDealt E: R5 R14", /45 cards/],
    ["a bid out of turn", "Bids: W 130", "Bids: N 130", /bid 1 N 130/],
    ["a discard not in the hand", "Discards: G11", "Discards: B7", /discard B7/],
    ["trump chosen by another seat", "Trump: E Red", "Trump: W Red", /trump W Red/],
    ["the wrong trick leader", "Trick 5 N:", "Trick 5 E:", /trick 5 E Y1/],
    ["a skipped trick number", "Trick 10 N:", "Trick 11 N:", /trick 11 N B5/],
    ["a play that doesn't follow suit", "R7 Y13 R9 R13", "R7 Y13 G8 R13", /trick 4 W G8/],
    ["discards missing", "Discards: G11 B11 G13 G12 B10\n", "", /trump E Red/],
    ["a flagged decision not in the hand", "Flagged: trick 4 E R7", "Flagged: trick 4 E R1", /isn't in this hand/],
    ["a flagged human decision", "Flagged: trick 4 E R7", "Flagged: bid 2 N pass", /human/],
  ])("names the problem for %s, even with a matching checksum", (_name, from, to, message) => {
    expect(parseMisplayReport(forged([from, to]))).toStrictEqual({
      ok: false,
      error: expect.stringMatching(message),
    });
  });

  it("replays under the report's own rules", () => {
    const { report } = parsed(forged(["by 5\n", "by 1\n"], ["Bids: W 130", "Bids: W 131"]));

    expect(report.hand.decisions[0]).toMatchObject({ seat: "W", amount: 131 });
  });

  it("rejects bids recorded out of order", () => {
    const { hand, flagged } = parsed(SAMPLE_REPORT).report;
    hand.decisions[0] = { kind: "bid", bidIndex: 2, seat: "W", action: "bid", amount: 130 };

    expect(createMisplayReport({ hand, flagged, appVersion: APP_VERSION })).toStrictEqual({
      ok: false,
      error: expect.stringMatching(/bid 3 W 130: it is out of order/),
    });
  });
});
