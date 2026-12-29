import { botChooseCommand } from "../bot.js";
import type { GameCommand } from "../commands.js";
import type { GameEvent } from "../events.js";
import type { HandDecision } from "../misplayReport.js";
import { applyEvent, INITIAL_STATE } from "../reducer.js";
import { makeXorshift32 } from "../rng.js";
import { BOT_PRESETS, DEFAULT_RULES, OFFLINE_PLAYER_NAMES, SEAT_ORDER } from "../types.js";
import type { BotDifficulty, GameState, PlayerInfo, Seat } from "../types.js";
import { legalCommands, validateCommand } from "../validator.js";

export type Turn = {
  before: GameState;
  atHandStart: GameState;
  command: GameCommand;
  /** Null for taking the nest and discarding, which can't be flagged. */
  decision: HandDecision | null;
  /** Length of the event log once this turn has been applied. */
  logLength: number;
};

export type PlayedGame = { eventLog: GameEvent[]; turns: Turn[] };

export const ALL_EXPERT: Record<Seat, BotDifficulty> = { N: 5, E: 5, S: 5, W: 5 };

export function playGame(options: {
  seed: number;
  players: Record<Seat, "human" | BotDifficulty>;
  maxHands: number;
  choose?: (state: GameState, seat: Seat) => GameCommand | undefined;
}): PlayedGame {
  const rng = makeXorshift32(options.seed ^ 0xdeadbeef);
  const eventLog: GameEvent[] = [];
  const turns: Turn[] = [];
  let state = INITIAL_STATE;
  let atHandStart = INITIAL_STATE;
  let bidIndex = 0;

  function apply(events: GameEvent[]): void {
    for (const event of events) {
      state = applyEvent(state, event);
      eventLog.push(event);
      if (event.type === "GameStarted" || event.type === "HandStarted") {
        atHandStart = state;
        bidIndex = 0;
      }
    }
  }

  apply([gameStarted(options.seed, options.players)]);

  while (state.phase !== "finished" && state.handNumber < options.maxHands) {
    const seat = state.activePlayer!;
    const player = options.players[seat];
    const level = player === "human" ? 3 : player;
    const command =
      options.choose?.(state, seat) ?? botChooseCommand(state, seat, BOT_PRESETS[level], rng);
    const result = validateCommand(state, command, state.rules);
    if (!result.ok) throw new Error(result.error);

    const before = state;
    const handStart = atHandStart;
    const decision = decisionFor(command, state, bidIndex);
    if (decision?.kind === "bid") bidIndex++;
    apply(result.events);
    turns.push({ before, atHandStart: handStart, command, decision, logLength: eventLog.length });
  }

  return { eventLog, turns };
}

function gameStarted(seed: number, players: Record<Seat, "human" | BotDifficulty>): GameEvent {
  return {
    type: "GameStarted",
    seed,
    dealer: "N",
    players: SEAT_ORDER.map((seat): PlayerInfo => {
      const player = players[seat];
      const name = OFFLINE_PLAYER_NAMES[seat];
      return player === "human"
        ? { seat, name, kind: "human" }
        : { seat, name, kind: "bot", botProfile: BOT_PRESETS[player] };
    }),
    rules: DEFAULT_RULES,
    timestamp: 0,
  };
}

function decisionFor(command: GameCommand, state: GameState, bidIndex: number): HandDecision | null {
  switch (command.type) {
    case "PlaceBid":
      return { kind: "bid", bidIndex, seat: command.seat, action: "bid", amount: command.amount };
    case "ShootMoon":
      return { kind: "bid", bidIndex, seat: command.seat, action: "moon", amount: state.rules.maximumBid };
    case "PassBid":
      return { kind: "bid", bidIndex, seat: command.seat, action: "pass" };
    case "SelectTrump":
      return { kind: "trump", seat: command.seat, color: command.color };
    case "PlayCard":
      return { kind: "play", trickIndex: state.tricksPlayed, seat: command.seat, cardId: command.cardId };
    default:
      return null;
  }
}

/** Wins the auction whenever `bidder` can, and discards from the end of the hand. */
export function winBidAndDiscardLast(bidder: Seat) {
  return (state: GameState, seat: Seat): GameCommand | undefined => {
    if (state.phase === "bidding") {
      if (seat !== bidder) return state.currentBid >= 120 ? { type: "PassBid", seat } : undefined;
      return legalCommands(state, seat).find((c) => c.type === "PlaceBid");
    }
    if (state.phase === "nest" && seat === bidder && state.nest.length === 0) {
      return legalCommands(state, seat).at(-1);
    }
    return undefined;
  };
}

/** Every seat raises by one increment until the maximum, the longest auction the rules allow. */
export function longestAuction(state: GameState, seat: Seat): GameCommand | undefined {
  if (state.phase !== "bidding") return undefined;
  return (
    legalCommands(state, seat).find((c) => c.type === "PlaceBid") ?? { type: "PassBid", seat }
  );
}

export const SAMPLE_REPORT = `Note:
> P2 threw away a low trump
> with the lead

\`\`\`
Rook misplay report v1
App: 1.10.0
Hand: 3
Dealer: S
Scores: NS 275, EW -135
Rules: win 500, bust -500, bids 100 to 200 by 5
Players: N human, E bot 5, S bot 5, W bot 5
Dealt N: B7 R8 Y1 B12 R13 R11 Y11 Y12 B5 R5
Dealt E: R14 B10 Y8 Y9 R12 B14 Y14 G1 Y6 G11
Dealt S: Y5 B6 G9 Y13 Y10 B13 G5 G7 G6 ROOK
Dealt W: B8 B9 B1 R6 G10 R9 R10 G14 G8 Y7
Nest: B11 R1 R7 G13 G12
Bids: W 130, N pass, E 135, S pass, W 140, E 145, W pass
Discards: G11 B11 G13 G12 B10
Trump: E Red
Trick 1 S: B6 B8 B7 B14
Trick 2 E: R1 ROOK R10 R8
Trick 3 E: R14 B13 R6 R11
Trick 4 E: R7 Y13 R9 R13
Trick 5 N: Y1 Y6 Y10 Y7
Trick 6 N: Y11 Y14 Y5 B1
Trick 7 E: G1 G6 G10 Y12
Trick 8 E: Y9 G7 G14 B12
Trick 9 E: Y8 G9 G8 R5
Trick 10 N: B5 R12 G5 B9
Flagged: trick 4 E R7
Check: ef6efa49
\`\`\``;
