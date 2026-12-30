import { describe, it, expect, vi } from "vitest";
import { store } from "@/store/gameStore.pause.fixtures";
import { playUntil, startExpertGame } from "@/store/misplayReport.fixtures";
import { savedReports, setUpSavedReports } from "@/store/savedMisplayReports.fixtures";
import ReportMisplayOverlay from "@/components/ReportMisplayOverlay/ReportMisplayOverlay";
import type { ReportMisplayOverlayProps } from "@/components/ReportMisplayOverlay/ReportMisplayOverlay";
import GamePage from "./GamePage";
import { propsOf, setUpGamePage } from "./GamePage.fixtures";

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useState: <T,>(initial: T) => [initial, () => {}],
    useEffect: () => {},
  };
});

vi.mock("react-router", () => ({
  useNavigate: () => () => {},
  useLocation: () => ({ key: "first" }),
}));

vi.mock("@/store/gameStore", async (importOriginal) => {
  const { useGameStore: real } = await importOriginal<typeof import("@/store/gameStore")>();
  const readWithoutSubscribing = (selector: (s: unknown) => unknown) => selector(real.getState());
  return { useGameStore: Object.assign(readWithoutSubscribing, real) };
});

setUpGamePage();
setUpSavedReports();

describe("GamePage flag screen", () => {
  const cardsIn = (shown: unknown) => JSON.stringify(shown).match(/\b(?:ROOK|[BRGY]\d+)\b/g) ?? [];
  const flagScreenProps = () => propsOf(GamePage(), ReportMisplayOverlay) as ReportMisplayOverlayProps;

  it("saves the offered play to the phone and passes the outcome back", () => {
    startExpertGame(1);
    playUntil(() => store().gameState!.currentTrick.some(({ seat }) => seat !== "N"));
    store().openFlagScreen();
    const { decisionGroups, saveStatus, onSave } = flagScreenProps();
    expect(saveStatus).toBe("idle");
    const offered = decisionGroups[0]!.decisions[0]!;

    onSave(offered, "why?");

    expect(savedReports()).toHaveLength(1);
    expect(savedReports()[0]!.report).toMatchObject({ flagged: offered, note: "why?" });
    expect(flagScreenProps().saveStatus).toBe("saved");
  });

  it.each(["pass", "highest"] as const)(
    "is given only cards already played until the result screen, in hands where the player bids %s",
    (playerBid) => {
      startExpertGame(4);
      const bidders = new Set<string>();
      const titles = new Set<string>();
      let mostShown = 0;

      playUntil(() => {
        const { eventLog, gameState } = store();
        const { handNumber, bidder } = gameState!;
        const played = eventLog.flatMap((e) =>
          e.type === "CardPlayed" && e.handNumber === handNumber ? [e.cardId] : [],
        );
        if (store().overlay === "hand-result") return false;
        store().openFlagScreen();
        if (!store().flagScreenOpen) return true;
        const props = flagScreenProps();
        const shown = cardsIn(props);
        store().closeFlagScreen();

        expect(played).toEqual(expect.arrayContaining(shown));
        expect(props.finishedHand).toBeNull();
        props.decisionGroups.forEach(({ title }) => titles.add(title));
        if (bidder) bidders.add(bidder);
        mostShown = Math.max(mostShown, shown.length);
        return handNumber === 2;
      }, playerBid);

      expect(mostShown).toBe(6);
      expect(bidders.has("N")).toBe(playerBid === "highest");
      expect(titles).toEqual(new Set(["Bids", "Current trick", "Previous trick", ...(playerBid === "pass" ? ["Trump"] : [])]));
    },
  );

  it("is given only the finished hand's dealt cards and final trick, with the next hand dealt", () => {
    startExpertGame(4);
    const { hands: dealt, scores } = store().gameState!;
    playUntil(() => store().overlay === "hand-result");
    const { gameState, eventLog } = store();
    expect(gameState!.handNumber).toBe(1);
    expect(gameState!.hands).not.toEqual(dealt);
    const finalTrick = eventLog.flatMap((e) =>
      e.type === "CardPlayed" && e.trickIndex === 9 && e.seat !== "N" ? [e.cardId] : [],
    );
    store().openFlagScreen();

    const { decisionGroups, finishedHand, ...rest } = flagScreenProps();

    expect(finishedHand!.startingScores).toEqual(scores);
    for (const { seat, cards } of finishedHand!.seats) {
      expect([...cards].sort()).toEqual([...dealt[seat]].sort());
    }
    expect(cardsIn(finishedHand)).toHaveLength(40);
    expect(cardsIn(decisionGroups)).toEqual(finalTrick);
    expect(cardsIn(rest)).toEqual([]);
  });
});
