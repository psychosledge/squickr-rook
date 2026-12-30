import { describe, it, expect, vi } from "vitest";
import { DELAY, setUpPausableTable, store } from "@/store/gameStore.pause.fixtures";
import { playUntil, sampleReport, startExpertGame } from "@/store/misplayReport.fixtures";
import { isHandInPlay } from "./handInPlay";

setUpPausableTable();

const sample = sampleReport();

function firstHandReport() {
  startExpertGame(3);
  return { gameId: store().gameId!, report: sample };
}

const tenthTrickIsDown = () =>
  store().gameState!.tricksPlayed === 9 && store().gameState!.currentTrick.length === 4;

describe("isHandInPlay", () => {
  it("is true from the deal until the tenth trick clears, then false on the hand result screen", () => {
    const saved = firstHandReport();
    expect(isHandInPlay(saved, store())).toBe(true);

    playUntil(tenthTrickIsDown);
    expect(isHandInPlay(saved, store())).toBe(true);

    vi.advanceTimersByTime(DELAY);
    expect(store().overlay).toBe("hand-result");
    expect(isHandInPlay(saved, store())).toBe(false);
  });

  it("stays false once the next hand is being played", () => {
    const saved = firstHandReport();
    playUntil(() => store().gameState!.handNumber === 1 && store().gameState!.phase === "playing");

    expect(isHandInPlay(saved, store())).toBe(false);
  });

  it("is false for a game's last hand on the result and game over screens", () => {
    startExpertGame(3);
    playUntil(() => store().gameState!.phase === "finished");
    const { gameId, gameState } = store();
    const saved = {
      gameId: gameId!,
      report: { ...sample, hand: { ...sample.hand, handNumber: gameState!.handNumber } },
    };
    expect(store().overlay).toBe("hand-result");
    expect(isHandInPlay(saved, store())).toBe(false);

    store().acknowledgeHandResult();

    expect(store().overlay).toBe("game-over");
    expect(isHandInPlay(saved, store())).toBe(false);
  });

  it("is false after a new game starts, and with no game", () => {
    const saved = firstHandReport();

    startExpertGame(4);
    expect(store().gameState!.handNumber).toBe(0);
    expect(isHandInPlay(saved, store())).toBe(false);

    store().resetGame();
    expect(isHandInPlay(saved, store())).toBe(false);
  });
});
