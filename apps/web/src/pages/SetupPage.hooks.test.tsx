import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { useGameStore } from "@/store/gameStore";
import SetupPage, { SetupView } from "./SetupPage";
import type { SetupViewProps } from "./SetupPage";

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return { ...actual, useEffect: () => {} };
});

vi.mock("react-router", () => ({
  useNavigate: () => vi.fn(),
}));

vi.mock("@/store/gameStore", async (importOriginal) => {
  const { useGameStore: real } = await importOriginal<typeof import("@/store/gameStore")>();
  const readWithoutSubscribing = (selector: (s: unknown) => unknown) => selector(real.getState());
  return { useGameStore: Object.assign(readWithoutSubscribing, real) };
});

type CheckboxProps = { checked: boolean; onChange: (e: unknown) => void };

function elementsOf(node: React.ReactNode): React.ReactElement[] {
  if (!React.isValidElement<{ children?: React.ReactNode }>(node)) return [];
  return [node, ...React.Children.toArray(node.props.children).flatMap(elementsOf)];
}

function renderCheckbox(): CheckboxProps {
  const page = SetupPage();
  expect(page.type).toBe(SetupView);
  const view = SetupView(page.props as SetupViewProps);
  const checkbox = elementsOf(view).find((el) => (el.props as { type?: string }).type === "checkbox");
  expect(checkbox).toBeDefined();
  return checkbox!.props as CheckboxProps;
}

describe("SetupPage misplay reports setting", () => {
  beforeEach(() => {
    useGameStore.setState({ misplayReportsEnabled: false });
  });

  it.each([true, false])("shows the store's value when it is %s", (enabled) => {
    useGameStore.setState({ misplayReportsEnabled: enabled });

    expect(renderCheckbox().checked).toBe(enabled);
  });

  it("updates the store when toggled on and off", () => {
    renderCheckbox().onChange({ target: { checked: true } });
    expect(useGameStore.getState().misplayReportsEnabled).toBe(true);
    expect(renderCheckbox().checked).toBe(true);

    renderCheckbox().onChange({ target: { checked: false } });
    expect(useGameStore.getState().misplayReportsEnabled).toBe(false);
  });
});
