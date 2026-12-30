import { expect, beforeEach } from "vitest";
import { isValidElement } from "react";
import type { ReactElement, ReactNode } from "react";
import type { HandScore } from "@rook/engine";
import { useGameStore } from "@/store/gameStore";
import { dealtState, setUpPausableTable } from "@/store/gameStore.pause.fixtures";
import type { OverlayKind } from "@/store/gameStore.types";
import { GameOverlayLayer } from "./GamePage";
import type { GameOverlayLayerProps } from "./GamePage";

type Placed = { element: ReactElement; path: string };

/** React keeps an element's state while its path holds. */
function placedElements(node: ReactNode, parentPath = "", slot = 0): Placed[] {
  if (Array.isArray(node)) return node.flatMap((child, i) => placedElements(child, parentPath, i));
  if (!isValidElement<{ children?: ReactNode }>(node)) return [];
  const type = typeof node.type === "function" ? node.type.name : String(node.type);
  const path = `${parentPath}/${slot}:${type}:${node.key}`;
  const children = node.type === GameOverlayLayer
    ? GameOverlayLayer(node.props as GameOverlayLayerProps)
    : node.props.children;
  return [{ element: node, path }, ...placedElements(children, path)];
}

export const elementsOf = (output: ReactNode) => placedElements(output).map(({ element }) => element);

export const pathOf = (output: ReactNode, component: unknown) =>
  placedElements(output).find(({ element }) => element.type === component)?.path;

export function propsOf(output: ReactNode, component: unknown): Record<string, unknown> {
  const element = elementsOf(output).find((el) => el.type === component);
  expect(element).toBeDefined();
  return element!.props as Record<string, unknown>;
}

const HAND_SCORE = { hand: 0, bidder: "N", bidAmount: 100 } as HandScore;

export function showTable(overlay: OverlayKind, misplayReportsEnabled = true) {
  useGameStore.setState({
    gameState: { ...dealtState("N"), winner: overlay === "game-over" ? "NS" : null },
    overlay,
    misplayReportsEnabled,
    pendingHandScore: overlay === "hand-result" ? HAND_SCORE : null,
  });
}

/** Gives every test in the calling file fake timers, no game, and the setting off. */
export function setUpGamePage() {
  setUpPausableTable();

  beforeEach(() => {
    useGameStore.setState({ misplayReportsEnabled: false });
  });
}
