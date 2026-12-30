import { describe, it, expect } from "vitest";
import type { HandDecision } from "@rook/engine";
import { sampleReport } from "@/store/misplayReport.fixtures";
import { bidLabel, describeDecision, summarizeFlagged } from "./decisionText";

describe("describeDecision", () => {
  it.each([
    { decision: { kind: "bid", bidIndex: 0, seat: "E", action: "bid", amount: 120 }, text: "P2: 120" },
    { decision: { kind: "bid", bidIndex: 1, seat: "S", action: "pass" }, text: "P3: Pass" },
    { decision: { kind: "bid", bidIndex: 2, seat: "W", action: "moon", amount: 200 }, text: "P4: Shoot the moon" },
    { decision: { kind: "trump", seat: "S", color: "Green" }, text: "P3 chose Green" },
    { decision: { kind: "play", trickIndex: 1, seat: "S", cardId: "R14" }, text: "P3 played Red 14" },
    { decision: { kind: "play", trickIndex: 1, seat: "W", cardId: "ROOK" }, text: "P4 played the Rook" },
  ] as const)("reads $text", ({ decision, text }) => {
    expect(describeDecision(decision)).toBe(text);
  });
});

describe("bidLabel", () => {
  it("tells a moon from a plain bid of the same amount", () => {
    expect(bidLabel({ kind: "bid", bidIndex: 0, seat: "E", action: "bid", amount: 200 })).toBe("200");
    expect(bidLabel({ kind: "bid", bidIndex: 0, seat: "E", action: "moon", amount: 200 })).toBe("Shoot the moon");
  });
});

describe("summarizeFlagged", () => {
  const report = sampleReport();
  const inThirdHand = (flagged: HandDecision) => ({ ...report, hand: { ...report.hand, handNumber: 2 }, flagged });

  it.each<[string, HandDecision]>([
    ["P3 played R14, hand 3 trick 4", { kind: "play", trickIndex: 3, seat: "S", cardId: "R14" }],
    ["P4 played ROOK, hand 3 trick 10", { kind: "play", trickIndex: 9, seat: "W", cardId: "ROOK" }],
    ["P4 bid 140, hand 3 bid 5", { kind: "bid", bidIndex: 4, seat: "W", action: "bid", amount: 140 }],
    ["P3 passed, hand 3 bid 2", { kind: "bid", bidIndex: 1, seat: "S", action: "pass" }],
    ["P2 shot the moon, hand 3 bid 1", { kind: "bid", bidIndex: 0, seat: "E", action: "moon", amount: 200 }],
    ["P2 chose Red as trump, hand 3", { kind: "trump", seat: "E", color: "Red" }],
  ])("reads %s", (text, flagged) => {
    expect(summarizeFlagged(inThirdHand(flagged))).toBe(text);
  });
});
