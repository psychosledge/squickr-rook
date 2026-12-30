import { describe, it, expect, vi } from "vitest";
import { handLogFromEvents } from "@rook/engine";
import type { HandDecision } from "@rook/engine";
import { LONG_WAIT, setUpPausableTable, store, tableSnapshot } from "./gameStore.pause.fixtures";
import { playUntil, startExpertGame } from "./misplayReport.fixtures";
import { expectSavedPosition, rebuiltFromStorage, savedReports, setUpSavedReports } from "./savedMisplayReports.fixtures";

setUpPausableTable();
setUpSavedReports();

const onResultOfHand = (handNumber: number) => () =>
  store().overlay === "hand-result" && store().pendingHandScore!.hand === handNumber;

function finalTrickBotPlays(handNumber: number): HandDecision[] {
  return handLogFromEvents(store().eventLog, handNumber)!.decisions.filter(
    (d) => d.kind === "play" && d.trickIndex === 9 && d.seat !== "N",
  );
}

describe("a report saved from the hand result screen", () => {
  it("rebuilds the finished hand's final trick when the next hand is already dealt", () => {
    startExpertGame(3);
    playUntil(onResultOfHand(1));
    expect(store().gameState!.handNumber).toBe(2);
    const plays = finalTrickBotPlays(1);
    expect(plays).toHaveLength(3);

    plays.forEach((play) => expectSavedPosition(play, 1));
  });

  it("holds the finished hand's cards and starting scores", () => {
    startExpertGame(3);
    playUntil(() => store().gameState!.handNumber === 1);
    playUntil(() => store().overlay === "bidding");
    const { hands, scores } = store().gameState!;
    expect(scores).not.toEqual({ NS: 0, EW: 0 });
    playUntil(onResultOfHand(1));
    store().openFlagScreen();

    store().saveMisplayReport(finalTrickBotPlays(1)[0]!, "");

    expect(savedReports()).toHaveLength(1);
    const { hand } = rebuiltFromStorage().report;
    expect(hand.dealtHands).toEqual(hands);
    expect(hand.startingScores).toEqual(scores);
  });

  it.each(["save", "cancel"])("returns to the result on %s, and the next hand waits for the player", (ending) => {
    startExpertGame(3);
    playUntil(onResultOfHand(1));
    const before = tableSnapshot();
    store().openFlagScreen();
    if (ending === "save") {
      store().saveMisplayReport(finalTrickBotPlays(1)[0]!, "");
      expect(store().misplaySaveStatus).toBe("saved");
    }

    store().closeFlagScreen();

    vi.advanceTimersByTime(LONG_WAIT);
    expect(tableSnapshot()).toEqual(before);
    expect(store().overlay).toBe("hand-result");

    store().acknowledgeHandResult();
    expect(store().overlay).toBe("bidding");
    expect(store().gameState!.handNumber).toBe(2);
  });
});
