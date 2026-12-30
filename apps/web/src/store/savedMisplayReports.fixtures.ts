import { afterEach, beforeEach, expect, vi } from "vitest";
import { INITIAL_STATE, applyEvent, parseMisplayReport } from "@rook/engine";
import type { GameEvent, GameState, HandDecision } from "@rook/engine";
import { installWorkingStorage, restoreStorage } from "@/utils/storage.fixtures";
import { store } from "./gameStore.pause.fixtures";
import { useMisplayReportStore } from "./misplayReportStore";

const BID_EVENTS: GameEvent["type"][] = ["BidPlaced", "BidPassed", "MoonDeclared"];

let storage: Map<string, string>;

/** Gives every test in the calling file empty phone storage and a stubbed app version. */
export function setUpSavedReports() {
  beforeEach(() => {
    storage = installWorkingStorage();
    useMisplayReportStore.setState({ saved: [], unreadableIds: [] });
    vi.stubGlobal("__APP_VERSION__", "9.8.7");
  });

  afterEach(restoreStorage);
}

export const phoneStorage = () => storage;

export const savedReports = () => useMisplayReportStore.getState().saved;

export function rebuiltFromStorage() {
  const [stored] = [...storage.values()];
  const { text } = JSON.parse(stored!) as { text: string };
  const parsed = parseMisplayReport(text);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed;
}

function positionBefore(flagged: HandDecision, handNumber: number): GameState {
  let state = INITIAL_STATE;
  let bidIndex = 0;
  for (const event of store().eventLog) {
    if ("handNumber" in event && event.handNumber === handNumber) {
      if (isDecision(event, flagged, bidIndex)) return state;
      if (BID_EVENTS.includes(event.type)) bidIndex++;
    }
    state = applyEvent(state, event);
  }
  throw new Error("the decision isn't in the log");
}

function isDecision(event: GameEvent, flagged: HandDecision, bidIndex: number): boolean {
  switch (flagged.kind) {
    case "bid":
      return BID_EVENTS.includes(event.type) && bidIndex === flagged.bidIndex;
    case "trump":
      return event.type === "TrumpSelected";
    case "play":
      return event.type === "CardPlayed" && event.trickIndex === flagged.trickIndex && event.seat === flagged.seat;
  }
}

/** A report leaves these fields out, and no bot reads them. */
const withoutUnreported = (state: GameState) => ({ ...state, seed: 0, version: 0, handHistory: [] });

/** Saves from the flag screen, and checks the stored text against the event log. */
export function expectSavedPosition(flagged: HandDecision, handNumber: number): GameState {
  storage.clear();
  store().openFlagScreen();
  store().saveMisplayReport(flagged, "");
  expect(store().misplaySaveStatus).toBe("saved");
  store().closeFlagScreen();

  const { report, position } = rebuiltFromStorage();
  expect(report.flagged).toEqual(flagged);
  expect(report.hand.handNumber).toBe(handNumber);
  expect(withoutUnreported(position)).toEqual(withoutUnreported(positionBefore(flagged, handNumber)));
  return position;
}
