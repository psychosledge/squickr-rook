import { vi } from "vitest";
import {
  applyEvent,
  createMisplayReport,
  handLogFromEvents,
  legalCommands,
  makeXorshift32,
  reduceEvents,
  validateCommand,
} from "@rook/engine";
import type { GameCommand, GameEvent, HandDecision, MisplayReport } from "@rook/engine";
import { gameStarted, store } from "./gameStore.pause.fixtures";

type CommandOf<T extends GameCommand["type"]> = Extract<GameCommand, { type: T }>;

const isPlay = (d: HandDecision) => d.kind === "play";

/** A report on the first play by a bot, in a hand where everyone passed. */
export function sampleReport(note?: string): MisplayReport {
  const events: GameEvent[] = [gameStarted("N")];
  let state = reduceEvents(events);
  let flagged: HandDecision | undefined;
  while (flagged === undefined) {
    const command = legalCommands(state, state.activePlayer!)[0]!;
    const result = validateCommand(state, command, state.rules);
    if (!result.ok) throw new Error(result.error);
    state = result.events.reduce(applyEvent, state);
    events.push(...result.events);
    flagged = handLogFromEvents(events, 0)!.decisions.find((d) => isPlay(d) && d.seat !== "N");
  }
  const created = createMisplayReport({
    hand: handLogFromEvents(events, 0)!,
    flagged,
    appVersion: "1.10.0",
    ...(note === undefined ? {} : { note }),
  });
  if (!created.ok) throw new Error(created.error);
  return created.report;
}

/** Makes the next deals and bot choices the same on every run. */
export function seedRandomness(seed: number) {
  vi.spyOn(Math, "random").mockImplementation(makeXorshift32(seed));
}

export function startExpertGame(seed: number) {
  seedRandomness(seed);
  store().startGame({ E: 5, S: 5, W: 5 });
}

/** Plays the player's turns and lets the bots act until `done`. Needs fake timers. */
export function playUntil(done: () => boolean, playerBid: "pass" | "highest" = "pass") {
  for (let step = 0; step < 3000; step++) {
    if (done()) return;
    if (store().botTimeoutId !== null) vi.advanceTimersToNextTimer();
    else takePlayerTurn(playerBid);
  }
  throw new Error("the game never reached that point");
}

function takePlayerTurn(playerBid: "pass" | "highest") {
  const { overlay } = store();
  if (overlay === "game-over") throw new Error("the game ended first");
  if (overlay === "hand-result") {
    store().acknowledgeHandResult();
    return;
  }
  const legal = legalCommands(store().gameState!, "N");
  const legalOf = <T extends GameCommand["type"]>(type: T) =>
    legal.filter((c): c is CommandOf<T> => c.type === type);

  if (overlay === "bidding") {
    const highest = legalOf("PlaceBid").pop();
    if (playerBid === "highest" && highest) store().humanPlaceBid(highest.amount);
    else store().humanPassBid();
  } else if (overlay === "nest") {
    legalOf("DiscardCard").slice(0, 5).forEach((c) => store().toggleDiscard(c.cardId));
    store().confirmDiscards();
  } else if (overlay === "trump") {
    store().humanSelectTrump("Black");
  } else {
    store().humanPlayCard(legalOf("PlayCard")[0]!.cardId);
  }
}
