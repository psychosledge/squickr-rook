import { bidText, formatDecision } from "./handDecisionText.js";
import type { HandDecision, HandLog, MisplayReport } from "./misplayReport.js";
import { failure, rebuildPosition } from "./misplayReportReplay.js";
import type { Failure } from "./misplayReportReplay.js";
import { perSeat } from "./perSeat.js";
import { DEFAULT_RULES, SEAT_ORDER, nextSeat } from "./types.js";
import type { BotDifficulty, CardId, Color, GameRules, GameState, Seat } from "./types.js";

const LINE_ENDING = /\r\n|[\r\n\u2028\u2029]/;
const CONTROL_CHARACTERS = /[^\P{Cc}\t\n]/gu;
const LONE_SURROGATES = /\p{Cs}/gu;

export const APP_VERSION = "[A-Za-z0-9.+-]+";
const INTEGER = "-?\\d+";
const POSITIVE = "[1-9]\\d*";
const SEAT = "[NESW]";
const COLOR = "Black|Red|Green|Yellow";
const CARD = "(?:[BRGY]\\d+|ROOK)";
const CARDS = `${CARD}(?: ${CARD})*`;
const PLAYER = "human|bot [1-5]";
const BID = `${SEAT} (?:${POSITIVE}|pass|moon)`;
const DECISION =
  `bid ${POSITIVE} ${BID}|trump ${SEAT} (?:${COLOR})|trick ${POSITIVE} ${SEAT} ${CARD}`;

const VERSION_LINE = /^Rook misplay report v([\w.]+)$/;
const CHECK_LINE = /^Check: ([0-9a-f]{8})$/;

const GAME_DATA = new RegExp(
  "^Rook misplay report v1\n" +
    `App: (?<app>${APP_VERSION})\n` +
    `Hand: (?<hand>${POSITIVE})\n` +
    `Dealer: (?<dealer>${SEAT})\n` +
    `Scores: NS (?<NS>${INTEGER}), EW (?<EW>${INTEGER})\n` +
    `Rules: win (?<win>${INTEGER}), bust (?<bust>${INTEGER}), ` +
    `bids (?<minimum>${POSITIVE}) to (?<maximum>${POSITIVE}) by (?<increment>${POSITIVE})\n` +
    `Players: ${SEAT_ORDER.map((seat) => `${seat} (?<player${seat}>${PLAYER})`).join(", ")}\n` +
    SEAT_ORDER.map((seat) => `Dealt ${seat}: (?<dealt${seat}>${CARDS})\n`).join("") +
    `Nest: (?<nest>${CARDS})\n` +
    `Bids: (?<bids>${BID}(?:, ${BID})*)\n` +
    `(?:Discards: (?<discards>${CARDS})\n)?` +
    `(?:Trump: (?<trumpSeat>${SEAT}) (?<trumpColor>${COLOR})\n)?` +
    `(?<tricks>(?:Trick ${POSITIVE} ${SEAT}: ${CARDS}\n)*)` +
    `Flagged: (?<flagged>${DECISION})$`,
);

export function formatMisplayReport(report: MisplayReport): string {
  const gameData = formatGameData(report);
  const block = ["```", ...gameData, `Check: ${crc32(gameData.join("\n"))}`, "```"];
  if (report.note === null) return block.join("\n");

  const note = report.note.split("\n").map((line) => (line === "" ? ">" : `> ${line}`));
  return ["Note:", ...note, "", ...block].join("\n");
}

function formatGameData({ appVersion, hand, flagged }: MisplayReport): string[] {
  const { rules, startingScores, decisions } = hand;
  const bids = decisions.flatMap((d) => (d.kind === "bid" ? [`${d.seat} ${bidText(d)}`] : []));
  const tricks: Array<{ leader: Seat; cards: CardId[] }> = [];
  for (const decision of decisions) {
    if (decision.kind !== "play") continue;
    const trick = (tricks[decision.trickIndex] ??= { leader: decision.seat, cards: [] });
    trick.cards.push(decision.cardId);
  }

  return [
    "Rook misplay report v1",
    `App: ${appVersion}`,
    `Hand: ${hand.handNumber + 1}`,
    `Dealer: ${hand.dealer}`,
    `Scores: NS ${startingScores.NS}, EW ${startingScores.EW}`,
    `Rules: win ${rules.winThreshold}, bust ${rules.bustThreshold}, ` +
      `bids ${rules.minimumBid} to ${rules.maximumBid} by ${rules.bidIncrement}`,
    `Players: ${SEAT_ORDER.map((seat) => {
      const player = hand.players[seat];
      return `${seat} ${player === "human" ? player : `bot ${player}`}`;
    }).join(", ")}`,
    ...SEAT_ORDER.map((seat) => `Dealt ${seat}: ${hand.dealtHands[seat].join(" ")}`),
    `Nest: ${hand.nest.join(" ")}`,
    `Bids: ${bids.join(", ")}`,
    ...(hand.discards.length > 0 ? [`Discards: ${hand.discards.join(" ")}`] : []),
    ...decisions.flatMap((d) => (d.kind === "trump" ? [`Trump: ${d.seat} ${d.color}`] : [])),
    ...tricks.map(({ leader, cards }, i) => `Trick ${i + 1} ${leader}: ${cards.join(" ")}`),
    `Flagged: ${formatDecision(flagged)}`,
  ];
}

