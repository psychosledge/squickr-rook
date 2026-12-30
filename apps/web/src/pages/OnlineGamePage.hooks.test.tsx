import { describe, it, expect, vi, beforeEach } from "vitest";
import { BOT_PRESETS, INITIAL_STATE } from "@rook/engine";
import type { PlayerInfo } from "@rook/engine";
import type { OnlineStoreState } from "@/store/onlineGameStore.types";
import OnlineGamePage, { OnlineGamePageView } from "./OnlineGamePage";

const fake = vi.hoisted(() => ({
  hookCalls: 0,
  previousRenderHookCount: null as number | null,
  store: {} as Record<string, unknown>,
}));

function countHook() {
  fake.hookCalls++;
  if (fake.previousRenderHookCount !== null && fake.hookCalls > fake.previousRenderHookCount) {
    throw new Error("Rendered more hooks than during the previous render.");
  }
}

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useState: <T,>(initial: T) => {
      countHook();
      return [initial, () => {}];
    },
    useEffect: () => {
      countHook();
    },
  };
});

vi.mock("react-router", () => ({
  useParams: () => ({ code: "ABCD" }),
  useNavigate: () => vi.fn(),
}));

vi.mock("@/store/onlineGameStore", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/store/onlineGameStore")>();
  return {
    ...actual,
    useOnlineGameStore: (selector: (s: Record<string, unknown>) => unknown) => selector(fake.store),
  };
});

function renderPage() {
  fake.hookCalls = 0;
  const output = OnlineGamePage();
  fake.previousRenderHookCount = fake.hookCalls;
  return output;
}

describe("OnlineGamePage — hook order across renders", () => {
  beforeEach(async () => {
    const { INITIAL_ONLINE_STATE } = await import("@/store/onlineGameStore");
    fake.previousRenderHookCount = null;
    fake.store = { ...INITIAL_ONLINE_STATE };
  });

  it("renders the game table after reconnect restores game state on a mid-game reload", () => {
    const reconnecting: Partial<OnlineStoreState> = { isReconnecting: true, gameState: null };
    Object.assign(fake.store, reconnecting);
    renderPage();

    const restored: Partial<OnlineStoreState> = {
      isReconnecting: false,
      lobbyPhase: "playing",
      mySeat: "N",
      _socket: {} as WebSocket,
      gameState: { ...INITIAL_STATE, phase: "playing", handNumber: 1 },
    };
    Object.assign(fake.store, restored);
    const output = renderPage();

    expect(output?.type).toBe(OnlineGamePageView);
  });
});

describe("OnlineGamePage — bot difficulty labels", () => {
  function labelsFor(players: PlayerInfo[]) {
    Object.assign(fake.store, {
      lobbyPhase: "playing",
      mySeat: "N",
      _socket: {} as WebSocket,
      gameState: { ...INITIAL_STATE, phase: "playing", players },
    });
    const output = renderPage();
    expect(output?.type).toBe(OnlineGamePageView);
    return (output!.props as { difficultyLabels: unknown }).difficultyLabels;
  }

  beforeEach(async () => {
    const { INITIAL_ONLINE_STATE } = await import("@/store/onlineGameStore");
    fake.previousRenderHookCount = null;
    fake.store = { ...INITIAL_ONLINE_STATE };
  });

  it("labels only bots that have a profile", () => {
    const labels = labelsFor([
      { seat: "N", name: "Ann", kind: "human" },
      { seat: "E", name: "Bot", kind: "bot", botProfile: BOT_PRESETS[5] },
      { seat: "S", name: "Bot", kind: "bot" },
      { seat: "W", name: "Bo", kind: "human", botProfile: BOT_PRESETS[1] },
    ]);

    expect(labels).toStrictEqual({ E: "Expert" });
  });

  it("passes an empty object when there are no players", () => {
    expect(labelsFor([])).toStrictEqual({});
  });
});
