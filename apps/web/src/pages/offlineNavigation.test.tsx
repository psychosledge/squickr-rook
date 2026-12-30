import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { createMemoryRouter } from "react-router";
import type { NavigateOptions } from "react-router";
import { DELAY, setUpPausableTable, store, tableSnapshot } from "@/store/gameStore.pause.fixtures";
import { collectRenderedTree, findByType, flattenRenderedText } from "@/utils/reactTree.fixtures";
import LobbyPage from "./LobbyPage";
import SetupPage from "./SetupPage";

const fake = vi.hoisted(() => ({
  navigate: (() => {}) as (to: string, options?: NavigateOptions) => unknown,
}));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return { ...actual, useState: <T,>(initial: T) => [initial, () => {}], useEffect: (run: () => void) => run() };
});

vi.mock("react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router")>();
  return { ...actual, useNavigate: () => fake.navigate };
});

vi.mock("@/store/gameStore", async (importOriginal) => {
  const { useGameStore: real } = await importOriginal<typeof import("@/store/gameStore")>();
  const readWithoutSubscribing = (selector: (s: unknown) => unknown) => selector(real.getState());
  return { useGameStore: Object.assign(readWithoutSubscribing, real) };
});

vi.mock("@/store/misplayReportStore", () => ({
  useMisplayReportStore: (selector: (s: unknown) => unknown) => selector({ saved: [] }),
}));

const pages: Record<string, () => ReactNode> = { "/": LobbyPage, "/setup": SetupPage, "/game": () => null };

let router: ReturnType<typeof createMemoryRouter>;

const path = () => router.state.location.pathname;
const goBack = () => router.navigate(-1);

function buttonsOnPage() {
  return findByType(collectRenderedTree(pages[path()]!()).elements, "button");
}

function tap(label: string) {
  const button = buttonsOnPage().find((el) => flattenRenderedText(el) === label);
  expect(button, `"${label}" on ${path()}`).toBeDefined();
  (button!.props as { onClick: () => void }).onClick();
}

const gameSnapshot = () => ({ ...tableSnapshot(), gameId: store().gameId });

setUpPausableTable();

beforeEach(() => {
  vi.stubGlobal("__APP_VERSION__", "9.8.7");
  router = createMemoryRouter(Object.keys(pages).map((p) => ({ path: p, element: null })));
  fake.navigate = (to, options) => router.navigate(to, options);
});

afterEach(() => {
  router.dispose();
});

function startFromLobby() {
  tap("New Game");
  tap("Start Game");
  expect(path()).toBe("/game");
}

describe("leaving the offline table", () => {
  it("opens the lobby with one back press after Start Game", async () => {
    startFromLobby();

    await goBack();

    expect(path()).toBe("/");
  });

  it("opens the lobby with one back press after Continue", async () => {
    startFromLobby();
    await goBack();
    tap("Continue");
    expect(path()).toBe("/game");

    await goBack();

    expect(path()).toBe("/");
  });

  it("opens the lobby with one back press after backing out of Game Setup and continuing", async () => {
    startFromLobby();
    await goBack();
    tap("New Game");
    tap("← Back");
    tap("Continue");
    expect(path()).toBe("/game");

    await goBack();

    expect(path()).toBe("/");
  });
});

describe("continuing from the lobby", () => {
  it("returns to the same game, and the waiting bot acts once on its original schedule", async () => {
    startFromLobby();
    vi.advanceTimersByTime(DELAY - 100);
    const before = gameSnapshot();
    await goBack();

    tap("Continue");

    expect(gameSnapshot()).toEqual(before);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(100);
    expect(store().eventLog).toHaveLength(before.eventLog.length + 1);
  });
});

describe("New Game with a game in progress", () => {
  it("opens Game Setup and keeps the old game when the player backs out", async () => {
    startFromLobby();
    await goBack();
    const before = gameSnapshot();

    tap("New Game");
    buttonsOnPage();
    expect(path()).toBe("/setup");
    tap("Hard");
    tap("← Back");

    expect(path()).toBe("/");
    expect(gameSnapshot()).toEqual(before);
    tap("Continue");
    expect(path()).toBe("/game");
  });

  it("replaces the old game and its waiting bot turn on Start Game", async () => {
    startFromLobby();
    vi.advanceTimersByTime(DELAY - 100);
    const oldGameId = store().gameId;
    await goBack();

    startFromLobby();

    expect(store().gameId).not.toBe(oldGameId);
    expect(store().eventLog.map((e) => e.type)).toEqual(["GameStarted"]);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(DELAY - 1);
    expect(store().eventLog).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(store().eventLog).toHaveLength(2);
  });
});
