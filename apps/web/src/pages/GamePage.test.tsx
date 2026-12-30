import { describe, it, expect, vi, beforeEach } from "vitest";
import type { GameState, HandScore } from "@rook/engine";
import { useGameStore } from "@/store/gameStore";
import { store } from "@/store/gameStore.pause.fixtures";
import GameOverScreen from "@/components/GameOverScreen/GameOverScreen";
import GameTable from "@/components/GameTable/GameTable";
import HandHistoryModal from "@/components/HandHistoryModal/HandHistoryModal";
import HandResultOverlay from "@/components/HandResultOverlay/HandResultOverlay";
import LastTrickOverlay from "@/components/LastTrickOverlay/LastTrickOverlay";
import GamePage, { GameOverlayLayer } from "./GamePage";
import { propsOf, setUpGamePage, showTable } from "./GamePage.fixtures";

const fake = vi.hoisted(() => ({ navigate: vi.fn() }));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useState: <T,>(initial: T) => [initial, () => {}],
    useEffect: () => {},
  };
});

vi.mock("react-router", () => ({
  useNavigate: () => fake.navigate,
  useLocation: () => ({ key: "first" }),
}));

vi.mock("@/store/gameStore", async (importOriginal) => {
  const { useGameStore: real } = await importOriginal<typeof import("@/store/gameStore")>();
  const readWithoutSubscribing = (selector: (s: unknown) => unknown) => selector(real.getState());
  return { useGameStore: Object.assign(readWithoutSubscribing, real) };
});

setUpGamePage();

beforeEach(() => {
  fake.navigate.mockClear();
});

describe("GamePage wiring to its screens", () => {
  function renderLastTrick(onCloseLastTrick = vi.fn()) {
    showTable("none");
    const gameState: GameState = {
      ...store().gameState!,
      completedTricks: [{ plays: [{ seat: "E", cardId: "R6" }], winner: "E", leadColor: "Red" }],
    };
    return GameOverlayLayer({ gameState, showLastTrick: true, onCloseLastTrick, onPlayAgain: vi.fn() });
  }

  it("labels the bots' difficulty on the table", () => {
    showTable("none");

    expect(propsOf(GamePage(), GameTable).difficultyLabels).toEqual({ E: "Normal", S: "Normal", W: "Normal" });
  });

  it.each([
    { name: "hand result", overlay: "hand-result" as const, component: HandResultOverlay },
    { name: "game over", overlay: "game-over" as const, component: GameOverScreen },
  ])("names the seats on the $name screen, so partners are You & P3 and P2 & P4", ({ overlay, component }) => {
    showTable(overlay);

    const { seatNames } = propsOf(GamePage(), component);

    expect(seatNames).toEqual({ N: "You", E: "P2", S: "P3", W: "P4" });
  });

  it("names the bidders in the mid-game hand history as on the table", () => {
    showTable("none");
    const handHistory = [{ hand: 0, bidder: "N" }, { hand: 1, bidder: "E" }] as HandScore[];
    useGameStore.setState({ gameState: { ...store().gameState!, handHistory }, historyModalOpen: true });

    const { rows } = propsOf(GamePage(), HandHistoryModal);

    expect(rows).toMatchObject([{ bidderLabel: "You" }, { bidderLabel: "P2" }]);
  });

  it("resets the game and goes to the lobby on Play Again", () => {
    showTable("game-over");

    (propsOf(GamePage(), GameOverScreen).onPlayAgain as () => void)();

    expect(store().gameState).toBeNull();
    expect(store().overlay).toBe("none");
    expect(fake.navigate).toHaveBeenCalledExactlyOnceWith("/");
  });

  it("closes the last trick through onCloseLastTrick", () => {
    const onCloseLastTrick = vi.fn();

    (propsOf(renderLastTrick(onCloseLastTrick), LastTrickOverlay).onClose as () => void)();

    expect(onCloseLastTrick).toHaveBeenCalledOnce();
  });

  it("names the seats on the last trick", () => {
    expect(propsOf(renderLastTrick(), LastTrickOverlay).seatNames).toEqual({ N: "You", E: "P2", S: "P3", W: "P4" });
  });
});
