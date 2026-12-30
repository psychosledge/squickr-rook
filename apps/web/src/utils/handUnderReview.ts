import { handLogFromEvents } from "@rook/engine";
import type { HandLog } from "@rook/engine";
import type { AppState } from "@/store/gameStore.types";

export type ReviewedTable = Pick<AppState, "eventLog" | "gameState" | "overlay" | "pendingHandScore">;

/** `currentTrick` is a trick index, or null once the hand is finished. */
export type HandUnderReview = { hand: HandLog; currentTrick: number | null };

/** The finished hand on the hand result screen, otherwise the hand in play. Null when the log doesn't hold it. */
export function handUnderReview({
  eventLog,
  gameState,
  overlay,
  pendingHandScore,
}: ReviewedTable): HandUnderReview | null {
  if (gameState === null) return null;

  const isFinished = overlay === "hand-result";
  const handNumber = isFinished ? pendingHandScore?.hand : gameState.handNumber;
  if (handNumber === undefined) return null;

  const hand = handLogFromEvents(eventLog, handNumber);
  return hand && { hand, currentTrick: isFinished ? null : gameState.tricksPlayed };
}
