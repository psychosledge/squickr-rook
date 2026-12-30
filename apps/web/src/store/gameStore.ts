import { create } from "zustand";
import type { AppState, AppStore } from "./gameStore.types";
import {
  INITIAL_STATE,
  DEFAULT_RULES,
  BOT_PRESETS,
  OFFLINE_PLAYER_NAMES,
  applyEvent,
  validateCommand,
  botChooseCommand,
  estimateHandValue,
  estimateHandValueWithNoise,
  computeBidCeiling,
  SEAT_TEAM,
  pointValue,
  cardFromId,
} from "@rook/engine";
import type { GameCommand, GameEvent, GameState, GameRules, Seat, BotProfile, CardId } from "@rook/engine";
import type { BotDecisionAnnotation, BiddingAnnotation, DiscardAnnotation, TrumpAnnotation, PlayAnnotation, PlayReason, BidEvent } from "../devLog";
import { getSeatLabel } from "@/utils/seatLabel";
import { readMisplayReportsEnabled, writeMisplayReportsEnabled } from "@/utils/misplayReportSetting";

const HUMAN_SEAT: Seat = "N";

/** Returns the partner seat (opposite in N↔S, E↔W). */
function partnerOf(seat: Seat): Seat {
  switch (seat) {
    case "N": return "S";
    case "S": return "N";
    case "E": return "W";
    case "W": return "E";
  }
}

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

// ── Dev logging helpers ───────────────────────────────────────────────────────

/**
 * Infer the reasoning code for a bot's play decision (best-effort approximation).
 */
function _inferReasoning(
  state: GameState,
  seat: Seat,
  profile: BotProfile,
  cardId: CardId,
  isLeading: boolean,
  trumpPulled: boolean,
  isBiddingTeam: boolean,
): PlayReason {
  const trump = state.trump;
  const isTrump = (cId: CardId): boolean => {
    if (cId === "ROOK") return true;
    const c = cardFromId(cId);
    return c.kind === "regular" && trump !== null && c.color === trump;
  };

  if (isLeading) {
    if (profile.endgameCardAwareness >= 0.5 && state.tricksPlayed >= 7)
      return "endgame_lead";
    if (profile.roleAwareness && trump !== null) {
      if (isBiddingTeam && !trumpPulled && isTrump(cardId))
        return "pull_trump";
      if (!isBiddingTeam && !isTrump(cardId) && state.tricksPlayed < 7)
        return "avoid_trump_lead";
      if (!isBiddingTeam && state.tricksPlayed >= 7)
        return "longest_suit";
    }
    return "default_lead";
  } else {
    // Following
    const partnerSeat = partnerOf(seat);
    const partnerPlay = state.currentTrick.find((p) => p.seat === partnerSeat);
    if (profile.sluffStrategy && partnerPlay) {
      return "sluff_to_partner";
    }
    return isTrump(cardId) ? "lowest_winning" : "lowest_losing";
  }
}

/**
 * Build a BotDecisionAnnotation for the given command, or null if not applicable.
 */
