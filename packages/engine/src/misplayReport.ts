import type { GameEvent } from "./events.js";
import { formatDecision } from "./handDecisionText.js";
import { failure, rebuildPosition } from "./misplayReportReplay.js";
import type { Failure } from "./misplayReportReplay.js";
import { APP_VERSION, cleanNote } from "./misplayReportText.js";
import { perSeat } from "./perSeat.js";
import { applyEvent, INITIAL_STATE } from "./reducer.js";
import type { BotDifficulty, CardId, Color, GameRules, GameState, Seat, Team } from "./types.js";

export const MAX_MISPLAY_NOTE_LENGTH = 500;

export type HandDecision =
  | { kind: "bid"; bidIndex: number; seat: Seat; action: "bid" | "moon"; amount: number }
  | { kind: "bid"; bidIndex: number; seat: Seat; action: "pass" }
  | { kind: "trump"; seat: Seat; color: Color }
  | { kind: "play"; trickIndex: number; seat: Seat; cardId: CardId };

export type HandLog = {
  handNumber: number;
  dealer: Seat;
  rules: GameRules;
  startingScores: Record<Team, number>;
  players: Record<Seat, "human" | BotDifficulty>;
  dealtHands: Record<Seat, CardId[]>;
  nest: CardId[];
  discards: CardId[];
  decisions: HandDecision[];
};

export type MisplayReport = {
  appVersion: string;
  hand: HandLog;
  flagged: HandDecision;
  note: string | null;
};

/** Returns null when the log doesn't hold that hand. */
export function handLogFromEvents(
  eventLog: readonly GameEvent[],
  handNumber: number,
): HandLog | null {
  let state = INITIAL_STATE;
  let hand: HandLog | null = null;
  let bidIndex = 0;

  for (const event of eventLog) {
    state = applyEvent(state, event);

    if (event.type === "GameStarted" || event.type === "HandStarted") {
      if (hand !== null) return hand;
      if (state.handNumber === handNumber) hand = startOfHandLog(state);
      continue;
    }
    if (hand === null) continue;

    if (event.type === "CardDiscarded") hand.discards.push(event.cardId);
    const decision = decisionFromEvent(event, bidIndex);
    if (decision === null) continue;
    hand.decisions.push(decision);
    if (decision.kind === "bid") bidIndex++;
  }

  return hand;
}

function decisionFromEvent(event: GameEvent, bidIndex: number): HandDecision | null {
  switch (event.type) {
    case "BidPlaced":
      return { kind: "bid", bidIndex, seat: event.seat, action: "bid", amount: event.amount };
    case "MoonDeclared":
      return { kind: "bid", bidIndex, seat: event.seat, action: "moon", amount: event.amount };
    case "BidPassed":
      return { kind: "bid", bidIndex, seat: event.seat, action: "pass" };
    case "TrumpSelected":
      return { kind: "trump", seat: event.seat, color: event.color };
    case "CardPlayed":
      return {
        kind: "play",
        trickIndex: event.trickIndex,
        seat: event.seat,
        cardId: event.cardId,
      };
    default:
      return null;
  }
}

function startOfHandLog(state: GameState): HandLog {
  return {
    handNumber: state.handNumber,
    dealer: state.dealer,
    rules: state.rules,
    startingScores: state.scores,
    players: perSeat((seat) => {
      const player = state.players.find((p) => p.seat === seat)!;
      return player.kind === "human" ? "human" : player.botProfile!.difficulty;
    }),
    dealtHands: state.hands,
    nest: state.nest,
    discards: [],
    decisions: [],
  };
}

/** Fails on an unusable app version or note, a decision that isn't a bot's in this hand, or a hand that can't be rebuilt. */
export function createMisplayReport(input: {
  hand: HandLog;
  flagged: HandDecision;
  appVersion: string;
  note?: string;
}): { ok: true; report: MisplayReport } | Failure {
  const { hand, flagged, appVersion } = input;

  if (!new RegExp(`^${APP_VERSION}$`).test(appVersion)) {
    return failure(`The app version ${JSON.stringify(appVersion)} has characters a report can't hold.`);
  }
  const note = cleanNote(input.note ?? "");
  if (note !== null && note.length > MAX_MISPLAY_NOTE_LENGTH) {
    return failure(`The note is longer than ${MAX_MISPLAY_NOTE_LENGTH} characters.`);
  }
  const rebuilt = rebuildPosition(hand, formatDecision(flagged));
  if (!rebuilt.ok) return rebuilt;

  return { ok: true, report: { appVersion, hand, flagged: rebuilt.flagged, note } };
}
