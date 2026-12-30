import { describe, it, expect } from "vitest";
import { INITIAL_STATE } from "@rook/engine";
import { gameStarted, setUpPausableTable, store } from "@/store/gameStore.pause.fixtures";
import { playUntil, startExpertGame } from "@/store/misplayReport.fixtures";
import { handUnderReview } from "./handUnderReview";

setUpPausableTable();

const review = () => handUnderReview(store());

describe("handUnderReview", () => {
  it("is the hand in play, with its current trick", () => {
    startExpertGame(3);
    playUntil(() => store().gameState!.handNumber === 1 && store().gameState!.tricksPlayed === 4);

    expect(review()).toMatchObject({ hand: { handNumber: 1 }, currentTrick: 4 });
  });

  it("is still in play while the tenth trick is on the table", () => {
    startExpertGame(3);
    playUntil(() => store().gameState!.tricksPlayed === 9 && store().gameState!.currentTrick.length === 4);

    expect(review()).toMatchObject({ hand: { handNumber: 0 }, currentTrick: 9 });
  });

  it("is the finished hand on the result screen, with the next hand already dealt", () => {
    startExpertGame(3);
    playUntil(() => store().overlay === "hand-result" && store().pendingHandScore!.hand === 1);
    expect(store().gameState!.handNumber).toBe(2);

    expect(review()).toMatchObject({ hand: { handNumber: 1 }, currentTrick: null });
  });

  it("is the last hand on the result screen when the game is over", () => {
    startExpertGame(3);
    playUntil(() => store().overlay === "hand-result" && store().gameState!.phase === "finished");
    const lastHand = store().gameState!.handNumber;
    expect(lastHand).toBeGreaterThan(0);

    expect(review()).toMatchObject({ hand: { handNumber: lastHand }, currentTrick: null });
  });

  it("moves to the next hand once the player continues", () => {
    startExpertGame(3);
    playUntil(() => store().overlay === "hand-result");

    store().acknowledgeHandResult();

    expect(review()).toMatchObject({ hand: { handNumber: 1 }, currentTrick: 0 });
  });

  it("is null without a game or without the hand in the log", () => {
    expect(review()).toBeNull();
    const table = { gameState: INITIAL_STATE, pendingHandScore: null };
    expect(handUnderReview({ ...table, eventLog: [], overlay: "none" })).toBeNull();
  });

  it("is null on the result screen without a finished hand", () => {
    const table = { eventLog: [gameStarted("N")], gameState: INITIAL_STATE, pendingHandScore: null };
    expect(handUnderReview({ ...table, overlay: "none" })).not.toBeNull();

    expect(handUnderReview({ ...table, overlay: "hand-result" })).toBeNull();
  });
});
