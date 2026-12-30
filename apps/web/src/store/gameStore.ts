import { create } from "zustand";
import { nanoid } from "nanoid";
import type { AppState, AppStore } from "./gameStore.types";
import { DEFAULT_RULES, BOT_PRESETS, OFFLINE_PLAYER_NAMES } from "@rook/engine";
import type { GameEvent } from "@rook/engine";
import { readMisplayReportsEnabled, writeMisplayReportsEnabled } from "@/utils/misplayReportSetting";
import { createEventActions } from "./gameStore.events";
import { createTurnActions, stopWaitingTimer } from "./gameStore.turns";
import { createPlayerActions } from "./gameStore.actions";
import { createMisplayReportActions } from "./gameStore.misplayReport";

/** The table with no game on it, with new arrays on every call. */
export function freshTable() {
  return {
    gameState: null,
    eventLog: [],
    overlay: "none",
    pendingDiscards: [],
    pendingHandScore: null,
    botTimeoutId: null,
    announcement: null,
    gameOverReason: null,
    historyModalOpen: false,
    biddingThinkingSeat: null,
    flagScreenOpen: false,
    pendingStep: null,
    gameId: null,
    misplaySaveStatus: "idle",
  } satisfies Partial<AppState>;
}

export const useGameStore = create<AppStore>((set, get, store) => ({
  ...freshTable(),
  botDifficulties: { E: 3, S: 3, W: 3 },
  misplayReportsEnabled: readMisplayReportsEnabled(),
  _devOnBotDecision: undefined,
  _devOnHandComplete: undefined,
  _devOnHandStart: undefined,
  _devOnBidEvent: undefined,

  ...createEventActions(set, get, store),
  ...createTurnActions(set, get, store),
  ...createPlayerActions(set, get, store),
  ...createMisplayReportActions(set, get, store),

  startGame: (difficulties) => {
    const { botTimeoutId } = get();
    stopWaitingTimer(botTimeoutId);

    const seed = Math.floor(Math.random() * 2 ** 31);

    const gameStartedEvent: GameEvent = {
      type: "GameStarted",
      seed,
      dealer: "N",
      players: [
        { seat: "N", name: OFFLINE_PLAYER_NAMES.N, kind: "human" },
        { seat: "E", name: OFFLINE_PLAYER_NAMES.E, kind: "bot", botProfile: BOT_PRESETS[difficulties.E] },
        { seat: "S", name: OFFLINE_PLAYER_NAMES.S, kind: "bot", botProfile: BOT_PRESETS[difficulties.S] },
        { seat: "W", name: OFFLINE_PLAYER_NAMES.W, kind: "bot", botProfile: BOT_PRESETS[difficulties.W] },
      ],
      rules: DEFAULT_RULES,
      timestamp: Date.now(),
    };

    set({
      ...freshTable(),
      botDifficulties: difficulties,
      gameId: nanoid(),
    });

    // Route through _applyEvents so all dev callbacks (including _devOnHandStart
    // for Hand 0) fire via the same path as every subsequent hand.
    get()._applyEvents([gameStartedEvent]);

    get()._scheduleNextTurn();
  },

  resetGame: () => {
    const { botTimeoutId } = get();
    stopWaitingTimer(botTimeoutId);
    set(freshTable());
  },

  setAllBotDifficulty: (difficulty) =>
    set({ botDifficulties: { E: difficulty, S: difficulty, W: difficulty } }),

  setBotDifficultySeat: (seat, difficulty) =>
    set((s) => ({ botDifficulties: { ...s.botDifficulties, [seat]: difficulty } })),

  clearAnnouncement: () => set({ announcement: null }),

  openHistoryModal: () => set({ historyModalOpen: true }),
  closeHistoryModal: () => set({ historyModalOpen: false }),

  setMisplayReportsEnabled: (enabled) => {
    set({ misplayReportsEnabled: enabled });
    writeMisplayReportsEnabled(enabled);
  },

  _setLoggerCallbacks: (callbacks) => set({
    _devOnBotDecision: callbacks.onBotDecision,
    _devOnHandComplete: callbacks.onHandComplete,
    _devOnHandStart: callbacks.onHandStart,
    _devOnBidEvent: callbacks.onBidEvent,
  }),
}));
