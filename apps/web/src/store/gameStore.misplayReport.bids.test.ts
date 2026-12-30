import { describe, it, expect } from "vitest";
import type { HandDecision } from "@rook/engine";
import { flagScreenContent } from "@/utils/flagScreenContent";
import { setUpPausableTable, store } from "./gameStore.pause.fixtures";
import { playUntil, startExpertGame } from "./misplayReport.fixtures";
import { expectSavedPosition, setUpSavedReports } from "./savedMisplayReports.fixtures";

setUpPausableTable();
setUpSavedReports();

const MOON_SEED = 31;

const offered = () => flagScreenContent(store()).decisionGroups.flatMap(({ decisions }) => decisions);

const isRaise = (d: HandDecision) => d.kind === "bid" && d.action === "bid";
const isPass = (d: HandDecision) => d.kind === "bid" && d.action === "pass";
const isMoon = (d: HandDecision) => d.kind === "bid" && d.action === "moon";
const isTrump = (d: HandDecision) => d.kind === "trump";
const isRepeat = (d: HandDecision, i: number, all: HandDecision[]) =>
  isRaise(d) && all.slice(0, i).some((earlier) => isRaise(earlier) && earlier.seat === d.seat);

describe("the position a saved bid or trump report rebuilds", () => {
  it.each([
    { name: "a bid", seed: 3, wanted: isRaise, phase: "bidding" },
    { name: "a repeat bid", seed: 3, wanted: isRepeat, phase: "bidding" },
    { name: "a pass", seed: 3, wanted: isPass, phase: "bidding" },
    { name: "a moon bid", seed: MOON_SEED, wanted: isMoon, phase: "bidding" },
    { name: "a trump choice", seed: 3, wanted: isTrump, phase: "trump" },
  ])("is the one the bot faced for $name, saved as soon as it is made", ({ seed, wanted, phase }) => {
    startExpertGame(seed);
    playUntil(() => offered().some(wanted));
    const flagged = offered().find(wanted)!;

    const position = expectSavedPosition(flagged, store().gameState!.handNumber);

    expect(position).toMatchObject({ phase, activePlayer: flagged.seat });
  });

  it.each([
    { name: "the next hand dealt", seed: 3, isOver: false },
    { name: "the game over after a moon", seed: MOON_SEED, isOver: true },
  ])("is right for everything offered on the hand result screen with $name", ({ seed, isOver }) => {
    startExpertGame(seed);
    playUntil(() => store().overlay === "hand-result");
    expect(store().gameState!.phase === "finished").toBe(isOver);
    const decisions = offered();
    expect(decisions.some(isPass)).toBe(true);
    expect(decisions.some(isTrump)).toBe(true);
    expect(decisions.some(isMoon)).toBe(isOver);

    decisions.forEach((flagged) => expectSavedPosition(flagged, 0));
  });
});
