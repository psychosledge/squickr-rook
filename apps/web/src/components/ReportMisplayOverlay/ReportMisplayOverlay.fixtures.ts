import { expect, vi } from "vitest";
import type { ReactElement } from "react";
import type { CardId, HandDecision, Seat } from "@rook/engine";
import type { DecisionGroup, FinishedHand } from "@/utils/flagScreenContent";
import { collectRenderedTree, findByType } from "@/utils/reactTree.fixtures";
import { ReportMisplayView } from "./ReportMisplayOverlay";
import type { ReportMisplayViewProps } from "./ReportMisplayOverlay";

export function propsOf(el: ReactElement | undefined): Record<string, unknown> {
  expect(el).toBeDefined();
  return el!.props as Record<string, unknown>;
}

export const play = (trickIndex: number, seat: Seat, cardId: CardId): HandDecision => ({
  kind: "play",
  trickIndex,
  seat,
  cardId,
});

export const twoTricks = (): DecisionGroup[] => [
  { title: "Current trick", decisions: [play(1, "S", "R14"), play(1, "W", "ROOK")] },
  { title: "Previous trick", decisions: [play(0, "E", "G5"), play(0, "S", "G6"), play(0, "W", "G7")] },
];

export const trumpAndBids = (): DecisionGroup[] => [
  { title: "Trump", decisions: [{ kind: "trump", seat: "W", color: "Red" }] },
  {
    title: "Bids",
    decisions: [
      { kind: "bid", bidIndex: 0, seat: "E", action: "bid", amount: 100 },
      { kind: "bid", bidIndex: 1, seat: "S", action: "pass" },
      { kind: "bid", bidIndex: 2, seat: "W", action: "moon", amount: 200 },
      { kind: "bid", bidIndex: 4, seat: "E", action: "pass" },
    ],
  },
];

export const finishedHand = (): FinishedHand => ({
  startingScores: { NS: 120, EW: -45 },
  seats: [
    {
      seat: "N",
      cards: ["B14", "R5"],
      bids: [{ kind: "bid", bidIndex: 3, seat: "N", action: "pass" }],
      forcedBid: null,
    },
    {
      seat: "E",
      cards: ["G1", "ROOK"],
      bids: [
        { kind: "bid", bidIndex: 0, seat: "E", action: "bid", amount: 100 },
        { kind: "bid", bidIndex: 4, seat: "E", action: "pass" },
      ],
      forcedBid: null,
    },
    {
      seat: "S",
      cards: ["Y10"],
      bids: [{ kind: "bid", bidIndex: 1, seat: "S", action: "pass" }],
      forcedBid: null,
    },
    {
      seat: "W",
      cards: ["R1"],
      bids: [{ kind: "bid", bidIndex: 2, seat: "W", action: "moon", amount: 200 }],
      forcedBid: null,
    },
  ],
});

export function renderView(overrides: Partial<ReportMisplayViewProps> = {}) {
  const props: ReportMisplayViewProps = {
    decisionGroups: twoTricks(),
    finishedHand: null,
    saveStatus: "idle",
    picked: null,
    note: "",
    onPick: vi.fn(),
    onNoteChange: vi.fn(),
    onSave: vi.fn(),
    onCancel: vi.fn(),
    ...overrides,
  };
  const { elements, strings } = collectRenderedTree(ReportMisplayView(props));
  const withRole = (role: string) => elements.find((el) => propsOf(el).role === role);
  return {
    props,
    elements,
    text: strings.join("\n"),
    withRole,
    clickable: elements.filter((el) => propsOf(el).onClick !== undefined),
    buttons: findByType(elements, "button"),
    button: (name: string) => propsOf(elements.find((el) => el.type === "button" && propsOf(el).children === name)),
    groups: findByType(elements, "fieldset").map((el) => {
      const group = collectRenderedTree(el);
      return {
        lines: group.strings,
        radios: group.elements.filter((input) => propsOf(input).type === "radio").map(propsOf),
      };
    }),
    textarea: elements.find((el) => el.type === "textarea"),
  };
}
