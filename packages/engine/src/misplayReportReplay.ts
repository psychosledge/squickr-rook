import type { GameCommand } from "./commands.js";
import { buildDeck } from "./deck.js";
import type { GameEvent } from "./events.js";
import { formatDecision } from "./handDecisionText.js";
import type { HandDecision, HandLog } from "./misplayReport.js";
import { applyEvent, INITIAL_STATE } from "./reducer.js";
import { BOT_PRESETS, OFFLINE_PLAYER_NAMES, SEAT_ORDER, leftOf } from "./types.js";
import type { GameState, PlayerInfo } from "./types.js";
import { validateCommand } from "./validator.js";

export type Failure = { ok: false; error: string };

type Step = { label: string; command: (state: GameState) => GameCommand; decision?: HandDecision };

export function rebuildPosition(
  hand: HandLog,
  flaggedText: string,
): { ok: true; position: GameState; flagged: HandDecision } | Failure {
  const flagged = hand.decisions.find((decision) => formatDecision(decision) === flaggedText);
  if (flagged === undefined) {
    return failure(`The flagged decision (${flaggedText}) isn't in this hand.`);
  }
  if (hand.players[flagged.seat] === "human") {
    return failure(`The flagged decision (${flaggedText}) was made by the human player.`);
  }
  if (!isFullDeal(hand)) return failure("The dealt hands and nest don't hold the 45 cards once each.");

  let state = startOfHand(hand);
  let position = state;
  let bidCount = 0;
  for (const { label, command, decision } of replaySteps(hand)) {
    if (decision === flagged) position = state;
    if (decision !== undefined && !isInPlace(decision, state, bidCount)) {
      return failure(`The hand can't be replayed at ${label}: it is out of order.`);
    }
    if (decision?.kind === "bid") bidCount++;

    const result = validateCommand(state, command(state), hand.rules);
    if (!result.ok) return failure(`The hand can't be replayed at ${label}: ${result.error}`);
    state = result.events.filter(isWithinHand).reduce(applyEvent, state);
  }

  return { ok: true, position, flagged };
}

function replaySteps(hand: HandLog): Step[] {
  const steps = hand.decisions.map(
    (decision): Step => ({
      label: formatDecision(decision),
      command: () => commandFor(decision),
      decision,
    }),
  );
  const trumpIndex = hand.decisions.findIndex((decision) => decision.kind === "trump");
  if (trumpIndex === -1 && hand.discards.length === 0) return steps;

  const bidWinner = (state: GameState) => state.bidder ?? hand.dealer;
  const nestSteps: Step[] = [
    { label: "taking the nest", command: (state) => ({ type: "TakeNest", seat: bidWinner(state) }) },
    ...hand.discards.map(
      (cardId): Step => ({
        label: `discard ${cardId}`,
        command: (state) => ({ type: "DiscardCard", seat: bidWinner(state), cardId }),
      }),
    ),
  ];
  steps.splice(trumpIndex === -1 ? steps.length : trumpIndex, 0, ...nestSteps);
  return steps;
}

function commandFor(decision: HandDecision): GameCommand {
  const { seat } = decision;
  switch (decision.kind) {
    case "bid":
      if (decision.action === "pass") return { type: "PassBid", seat };
      return decision.action === "moon"
        ? { type: "ShootMoon", seat }
        : { type: "PlaceBid", seat, amount: decision.amount };
    case "trump":
      return { type: "SelectTrump", seat, color: decision.color };
    case "play":
      return { type: "PlayCard", seat, cardId: decision.cardId };
  }
}

function isInPlace(decision: HandDecision, state: GameState, bidCount: number): boolean {
  if (decision.kind === "bid") return decision.bidIndex === bidCount;
  if (decision.kind === "play") return decision.trickIndex === state.tricksPlayed;
  return true;
}

function isWithinHand(event: GameEvent): boolean {
  return (
    event.type !== "HandScored" && event.type !== "GameFinished" && event.type !== "HandStarted"
  );
}

function isFullDeal(hand: HandLog): boolean {
  const dealt = [...SEAT_ORDER.flatMap((seat) => hand.dealtHands[seat]), ...hand.nest];
  return (
    SEAT_ORDER.every((seat) => hand.dealtHands[seat].length === 10) &&
    dealt.sort().join() === buildDeck().sort().join()
  );
}

function startOfHand(hand: HandLog): GameState {
  return {
    ...INITIAL_STATE,
    phase: "bidding",
    rules: hand.rules,
    players: SEAT_ORDER.map((seat): PlayerInfo => {
      const player = hand.players[seat];
      const name = OFFLINE_PLAYER_NAMES[seat];
      return player === "human"
        ? { seat, name, kind: "human" }
        : { seat, name, kind: "bot", botProfile: BOT_PRESETS[player] };
    }),
    handNumber: hand.handNumber,
    dealer: hand.dealer,
    activePlayer: leftOf(hand.dealer),
    hands: hand.dealtHands,
    nest: hand.nest,
    scores: hand.startingScores,
  };
}

export function failure(error: string): Failure {
  return { ok: false, error };
}
