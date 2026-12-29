import { describe, expect, it } from "vitest";
import {
  MAX_MISPLAY_NOTE_LENGTH,
  createMisplayReport,
  handLogFromEvents,
} from "../misplayReport.js";
import type { HandDecision, HandLog } from "../misplayReport.js";
import { formatMisplayReport } from "../misplayReportText.js";
import { APP_VERSION, parsed, reportOn } from "./misplayReportFixtures.js";
import { ALL_EXPERT, SAMPLE_REPORT, playGame } from "./playGame.js";

describe("handLogFromEvents", () => {
  const game = playGame({ seed: 1, players: ALL_EXPERT, maxHands: 3 });
  const nextDealIndex = game.eventLog.findIndex((e) => e.type === "HandStarted" && e.handNumber === 2);
  const start = game.turns.find((t) => t.before.handNumber === 1)!.atHandStart;

  it("keeps the finished hand's own cards and starting scores after the next hand is dealt", () => {
    const log = game.eventLog.slice(0, nextDealIndex + 1);
    expect(log.at(-2)!.type).toBe("HandScored");

    const hand = handLogFromEvents(log, 1)!;

    expect(hand).toMatchObject({
      handNumber: 1,
      dealer: start.dealer,
      startingScores: start.scores,
      dealtHands: start.hands,
      nest: start.nest,
      players: ALL_EXPERT,
    });
    expect(hand.decisions.filter((d) => d.kind === "play")).toHaveLength(40);
    expect(hand.discards).toHaveLength(5);
  });

  it("gives scores from before scoring when the hand has just ended", () => {
    const hand = handLogFromEvents(game.eventLog.slice(0, nextDealIndex), 1)!;

    expect(hand.startingScores).toEqual(start.scores);
  });

  it("returns null for a hand the log doesn't hold", () => {
    expect(handLogFromEvents(game.eventLog, 99)).toBeNull();
    expect(handLogFromEvents([], 0)).toBeNull();
  });
});

describe("createMisplayReport", () => {
  const hand = (): HandLog => parsed(SAMPLE_REPORT).report.hand;
  const flagged: HandDecision = { kind: "play", trickIndex: 3, seat: "E", cardId: "R7" };

  function errorFor(input: Partial<Parameters<typeof createMisplayReport>[0]>): string {
    const result = createMisplayReport({ hand: hand(), flagged, appVersion: APP_VERSION, ...input });
    if (result.ok) throw new Error("expected creation to fail");
    return result.error;
  }

  it("rejects a human's decision", () => {
    expect(errorFor({ flagged: { kind: "bid", bidIndex: 1, seat: "N", action: "pass" } })).toMatch(/human/);
  });

  it.each<[string, HandDecision]>([
    ["another card", { ...flagged, cardId: "R9" } as HandDecision],
    ["another trick", { ...flagged, trickIndex: 9 } as HandDecision],
    ["another amount", { kind: "bid", bidIndex: 4, seat: "W", action: "bid", amount: 150 }],
    ["another position in the auction", { kind: "bid", bidIndex: 0, seat: "W", action: "bid", amount: 140 }],
    ["another trump", { kind: "trump", seat: "E", color: "Green" }],
  ])("rejects a decision with %s", (_name, decision) => {
    expect(errorFor({ flagged: decision })).toMatch(/isn't in this hand/);
  });

  it("rejects a hand stopped before trump with a discard that isn't in the winner's hand", () => {
    const broken = hand();
    broken.decisions = broken.decisions.slice(0, 7);
    broken.discards = ["B7"];

    expect(
      errorFor({ hand: broken, flagged: { kind: "bid", bidIndex: 0, seat: "W", action: "bid", amount: 130 } }),
    ).toMatch(/discard B7/);
  });

  it("rejects a hand that can't be rebuilt", () => {
    const broken = hand();
    broken.discards = broken.discards.slice(1);

    expect(errorFor({ hand: broken })).toMatch(/trump E Red/);
  });

  it.each(["", "1.0 beta", "1.0\nCheck: 0", "v1\u2028"])("rejects the app version %j", (appVersion) => {
    expect(errorFor({ appVersion })).toMatch(/app version/i);
  });

  it("accepts a note of the maximum length and rejects one unit more", () => {
    const longest = "x".repeat(MAX_MISPLAY_NOTE_LENGTH);

    expect(reportOn(hand(), flagged, longest).note).toBe(longest);
    expect(errorFor({ note: `${longest}x` })).toMatch(/500/);
  });

  it.each<[string, string | undefined, string | null]>([
    ["no note", undefined, null],
    ["a blank note", " \r\n\t ", null],
    ["Windows and old Mac line endings", "a\r\nb\rc", "a\nb\nc"],
    ["line and paragraph separators", "a\u2028b\u2029c", "a\nb\nc"],
    ["surrounding whitespace", "  a\n  b  \n", "a\n  b"],
    ["control characters", "a\u0000\u001b[31m\tb\u0085c", "a[31m\tbc"],
    ["half an emoji at the end", "a\ud83d", "a\ufffd"],
    ["half an emoji at the start", "\ude00a", "\ufffda"],
    ["a whole emoji", "a\ud83d\ude00", "a\ud83d\ude00"],
  ])("cleans up %s", (_name, note, expected) => {
    expect(reportOn(hand(), flagged, note).note).toBe(expected);
  });

  it("can link-encode the text when the note was cut through an emoji", () => {
    const cut = "\ud83d\ude00".repeat(300).slice(0, 499);
    const text = formatMisplayReport(reportOn(hand(), flagged, cut));

    expect(decodeURIComponent(encodeURIComponent(text))).toBe(text);
  });
});