function _buildAnnotation(
  state: GameState,
  seat: Seat,
  profile: BotProfile,
  command: GameCommand,
): BotDecisionAnnotation | null {
  switch (state.phase) {
    case "bidding": {
      const hand = state.hands[seat] ?? [];
      const rules = state.rules ?? DEFAULT_RULES;
      const minNextBid = state.currentBid === 0
        ? rules.minimumBid
        : state.currentBid + rules.bidIncrement;
      const partnerSeat = partnerOf(seat);
      const partnerBid = state.bids[partnerSeat];
      const partnerHoldsBid = state.bidder === partnerSeat;
      const trueVal = estimateHandValue(hand);
      const estVal = estimateHandValueWithNoise(hand, profile.handValuationAccuracy);
      const ceil = computeBidCeiling(hand, state, seat, profile);
      const partnerCeilingBonus = (!partnerHoldsBid && typeof partnerBid === "number" && partnerBid > 0)
        ? Math.max(0, Math.round((partnerBid - 100) * 0.3))
        : 0;
      return {
        phase: "bidding",
        seat,
        difficulty: profile.difficulty,
        trueHandValue: trueVal,
        estimatedHandValue: estVal,
        ceiling: ceil,
        minNextBid,
        partnerBid: partnerBid ?? null,
        partnerHoldsBid,
        partnerCeilingBonus,
        moonShootAttempted: command.type === "ShootMoon",
        decision: command.type === "PlaceBid" ? command.amount
          : command.type === "ShootMoon" ? "pass"
            : "pass",
      } satisfies BiddingAnnotation;
    }

    case "nest": {
      if (command.type !== "DiscardCard") return null;
      const hand = state.hands[seat] ?? [];
      const colorCounts: Record<string, number> = { Black: 0, Red: 0, Green: 0, Yellow: 0 };
      for (const cId of hand) {
        if (cId === "ROOK") continue;
        const c = cardFromId(cId);
        if (c.kind === "regular") colorCounts[c.color]++;
      }
      const sorted = (Object.entries(colorCounts) as [string, number][])
        .sort((a, b) => b[1] - a[1]);
      const probableTrump = (sorted[0]?.[0] ?? "Black") as import("@rook/engine").Color;
      const voidTargets: import("@rook/engine").Color[] = [];
      const nonTrump = sorted.filter(([c]) => c !== probableTrump);
      if (nonTrump.length > 0 && profile.voidExploitation >= 0.5)
        voidTargets.push((nonTrump[nonTrump.length - 1]?.[0] ?? "Red") as import("@rook/engine").Color);
      if (nonTrump.length > 1 && profile.voidExploitation >= 0.8)
        voidTargets.push((nonTrump[nonTrump.length - 2]?.[0] ?? "Green") as import("@rook/engine").Color);
      return {
        phase: "discard",
        seat,
        difficulty: profile.difficulty,
        probableTrump,
        voidTargetSuits: voidTargets,
        cardDiscarded: command.cardId,
      } satisfies DiscardAnnotation;
    }

    case "trump": {
      if (command.type !== "SelectTrump") return null;
      return {
        phase: "trump",
        seat,
        difficulty: profile.difficulty,
        strategy: profile.trumpManagement >= 0.7 ? "weighted" : "count-only",
        chosenTrump: command.color,
      } satisfies TrumpAnnotation;
    }

    case "playing": {
      if (command.type !== "PlayCard") return null;
      const trump = state.trump;
      const trumpPlayedCount = trump !== null
        ? state.playedCards.filter((cId) => {
            if (cId === "ROOK") return true;
            const c = cardFromId(cId);
            return c.kind === "regular" && c.color === trump;
          }).length
        : 0;
      const trumpPulled = trumpPlayedCount >= 9;
      const isBiddingTeam = state.bidder !== null &&
        SEAT_TEAM[seat] === SEAT_TEAM[state.bidder];
      const myTeam = SEAT_TEAM[seat];
      const teamPointsCaptured = state.capturedCards[myTeam]
        .reduce((sum, cId) => sum + pointValue(cId), 0);
      const isLeading = state.currentTrick.length === 0;
      const reasoning = _inferReasoning(state, seat, profile, command.cardId, isLeading, trumpPulled, isBiddingTeam);
      return {
        phase: "playing",
        seat,
        difficulty: profile.difficulty,
        trickIndex: state.tricksPlayed,
        leadOrFollow: isLeading ? "lead" : "follow",
        trumpPulled,
        isBiddingTeam,
        teamPointsCaptured,
        cardChosen: command.cardId,
        reasoning,
      } satisfies PlayAnnotation;
    }

    default:
      return null;
  }
}

function _bidLogFields(command: GameCommand): Pick<BidEvent, "action" | "amount"> {
  switch (command.type) {
    case "PlaceBid": return { action: "place", amount: command.amount };
    case "ShootMoon": return { action: "moon", amount: null };
    default: return { action: "pass", amount: null };
  }
}

