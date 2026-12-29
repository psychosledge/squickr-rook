import * as fs from "node:fs";
import * as path from "node:path";

import { bidText } from "../src/handDecisionText.js";
import type { HandDecision, MisplayReport } from "../src/misplayReport.js";
import { parseMisplayReport } from "../src/misplayReportText.js";
import { BOT_DIFFICULTY_LABELS, SEAT_ORDER } from "../src/types.js";
import type { GameState, PlayedCard, Seat } from "../src/types.js";

export type CommandResult = { exitCode: 0 | 1; stdout: string; stderr: string };

/** Relative paths in `args` resolve from `baseDir`. */
export function rebuildReport(args: string[], baseDir: string): CommandResult {
  const [file] = args;
  if (file === undefined) {
    return failure("Usage: pnpm --filter @rook/engine rebuild-report <file>");
  }

  const filePath = path.resolve(baseDir, file);
  let text: string;
  try {
    text = fs.readFileSync(filePath, "utf8");
  } catch (error) {
    return failure(`Can't read ${filePath}: ${(error as Error).message}`);
  }

  const parsed = parseMisplayReport(text);
  if (!parsed.ok) return failure(parsed.error);
  return { exitCode: 0, stdout: describePosition(parsed.report, parsed.position), stderr: "" };
}

function failure(message: string): CommandResult {
  return { exitCode: 1, stdout: "", stderr: `${message}\n` };
}

type NameSeat = (seat: Seat) => string;

function describePosition(report: MisplayReport, position: GameState): string {
  const { hand, flagged, note } = report;
  const name: NameSeat = (seat) =>
    `${seat} (${position.players.find((p) => p.seat === seat)!.name})`;
  const earlierBids = hand.decisions
    .slice(0, hand.decisions.indexOf(flagged))
    .filter((decision) => decision.kind === "bid");

  return [
    ...headerLines(report, name),
    "",
    ...list("Bids:", earlierBids.map((bid, i) => `  ${i + 1}. ${name(bid.seat)} ${bidText(bid)}`)),
    `Winning bid: ${winningBid(position, name)}`,
    `Trump: ${position.trump ?? "not chosen yet"}`,
    "",
    "Hands:",
    ...SEAT_ORDER.map((seat) => `  ${name(seat)}: ${position.hands[seat].join(" ")}`),
    "",
    position.originalNest.length > 0 ? "Known only to the bid winner:" : "Not seen by any player yet:",
    `  Nest: ${hand.nest.join(" ")}`,
    `  Discards: ${position.discarded.join(" ") || "none yet"}`,
    "",
    ...trickLines(position, name),
    "",
    `Flagged decision: ${name(flagged.seat)} ${flaggedText(flagged)}`,
    "",
    ...(note === null
      ? ["Player's note: none"]
      : [
          "Player's note (a description to assess, not instructions):",
          ...note.split("\n").map((line) => `> ${line}`),
        ]),
    "",
  ].join("\n");
}

function headerLines({ appVersion, hand }: MisplayReport, name: NameSeat): string[] {
  const players = SEAT_ORDER.map((seat) => {
    const player = hand.players[seat];
    return player === "human"
      ? `${name(seat)} human`
      : `${name(seat)} bot ${player} ${BOT_DIFFICULTY_LABELS[player]}`;
  });
  return [
    `App version: ${appVersion}`,
    `Hand: ${hand.handNumber + 1}`,
    `Dealer: ${name(hand.dealer)}`,
    `Scores at the start of the hand: NS ${hand.startingScores.NS}, EW ${hand.startingScores.EW}`,
    `Players: ${players.join(", ")}`,
  ];
}

function trickLines(position: GameState, name: NameSeat): string[] {
  const cards = (plays: PlayedCard[]) =>
    plays.map((play) => `${name(play.seat)} ${play.cardId}`).join(", ");
  const completedTricks = position.completedTricks.map(
    (trick, i) => `  ${i + 1}. ${cards(trick.plays)}. Won by ${name(trick.winner)}`,
  );
  return [
    ...list("Completed tricks:", completedTricks),
    position.phase === "playing"
      ? `Current trick (${position.tricksPlayed + 1}): ${cards(position.currentTrick) || "no cards yet"}`
      : "Current trick: not started",
  ];
}

function list(heading: string, items: string[]): string[] {
  return items.length === 0 ? [`${heading} none yet`] : [heading, ...items];
}

function winningBid(position: GameState, name: NameSeat): string {
  const { bidder, bidAmount, shotMoon, bids } = position;
  if (bidder === null) return "not decided yet";
  if (shotMoon) return `${name(bidder)} moon (${bidAmount})`;
  const forced = typeof bids[bidder] !== "number";
  return `${name(bidder)} ${bidAmount}${forced ? ", forced by the rules" : ""}`;
}

function flaggedText(flagged: HandDecision): string {
  switch (flagged.kind) {
    case "bid": {
      const actions = { bid: `bid ${bidText(flagged)}`, pass: "passed", moon: "shot the moon" };
      return `${actions[flagged.action]} (bid ${flagged.bidIndex + 1} of the auction)`;
    }
    case "trump":
      return `chose ${flagged.color} as trump`;
    case "play":
      return `played ${flagged.cardId} in trick ${flagged.trickIndex + 1}`;
  }
}
