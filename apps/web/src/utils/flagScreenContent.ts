import { SEAT_ORDER } from "@rook/engine";
import type { CardId, GameEvent, HandDecision, HandLog, Seat, Team } from "@rook/engine";
import { handUnderReview } from "./handUnderReview";
import type { ReviewedTable } from "./handUnderReview";
import { sortHand } from "./sortHand";

const FINAL_TRICK = 9;

export type BidDecision = Extract<HandDecision, { kind: "bid" }>;

export type DecisionGroup = {
  title: "Current trick" | "Previous trick" | "Final trick" | "Trump" | "Bids";
  decisions: HandDecision[];
};

export type FinishedHand = {
  startingScores: Record<Team, number>;
  seats: { seat: Seat; cards: CardId[]; bids: BidDecision[]; forcedBid: number | null }[];
};

export type FlagScreenContent = { decisionGroups: DecisionGroup[]; finishedHand: FinishedHand | null };

/** The nest and discards are never identified, and no unplayed card is included before the hand result screen. */
export function flagScreenContent(table: ReviewedTable): FlagScreenContent {
  const review = handUnderReview(table);
  if (review === null) return { decisionGroups: [], finishedHand: null };

  const { hand, currentTrick } = review;
  const botDecisions = hand.decisions.filter(({ seat }) => hand.players[seat] !== "human");
  return {
    decisionGroups: [
      ...(currentTrick === null
        ? [{ title: "Final trick" as const, decisions: playsIn(botDecisions, FINAL_TRICK) }]
        : tricksInPlay(botDecisions, currentTrick)),
      ...groupUnlessEmpty("Trump", botDecisions.filter(({ kind }) => kind === "trump")),
      ...groupUnlessEmpty("Bids", botDecisions.filter(isBid)),
    ],
    finishedHand: currentTrick === null ? summarize(hand, table.eventLog) : null,
  };
}

/** Unique within a hand. */
export function decisionKey(decision: HandDecision): string {
  switch (decision.kind) {
    case "bid":
      return `bid-${decision.bidIndex}`;
    case "trump":
      return "trump";
    case "play":
      return `play-${decision.trickIndex}-${decision.seat}`;
  }
}

function tricksInPlay(botDecisions: HandDecision[], currentTrick: number): DecisionGroup[] {
  const current = playsIn(botDecisions, currentTrick);
  const previous = playsIn(botDecisions, currentTrick - 1);
  if (previous.length === 0) return groupUnlessEmpty("Current trick", current);
  return [
    { title: "Current trick", decisions: current },
    { title: "Previous trick", decisions: previous },
  ];
}

function playsIn(decisions: HandDecision[], trickIndex: number): HandDecision[] {
  return decisions.filter((decision) => decision.kind === "play" && decision.trickIndex === trickIndex);
}

function groupUnlessEmpty(title: DecisionGroup["title"], decisions: HandDecision[]): DecisionGroup[] {
  return decisions.length === 0 ? [] : [{ title, decisions }];
}

function isBid(decision: HandDecision): decision is BidDecision {
  return decision.kind === "bid";
}

function summarize(hand: HandLog, eventLog: readonly GameEvent[]): FinishedHand {
  const { handNumber, startingScores, dealtHands, decisions } = hand;
  const [forced] = eventLog.flatMap((event) =>
    event.type === "BiddingComplete" && event.forced && event.handNumber === handNumber ? [event] : [],
  );
  return {
    startingScores,
    seats: SEAT_ORDER.map((seat) => ({
      seat,
      cards: sortHand(dealtHands[seat], null),
      bids: decisions.filter(isBid).filter((bid) => bid.seat === seat),
      forcedBid: forced?.winner === seat ? forced.amount : null,
    })),
  };
}