function _botChooseCommandWithLog(
  state: GameState,
  seat: Seat,
  profile: BotProfile,
  storeState: AppStore,
): GameCommand {
  const command = botChooseCommand(state, seat, profile);
  const cb = storeState._devOnBotDecision;

  const annotation = _buildAnnotation(state, seat, profile, command);
  if (cb && annotation) cb(annotation);

  const bidCb = storeState._devOnBidEvent;
  if (bidCb && state.phase === "bidding") {
    const bidEvent: BidEvent = {
      seat,
      isHuman: false,
      ..._bidLogFields(command),
      standingBid: state.currentBid,
      round: 1, // overridden by GameLogger.onBidEvent
      annotation: annotation?.phase === "bidding" ? annotation : null,
    };
    bidCb(bidEvent);
  }

  return command;
}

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
  } satisfies Partial<AppState>;
}

export const useGameStore = create<AppStore>((set, get) => ({
  ...freshTable(),
  botDifficulties: { E: 3, S: 3, W: 3 },
  misplayReportsEnabled: readMisplayReportsEnabled(),
  _devOnBotDecision: undefined,
  _devOnHandComplete: undefined,
  _devOnHandStart: undefined,
  _devOnBidEvent: undefined,

  startGame: (difficulties) => {
    const { botTimeoutId } = get();
    if (botTimeoutId !== null) clearTimeout(botTimeoutId);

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
    });

    // Route through _applyEvents so all dev callbacks (including _devOnHandStart
    // for Hand 0) fire via the same path as every subsequent hand.
    get()._applyEvents([gameStartedEvent]);

    get()._scheduleNextTurn();
  },

  resetGame: () => {
    const { botTimeoutId } = get();
    if (botTimeoutId !== null) clearTimeout(botTimeoutId);
    set(freshTable());
  },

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
        // Log human card plays
        if (ev.type === "CardPlayed") {
          const player = gs.players.find((p) => p.seat === ev.seat);
          if (player?.kind === "human" && s._devOnBotDecision) {
            const trump = gs.trump;
            const trumpPlayedCount = trump !== null
              ? gs.playedCards.filter((cId) => {
                  if (cId === "ROOK") return true;
                  const c = cardFromId(cId);
                  return c.kind === "regular" && c.color === trump;
                }).length
              : 0;
            const trumpPulled = trumpPlayedCount >= 9;
            const isBiddingTeam = gs.bidder !== null &&
              SEAT_TEAM[ev.seat] === SEAT_TEAM[gs.bidder];
            const myTeam = SEAT_TEAM[ev.seat];
            const teamPointsCaptured = gs.capturedCards[myTeam]
              .reduce((sum, cId) => sum + pointValue(cId), 0);
            // trickIndex: the current trick index at the time of play
            // After applyEvent, if card was played, we use the completed tricks count
            // or tricksPlayed. Before the trick completes, tricksPlayed hasn't incremented.
            const trickIndex = gs.tricksPlayed;
            const isLeading = ev.trickIndex === 0 ||
              (gs.currentTrick.length === 0 && gs.completedTricks.length === trickIndex);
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
      ..._bidLogFields(command),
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

  setAllBotDifficulty: (difficulty) =>
    set({ botDifficulties: { E: difficulty, S: difficulty, W: difficulty } }),

  setBotDifficultySeat: (seat, difficulty) =>
    set((s) => ({ botDifficulties: { ...s.botDifficulties, [seat]: difficulty } })),

  clearAnnouncement: () => set({ announcement: null }),

  openHistoryModal: () => set({ historyModalOpen: true }),
  closeHistoryModal: () => set({ historyModalOpen: false }),

  openFlagScreen: () => {
    const { flagScreenOpen, gameState, overlay, botTimeoutId } = get();
    if (flagScreenOpen || !gameState || overlay === "game-over") return;
    if (botTimeoutId !== null) clearTimeout(botTimeoutId);
    set({ botTimeoutId: null, flagScreenOpen: true });
  },

  closeFlagScreen: () => {
    const { flagScreenOpen, pendingStep } = get();
    if (!flagScreenOpen) return;
    set({ flagScreenOpen: false });
    if (pendingStep !== null) get()._startPendingStep(pendingStep);
  },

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
