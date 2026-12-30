import { describe, it, expect, vi } from "vitest";
import { DELAY, LONG_WAIT, store, eventsSince, setUpPausableTable } from "./gameStore.pause.fixtures";

setUpPausableTable();

describe("a bot turn still waiting from the old game", () => {
  it("is canceled when a new game starts, and the new game's first bot acts once", () => {
    store().startGame({ E: 5, S: 5, W: 5 });
    vi.advanceTimersByTime(DELAY - 100);

    store().startGame({ E: 5, S: 5, W: 5 });

    expect(vi.getTimerCount()).toBe(1);
    const logged = store().eventLog.length;
    vi.advanceTimersByTime(DELAY - 1);
    expect(eventsSince(logged)).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(eventsSince(logged)).toHaveLength(1);
    expect(eventsSince(logged)[0]).toMatchObject({ seat: "E" });
  });

  it("is canceled when the game is reset", () => {
    store().startGame({ E: 5, S: 5, W: 5 });
    expect(vi.getTimerCount()).toBe(1);

    store().resetGame();

    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(LONG_WAIT);
    expect(store().gameState).toBeNull();
    expect(store().eventLog).toEqual([]);
  });
});
