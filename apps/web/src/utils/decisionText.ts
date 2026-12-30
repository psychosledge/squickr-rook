import type { CardId, HandDecision, MisplayReport } from "@rook/engine";
import { getCardDisplay } from "./cardDisplay";
import type { BidDecision } from "./flagScreenContent";
import { getSeatLabel } from "./seatLabel";

export function describeDecision(decision: HandDecision): string {
  const name = getSeatLabel(decision.seat);
  switch (decision.kind) {
    case "bid":
      return `${name}: ${bidLabel(decision)}`;
    case "trump":
      return `${name} chose ${decision.color}`;
    case "play":
      return `${name} played ${describeCard(decision.cardId)}`;
  }
}

/** The flagged decision and where it happened, counting from 1, such as "P3 played R14, hand 3 trick 4". */
export function summarizeFlagged({ flagged, hand }: MisplayReport): string {
  const name = getSeatLabel(flagged.seat);
  const handPlace = `hand ${hand.handNumber + 1}`;
  switch (flagged.kind) {
    case "bid":
      return `${name} ${bidVerb(flagged)}, ${handPlace} bid ${flagged.bidIndex + 1}`;
    case "trump":
      return `${name} chose ${flagged.color} as trump, ${handPlace}`;
    case "play":
      return `${name} played ${flagged.cardId}, ${handPlace} trick ${flagged.trickIndex + 1}`;
  }
}

function bidVerb(bid: BidDecision): string {
  switch (bid.action) {
    case "bid":
      return `bid ${bid.amount}`;
    case "pass":
      return "passed";
    case "moon":
      return "shot the moon";
  }
}

export function bidLabel(bid: BidDecision): string {
  switch (bid.action) {
    case "bid":
      return String(bid.amount);
    case "pass":
      return "Pass";
    case "moon":
      return "Shoot the moon";
  }
}

export function describeCard(cardId: CardId): string {
  if (cardId === "ROOK") return "the Rook";
  const { colorName, label } = getCardDisplay(cardId);
  return `${colorName} ${label}`;
}
