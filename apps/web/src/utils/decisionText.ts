import type { CardId, HandDecision } from "@rook/engine";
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
