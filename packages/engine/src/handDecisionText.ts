import type { HandDecision } from "./misplayReport.js";

export function formatDecision(decision: HandDecision): string {
  switch (decision.kind) {
    case "bid":
      return `bid ${decision.bidIndex + 1} ${decision.seat} ${bidText(decision)}`;
    case "trump":
      return `trump ${decision.seat} ${decision.color}`;
    case "play":
      return `trick ${decision.trickIndex + 1} ${decision.seat} ${decision.cardId}`;
  }
}

export function bidText(bid: Extract<HandDecision, { kind: "bid" }>): string {
  return bid.action === "bid" ? String(bid.amount) : bid.action;
}
