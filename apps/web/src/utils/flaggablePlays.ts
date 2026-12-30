import { handLogFromEvents } from "@rook/engine";
import type { GameEvent, GameState, HandDecision } from "@rook/engine";

export type PlayDecision = Extract<HandDecision, { kind: "play" }>;
export type FlaggablePlays = { current: PlayDecision[]; previous: PlayDecision[] };

/** The bots' plays in the current and previous trick, in the order played. */
export function flaggablePlays(
  eventLog: readonly GameEvent[],
  { handNumber, tricksPlayed }: Pick<GameState, "handNumber" | "tricksPlayed">,
): FlaggablePlays {
  const hand = handLogFromEvents(eventLog, handNumber);
  const botPlaysIn = (trickIndex: number) =>
    (hand?.decisions ?? []).filter(
      (decision): decision is PlayDecision =>
        decision.kind === "play" &&
        decision.trickIndex === trickIndex &&
        hand?.players[decision.seat] !== "human",
    );
  return { current: botPlaysIn(tricksPlayed), previous: botPlaysIn(tricksPlayed - 1) };
}

/** Unique within a hand. */
export function decisionKey({ trickIndex, seat }: PlayDecision): string {
  return `${trickIndex}-${seat}`;
}
