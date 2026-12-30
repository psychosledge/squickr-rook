import { describe, it, expect } from "vitest";
import { bidLabel, describeDecision } from "./decisionText";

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
