import type { StateCreator } from "zustand";
import { validateCommand, botChooseCommand } from "@rook/engine";
import type { GameCommand, GameState, Seat, BotProfile } from "@rook/engine";
import type { BidEvent } from "../devLog";
import type { AppActions, AppState, AppStore } from "./gameStore.types";
import { buildAnnotation, bidLogFields } from "./gameStore.annotations";
import { HUMAN_SEAT } from "./gameStore.events";

function _botChooseCommandWithLog(
  state: GameState,
  seat: Seat,
  profile: BotProfile,
  storeState: AppStore,
): GameCommand {
  const command = botChooseCommand(state, seat, profile);
  const cb = storeState._devOnBotDecision;

  const annotation = buildAnnotation(state, seat, profile, command);
  if (cb && annotation) cb(annotation);

  const bidCb = storeState._devOnBidEvent;
  if (bidCb && state.phase === "bidding") {
    const bidEvent: BidEvent = {
      seat,
      isHuman: false,
      ...bidLogFields(command),
      standingBid: state.currentBid,
      round: 1, // overridden by GameLogger.onBidEvent
      annotation: annotation?.phase === "bidding" ? annotation : null,
    };
    bidCb(bidEvent);
  }

  return command;
}

export function stopWaitingTimer(timerId: AppState["botTimeoutId"]): void {
  if (timerId !== null) clearTimeout(timerId);
}

type TurnActions = Pick<
  AppActions,
  "_scheduleNextTurn" | "_startPendingStep" | "_dispatchBotTurn" | "openFlagScreen" | "closeFlagScreen"
>;

export const createTurnActions: StateCreator<AppStore, [], [], TurnActions> = (set, get) => ({
  _scheduleNextTurn: () => {
    const { gameState, pendingHandScore } = get();
    if (!gameState) return;

    // Hand just scored — show result overlay before continuing (even if the game just ended)
    if (pendingHandScore !== null) {
      set({ overlay: "hand-result" });
      return;
    }

    // Game finished (and no pending hand score)
    if (gameState.phase === "finished") {
      set({ overlay: "game-over" });
      return;
    }

    const { activePlayer, phase } = gameState;

    if (activePlayer === HUMAN_SEAT) {
      if (phase === "bidding") {
        set({ overlay: "bidding", biddingThinkingSeat: null });
      } else if (phase === "nest") {
        const takeResult = validateCommand(gameState, { type: "TakeNest", seat: HUMAN_SEAT }, gameState.rules);
        if (!takeResult.ok) {
          console.error("Unexpected TakeNest failure:", takeResult.error);
          return;
        }
        get()._applyEvents(takeResult.events);
        set({ overlay: "nest" });
      } else if (phase === "trump") {
        set({ overlay: "trump" });
      } else {
        set({ overlay: "none" }); // playing phase — cards are clickable
      }
      return;
    }

    if (phase === "bidding") {
      set({ overlay: "bidding", biddingThinkingSeat: activePlayer });
    }
    get()._startPendingStep({ kind: "bot-turn" });
  },

  _startPendingStep: (step) => {
    const { gameState } = get();
    if (!gameState) return;

    const { phase, rules } = gameState;
    const isDelayed = step.kind === "trick-clear" || phase === "playing" || phase === "bidding";
    const delay = isDelayed ? (rules.botDelayMs ?? 1000) : 0;
    const id = setTimeout(() => {
      if (step.kind === "bot-turn") {
        get()._dispatchBotTurn();
        return;
      }
      get()._applyEvents(step.events);
      set({ botTimeoutId: null, pendingStep: null, biddingThinkingSeat: null });
      get()._scheduleNextTurn();
    }, delay);
    set({ botTimeoutId: id, pendingStep: step });
  },

  _dispatchBotTurn: () => {
    const { gameState } = get();
    if (!gameState) return;

    const seat = gameState.activePlayer;
    if (!seat) return;

    // Safety: if somehow it's the human's turn, stop
    if (seat === HUMAN_SEAT) return;

    const player = gameState.players.find((p) => p.seat === seat);
    if (!player || player.kind !== "bot" || !player.botProfile) return;

    const command = _botChooseCommandWithLog(gameState, seat, player.botProfile, get());
    const result = validateCommand(gameState, command, gameState.rules);

    if (!result.ok) {
      console.error("Bot generated illegal command:", result.error, command);
      return;
    }

    const trickCompletedIdx = result.events.findIndex((e) => e.type === "TrickCompleted");

    if (trickCompletedIdx !== -1) {
      const preEvents = result.events.slice(0, trickCompletedIdx);
      const postEvents = result.events.slice(trickCompletedIdx);
      get()._applyEvents(preEvents);
      get()._startPendingStep({ kind: "trick-clear", events: postEvents });
    } else {
      get()._applyEvents(result.events);
      set({ botTimeoutId: null, pendingStep: null, biddingThinkingSeat: null });
      get()._scheduleNextTurn();
    }
  },

  openFlagScreen: () => {
    const { flagScreenOpen, gameState, overlay, botTimeoutId } = get();
    if (flagScreenOpen || !gameState || overlay === "game-over") return;
    stopWaitingTimer(botTimeoutId);
    set({ botTimeoutId: null, flagScreenOpen: true });
  },

  closeFlagScreen: () => {
    const { flagScreenOpen, pendingStep } = get();
    if (!flagScreenOpen) return;
    set({ flagScreenOpen: false, misplaySaveStatus: "idle" });
    if (pendingStep !== null) get()._startPendingStep(pendingStep);
  },
});
