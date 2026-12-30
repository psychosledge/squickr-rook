import type { StateCreator } from "zustand";
import { INITIAL_STATE, applyEvent, SEAT_TEAM, pointValue } from "@rook/engine";
import type { GameEvent, GameState, GameRules, Seat } from "@rook/engine";
import type { PlayAnnotation, BidEvent } from "../devLog";
import type { AppActions, AppStore } from "./gameStore.types";
import { getSeatLabel } from "@/utils/seatLabel";
import { isTrumpPulled } from "./gameStore.annotations";

export const HUMAN_SEAT: Seat = "N";

/**
 * Returns an announcement string for events that warrant one, or null otherwise.
 * Pure function — safe to test independently.
 */
function buildAnnouncementFromEvent(ev: GameEvent, _rules: GameRules): string | null {
  if (ev.type === "BiddingComplete") {
    const label = ev.winner === HUMAN_SEAT ? "You" : getSeatLabel(ev.winner);
    const moon = ev.shotMoon ? " — SHOOT THE MOON!" : "";
    return `${label} won the bid at ${ev.amount}${moon}`;
  }
  if (ev.type === "TrumpSelected") {
    const label = ev.seat === HUMAN_SEAT ? "You" : getSeatLabel(ev.seat);
    return `${label} chose ${ev.color} as trump`;
  }
  return null;
}

type EventActions = Pick<AppActions, "_applyEvents">;

export const createEventActions: StateCreator<AppStore, [], [], EventActions> = (set) => ({
  _applyEvents: (events) => {
    set((s) => {
      let gs: GameState = s.gameState ?? INITIAL_STATE;
      let pendingHandScore = s.pendingHandScore;
      let announcement = s.announcement;
      let gameOverReason = s.gameOverReason;
      for (const ev of events) {
        gs = applyEvent(gs, ev);
        if (ev.type === "GameStarted") {
          s._devOnHandStart?.(ev.timestamp, gs);
        }
        if (ev.type === "HandStarted") {
          s._devOnHandStart?.(ev.timestamp, gs);
        }
        if (ev.type === "HandScored") {
          pendingHandScore = ev.score;
          s._devOnHandComplete?.(gs);
        }
        if (ev.type === "BiddingComplete" && ev.forced && s._devOnBidEvent) {
          const forcedBidEvent: BidEvent = {
            seat: ev.winner,
            isHuman: gs.players.find((p) => p.seat === ev.winner)?.kind === "human",
            action: "forced",
            amount: ev.amount,
            standingBid: ev.amount,
            round: 1, // placeholder — GameLogger.onBidEvent will override
            annotation: null,
          };
          s._devOnBidEvent(forcedBidEvent);
        }
        if (ev.type === "GameFinished") gameOverReason = ev.reason;
        const next = buildAnnouncementFromEvent(ev, gs.rules);
        if (next !== null) announcement = next;
        if (ev.type === "CardPlayed") {
          const player = gs.players.find((p) => p.seat === ev.seat);
          if (player?.kind === "human" && s._devOnBotDecision) {
            const trumpPulled = isTrumpPulled(gs);
            const isBiddingTeam = gs.bidder !== null &&
              SEAT_TEAM[ev.seat] === SEAT_TEAM[gs.bidder];
            const myTeam = SEAT_TEAM[ev.seat];
            const teamPointsCaptured = gs.capturedCards[myTeam]
              .reduce((sum, cId) => sum + pointValue(cId), 0);
            const isLeading = gs.currentTrick.length === 1;
            const humanAnnotation: PlayAnnotation = {
              phase: "playing",
              seat: ev.seat,
              difficulty: null,
              trickIndex: ev.trickIndex,
              leadOrFollow: isLeading ? "lead" : "follow",
              trumpPulled,
              isBiddingTeam,
              teamPointsCaptured,
              cardChosen: ev.cardId,
              reasoning: "human",
            };
            s._devOnBotDecision(humanAnnotation);
          }
        }
      }
      return { gameState: gs, eventLog: [...s.eventLog, ...events], pendingHandScore, announcement, gameOverReason };
    });
  },
});
