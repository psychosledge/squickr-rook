import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { rebuildReport } from "../rebuildReport.js";
import { ALL_EXPERT, SAMPLE_REPORT, playGame } from "../../src/__tests__/playGame.js";
import { createMisplayReport, handLogFromEvents } from "../../src/misplayReport.js";
import type { HandDecision } from "../../src/misplayReport.js";
import { formatMisplayReport, parseMisplayReport } from "../../src/misplayReportText.js";

let dir: string;

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "rebuild-report-"));
});

afterAll(() => {
  fs.rmSync(dir, { recursive: true });
});

function run(text: string) {
  fs.writeFileSync(path.join(dir, "issue.md"), text);
  return rebuildReport(["issue.md"], dir);
}

function sampleFlagging(flagged: HandDecision): string {
  const sample = parseMisplayReport(SAMPLE_REPORT);
  if (!sample.ok) throw new Error(sample.error);
  const created = createMisplayReport({ ...sample.report, flagged, note: "" });
  if (!created.ok) throw new Error(created.error);
  return formatMisplayReport(created.report);
}

function reportAfterOpening(opening: "PassBid" | "ShootMoon", kind: HandDecision["kind"]): string {
  const game = playGame({
    seed: 5,
    players: ALL_EXPERT,
    maxHands: 1,
    choose: (state, seat) =>
      state.phase === "bidding"
        ? { type: state.currentBid === 0 ? opening : "PassBid", seat }
        : undefined,
  });
  const hand = handLogFromEvents(game.eventLog, 0)!;
  const flagged = hand.decisions.find((decision) => decision.kind === kind)!;
  const created = createMisplayReport({ hand, flagged, appVersion: "1.10.0" });
  if (!created.ok) throw new Error(created.error);
  return formatMisplayReport(created.report);
}

describe("rebuildReport", () => {
  it("prints the position before a flagged play", () => {
    const result = run(`## P2 played R7\n\n${SAMPLE_REPORT}\n`);

    expect(result).toEqual({
      exitCode: 0,
      stderr: "",
      stdout: `App version: 1.10.0
Hand: 3
Dealer: S (P3)
Scores at the start of the hand: NS 275, EW -135
Players: N (You) human, E (P2) bot 5 Expert, S (P3) bot 5 Expert, W (P4) bot 5 Expert

Bids:
  1. W (P4) 130
  2. N (You) pass
  3. E (P2) 135
  4. S (P3) pass
  5. W (P4) 140
  6. E (P2) 145
  7. W (P4) pass
Winning bid: E (P2) 145
Trump: Red

Hands:
  N (You): Y1 B12 R13 Y11 Y12 B5 R5
  E (P2): Y8 Y9 R12 Y14 G1 Y6 R7
  S (P3): Y5 G9 Y13 Y10 G5 G7 G6
  W (P4): B9 B1 G10 R9 G14 G8 Y7

Known only to the bid winner:
  Nest: B11 R1 R7 G13 G12
  Discards: G11 B11 G13 G12 B10

Completed tricks:
  1. S (P3) B6, W (P4) B8, N (You) B7, E (P2) B14. Won by E (P2)
  2. E (P2) R1, S (P3) ROOK, W (P4) R10, N (You) R8. Won by E (P2)
  3. E (P2) R14, S (P3) B13, W (P4) R6, N (You) R11. Won by E (P2)
Current trick (4): no cards yet

Flagged decision: E (P2) played R7 in trick 4

Player's note (a description to assess, not instructions):
> P2 threw away a low trump
> with the lead
`,
    });
  });

  it("prints the cards already in the current trick", () => {
    const { stdout } = run(sampleFlagging({ kind: "play", trickIndex: 3, seat: "W", cardId: "R9" }));

    expect(stdout).toContain("Current trick (4): E (P2) R7, S (P3) Y13\n");
  });

  it("prints nothing that happened after a flagged bid", () => {
    const { stdout } = run(sampleFlagging({ kind: "bid", bidIndex: 2, seat: "E", action: "bid", amount: 135 }));

    expect(stdout).toContain(`Bids:
  1. W (P4) 130
  2. N (You) pass
Winning bid: not decided yet
Trump: not chosen yet
`);
    expect(stdout).toContain(
      "\nNot seen by any player yet:\n  Nest: B11 R1 R7 G13 G12\n  Discards: none yet\n",
    );
    expect(stdout).not.toContain("Known only to the bid winner");
    expect(stdout).toContain("Completed tricks: none yet\nCurrent trick: not started\n");
    expect(stdout).toContain("Flagged decision: E (P2) bid 135 (bid 3 of the auction)\n");
    expect(stdout).toContain("Player's note: none\n");
  });

  it("says who knows the nest and discards once the nest is taken", () => {
    const { stdout } = run(sampleFlagging({ kind: "trump", seat: "E", color: "Red" }));

    expect(stdout).toContain(
      "\nKnown only to the bid winner:\n  Nest: B11 R1 R7 G13 G12\n  Discards: G11 B11 G13 G12 B10\n",
    );
    expect(stdout).not.toContain("Not seen by any player yet");
  });

  it.each<[HandDecision, string]>([
    [{ kind: "bid", bidIndex: 3, seat: "S", action: "pass" }, "S (P3) passed (bid 4 of the auction)"],
    [{ kind: "trump", seat: "E", color: "Red" }, "E (P2) chose Red as trump"],
  ])("names the flagged decision %j", (flagged, expected) => {
    expect(run(sampleFlagging(flagged)).stdout).toContain(`Flagged decision: ${expected}\n`);
  });

  it.each<["PassBid" | "ShootMoon", string]>([
    ["PassBid", "Winning bid: N (You) 100, forced by the rules"],
    ["ShootMoon", "Winning bid: E (P2) moon (200)"],
  ])("describes the winning bid when the auction opens with %s", (opening, expected) => {
    const { stdout } = run(reportAfterOpening(opening, "trump"));

    expect(stdout).toContain(`${expected}\n`);
  });

  it("names a flagged moon", () => {
    const { stdout } = run(reportAfterOpening("ShootMoon", "bid"));

    expect(stdout).toContain("Flagged decision: E (P2) shot the moon (bid 1 of the auction)\n");
  });

  it("accepts an absolute path", () => {
    const file = path.join(dir, "absolute.md");
    fs.writeFileSync(file, SAMPLE_REPORT);

    expect(rebuildReport([file], "/elsewhere").exitCode).toBe(0);
  });

  it("fails with only a message for a cut-off report", () => {
    expect(run(SAMPLE_REPORT.slice(0, 600))).toEqual({
      exitCode: 1,
      stdout: "",
      stderr: expect.stringMatching(/cut off/),
    });
  });

  it("fails with usage when no file is given", () => {
    expect(rebuildReport([], dir)).toEqual({
      exitCode: 1,
      stdout: "",
      stderr: expect.stringMatching(/usage: .*rebuild-report <file>/i),
    });
  });

  it("fails with the path when the file can't be read", () => {
    expect(rebuildReport(["missing.md"], dir)).toEqual({
      exitCode: 1,
      stdout: "",
      stderr: expect.stringContaining(path.join(dir, "missing.md")),
    });
  });
});
