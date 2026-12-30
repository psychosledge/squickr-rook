import { expect, vi } from "vitest";
import type { ReactElement } from "react";
import type { CardId, Seat } from "@rook/engine";
import type { PlayDecision } from "@/utils/flaggablePlays";
import { collectRenderedTree, findByType } from "@/utils/reactTree.fixtures";
import { ReportMisplayView } from "./ReportMisplayOverlay";
import type { ReportMisplayViewProps } from "./ReportMisplayOverlay";

export function propsOf(el: ReactElement | undefined): Record<string, unknown> {
  expect(el).toBeDefined();
  return el!.props as Record<string, unknown>;
}

export const play = (trickIndex: number, seat: Seat, cardId: CardId): PlayDecision => ({
  kind: "play",
  trickIndex,
  seat,
  cardId,
});

export const twoTricks = () => ({
  current: [play(1, "S", "R14"), play(1, "W", "ROOK")],
  previous: [play(0, "E", "G5"), play(0, "S", "G6"), play(0, "W", "G7")],
});

export function renderView(overrides: Partial<ReportMisplayViewProps> = {}) {
  const props: ReportMisplayViewProps = {
    plays: twoTricks(),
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
