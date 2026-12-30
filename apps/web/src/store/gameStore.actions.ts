import type { StateCreator } from "zustand";
import { applyEvent, validateCommand } from "@rook/engine";
import type { GameEvent } from "@rook/engine";
import type { AppActions, AppStore } from "./gameStore.types";
import { bidLogFields } from "./gameStore.annotations";
import { HUMAN_SEAT } from "./gameStore.events";

type PlayerActions = Pick<
  AppActions,
  | "humanPlayCard" | "humanPlaceBid" | "humanPassBid" | "humanShootMoon" | "_submitHumanBid"
  | "toggleDiscard" | "confirmDiscards" | "humanSelectTrump" | "acknowledgeHandResult"
>;

export const createPlayerActions: StateCreator<AppStore, [], [], PlayerActions> = (set, get) => ({
  humanPlayCard: (cardId) => {
    const { gameState, botTimeoutId, flagScreenOpen } = get();
    if (!gameState || flagScreenOpen) return;

    // activePlayer can read "N" while a bot's completed trick is still pending
    if (botTimeoutId !== null) {
      return;
    }

    const result = validateCommand(
      gameState,
      { type: "PlayCard", seat: HUMAN_SEAT, cardId },
      gameState.rules,
    );

    if (!result.ok) {
      console.warn("Illegal play attempt:", result.error);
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
      get()._scheduleNextTurn();
    }
  },

  humanPlaceBid: (amount) => get()._submitHumanBid({ type: "PlaceBid", seat: HUMAN_SEAT, amount }),

  humanPassBid: () => get()._submitHumanBid({ type: "PassBid", seat: HUMAN_SEAT }),

  humanShootMoon: () => get()._submitHumanBid({ type: "ShootMoon", seat: HUMAN_SEAT }),

  _submitHumanBid: (command) => {
    const { gameState, flagScreenOpen, _devOnBidEvent } = get();
    if (!gameState || flagScreenOpen) return;
    const result = validateCommand(gameState, command, gameState.rules);
    if (!result.ok) {
      console.warn(`Illegal ${command.type}:`, result.error);
      return;
    }
    _devOnBidEvent?.({
      seat: HUMAN_SEAT,
      isHuman: true,
      ...bidLogFields(command),
      standingBid: gameState.currentBid,
      round: 1,
      annotation: null,
    });
    get()._applyEvents(result.events);
    set({ biddingThinkingSeat: null });
    get()._scheduleNextTurn();
  },

  toggleDiscard: (cardId) => {
    if (get().flagScreenOpen) return;
    set((s) => {
      const already = s.pendingDiscards.includes(cardId);
      if (already) {
        return { pendingDiscards: s.pendingDiscards.filter((c) => c !== cardId) };
      }
      if (s.pendingDiscards.length >= 5) return s; // already at max
      return { pendingDiscards: [...s.pendingDiscards, cardId] };
    });
  },

  confirmDiscards: () => {
    const { gameState, pendingDiscards, flagScreenOpen } = get();
    if (!gameState || flagScreenOpen || pendingDiscards.length !== 5) return;

    let gs = gameState;
    const allEvents: GameEvent[] = [];

    if (gs.nest.length > 0) {
      console.error("confirmDiscards: nest should already be empty (TakeNest should have been issued in _scheduleNextTurn)");
      return;
    }

    for (const cardId of pendingDiscards) {
      const result = validateCommand(
        gs,
        { type: "DiscardCard", seat: HUMAN_SEAT, cardId },
        gs.rules,
      );
      if (!result.ok) {
        console.error("Discard failed:", result.error);
        return;
      }
      for (const ev of result.events) {
        gs = applyEvent(gs, ev);
      }
      allEvents.push(...result.events);
    }

    set((s) => ({
      gameState: gs,
      eventLog: [...s.eventLog, ...allEvents],
      pendingDiscards: [],
      overlay: "trump",
    }));
  },

  humanSelectTrump: (color) => {
    const { gameState, flagScreenOpen } = get();
    if (!gameState || flagScreenOpen) return;

    const result = validateCommand(
      gameState,
      { type: "SelectTrump", seat: HUMAN_SEAT, color },
      gameState.rules,
    );

    if (!result.ok) {
      console.error("SelectTrump failed:", result.error);
      return;
    }

    get()._applyEvents(result.events);
    set({ overlay: "none" });
    get()._scheduleNextTurn();
  },

  acknowledgeHandResult: () => {
    const { gameState, flagScreenOpen } = get();
    if (flagScreenOpen) return;
    set({ pendingHandScore: null });
    if (gameState?.phase === "finished") {
      set({ overlay: "game-over" });
    } else {
      set({ overlay: "none" });
      get()._scheduleNextTurn();
    }
  },
});
