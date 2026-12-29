import { createMisplayReport, handLogFromEvents } from "../misplayReport.js";
import type { HandDecision, HandLog, MisplayReport } from "../misplayReport.js";
import { parseMisplayReport } from "../misplayReportText.js";
import type { GameState } from "../types.js";
import { SAMPLE_REPORT } from "./playGame.js";
import type { PlayedGame, Turn } from "./playGame.js";

export const APP_VERSION = "1.10.0";

export function handOf(game: PlayedGame, handNumber: number, logLength?: number): HandLog {
  const hand = handLogFromEvents(game.eventLog.slice(0, logLength), handNumber);
  if (hand === null) throw new Error(`hand ${handNumber} not found in the log`);
  return hand;
}

export function reportOn(hand: HandLog, flagged: HandDecision, note?: string): MisplayReport {
  const created = createMisplayReport({
    hand,
    flagged,
    appVersion: APP_VERSION,
    ...(note === undefined ? {} : { note }),
  });
  if (!created.ok) throw new Error(created.error);
  return created.report;
}

export function parsed(text: string): { report: MisplayReport; position: GameState } {
  const result = parseMisplayReport(text);
  if (!result.ok) throw new Error(result.error);
  return result;
}

/** The position before a turn, without the three fields a report leaves out. */
export function expectedPosition(turn: Turn): GameState {
  return {
    ...turn.before,
    seed: 0,
    version: turn.before.version - turn.atHandStart.version,
    handHistory: [],
  };
}

export function botTurns(game: PlayedGame): Array<Turn & { decision: HandDecision }> {
  return game.turns.filter(
    (turn): turn is Turn & { decision: HandDecision } =>
      turn.decision !== null &&
      turn.before.players.find((p) => p.seat === turn.decision!.seat)!.kind === "bot",
  );
}

function crc32(text: string): string {
  let crc = 0xffffffff;
  for (const char of text) {
    crc ^= char.charCodeAt(0);
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, "0");
}

/** Edits the sample's game data and gives it a matching checksum. */
export function forged(...edits: Array<[from: string, to: string]>): string {
  let text = SAMPLE_REPORT;
  for (const [from, to] of edits) {
    if (!text.includes(from)) throw new Error(`"${from}" is not in the sample`);
    text = text.replace(from, to);
  }
  const covered = text.slice(text.indexOf("Rook misplay"), text.indexOf("\nCheck:"));
  return text.replace(/Check: .*/, `Check: ${crc32(covered)}`);
}
