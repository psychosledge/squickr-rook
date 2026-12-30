import { describe, it, expect, vi } from "vitest";
import React from "react";
import ReportMisplayOverlay from "./ReportMisplayOverlay";

vi.mock("./ReportMisplayOverlay.module.css", () => ({
  default: { overlay: "overlay", panel: "panel", title: "title", message: "message", btn: "btn" },
}));

function collectTree(node: React.ReactNode): { elements: React.ReactElement[]; text: string } {
  const elements: React.ReactElement[] = [];
  let text = "";
  const visit = (child: React.ReactNode) => {
    if (typeof child === "string") text += `${child}\n`;
    if (!React.isValidElement<{ children?: React.ReactNode }>(child)) return;
    elements.push(child);
    React.Children.forEach(child.props.children, visit);
  };
  visit(node);
  return { elements, text };
}

const propsOf = (el: React.ReactElement) => el.props as Record<string, unknown>;

describe("ReportMisplayOverlay", () => {
  it("is a dialog titled Report misplay that says the game is paused", () => {
    const { elements, text } = collectTree(ReportMisplayOverlay({ onCancel: vi.fn() }));

    const dialog = elements.find((el) => propsOf(el).role === "dialog");
    expect(dialog && propsOf(dialog)["aria-label"]).toBe("Report misplay");
    expect(text).toContain("Report misplay");
    expect(text).toMatch(/game is paused/i);
  });

  it("offers only Cancel, which calls onCancel", () => {
    const onCancel = vi.fn();
    const { elements } = collectTree(ReportMisplayOverlay({ onCancel }));

    const buttons = elements.filter((el) => el.type === "button");
    expect(buttons.map((el) => propsOf(el).children)).toEqual(["Cancel"]);
    (propsOf(buttons[0]!).onClick as () => void)();
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("does nothing when the background is tapped", () => {
    const { elements } = collectTree(ReportMisplayOverlay({ onCancel: vi.fn() }));

    const clickable = elements.filter((el) => propsOf(el).onClick !== undefined);
    expect(clickable.map((el) => el.type)).toEqual(["button"]);
  });
});