/** Never throws. The position is the one immediately before the flagged decision. */
export function parseMisplayReport(
  text: string,
): { ok: true; report: MisplayReport; position: GameState } | Failure {
  const lines = text.split(LINE_ENDING).map((line) => line.trimStart());
  const trimmed = lines.map((line) => line.trimEnd());

  const versionLines = trimmed.flatMap((line, index) => {
    const version = VERSION_LINE.exec(line)?.[1];
    return version === undefined ? [] : [{ version, index }];
  });
  const [start, ...others] = versionLines;
  if (start === undefined) return failure("No misplay report was found in this text.");
  if (others.length > 0) return failure("The text holds more than one misplay report.");
  if (start.version !== "1") {
    return failure(`Report format version v${start.version} isn't supported. Only v1 can be read.`);
  }

  const block = trimmed.slice(start.index).filter((line) => line !== "");
  const checkIndex = block.findIndex((line) => CHECK_LINE.test(line));
  if (checkIndex === -1) return failure("The report is cut off. It has no complete Check line.");

  const gameData = block.slice(0, checkIndex).join("\n");
  if (block[checkIndex] !== `Check: ${crc32(gameData)}`) {
    return failure("The report was altered or damaged. Its game data doesn't match its checksum.");
  }

  const fields = GAME_DATA.exec(gameData)?.groups as Record<string, string | undefined> | undefined;
  if (fields === undefined) return failure("The report's lines don't follow the v1 format.");

  const hand = handFromFields(fields);
  const rebuilt = rebuildPosition(hand, fields["flagged"]!);
  if (!rebuilt.ok) return rebuilt;

  return {
    ok: true,
    report: {
      appVersion: fields["app"]!,
      hand,
      flagged: rebuilt.flagged,
      note: readNote(lines.slice(0, start.index)),
    },
    position: rebuilt.position,
  };
}

function handFromFields(fields: Record<string, string | undefined>): HandLog {
  const number = (name: string) => Number(fields[name]);
  const cards = (name: string) => fields[name]?.split(" ") ?? [];
  const rules: GameRules = {
    ...DEFAULT_RULES,
    winThreshold: number("win"),
    bustThreshold: number("bust"),
    minimumBid: number("minimum"),
    maximumBid: number("maximum"),
    bidIncrement: number("increment"),
  };

  const decisions = fields["bids"]!.split(", ").map((bid, bidIndex): HandDecision => {
    const [seat, action] = bid.split(" ") as [Seat, string];
    if (action === "pass") return { kind: "bid", bidIndex, seat, action };
    return action === "moon"
      ? { kind: "bid", bidIndex, seat, action, amount: rules.maximumBid }
      : { kind: "bid", bidIndex, seat, action: "bid", amount: Number(action) };
  });
  if (fields["trumpSeat"] !== undefined) {
    decisions.push({
      kind: "trump",
      seat: fields["trumpSeat"] as Seat,
      color: fields["trumpColor"] as Color,
    });
  }
  for (const [, trick, leader, played] of fields["tricks"]!.matchAll(/^Trick (\d+) (.): (.+)$/gm)) {
    let seat = leader as Seat;
    for (const cardId of played!.split(" ")) {
      decisions.push({ kind: "play", trickIndex: Number(trick) - 1, seat, cardId });
      seat = nextSeat(seat);
    }
  }

  return {
    handNumber: number("hand") - 1,
    dealer: fields["dealer"] as Seat,
    rules,
    startingScores: { NS: number("NS"), EW: number("EW") },
    players: perSeat((seat) => {
      const player = fields[`player${seat}`]!;
      return player === "human" ? player : (Number(player.slice("bot ".length)) as BotDifficulty);
    }),
    dealtHands: perSeat((seat) => cards(`dealt${seat}`)),
    nest: cards("nest"),
    discards: cards("discards"),
    decisions,
  };
}

function readNote(linesBeforeReport: string[]): string | null {
  const labelIndex = linesBeforeReport.map((line) => line.trimEnd()).lastIndexOf("Note:");
  if (labelIndex === -1) return null;
  const quoted = linesBeforeReport.slice(labelIndex).filter((line) => line.startsWith(">"));
  return cleanNote(quoted.map((line) => line.replace(/^> ?/, "")).join("\n"));
}

export function cleanNote(note: string): string | null {
  const cleaned = note
    .split(LINE_ENDING)
    .join("\n")
    .replace(CONTROL_CHARACTERS, "")
    .replace(LONE_SURROGATES, "\ufffd")
    .trim();
  return cleaned === "" ? null : cleaned;
}

function crc32(text: string): string {
  let crc = 0xffffffff;
  for (const byte of new TextEncoder().encode(text)) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (~crc >>> 0).toString(16).padStart(8, "0");
}
