import { describe, it, expect, vi } from "vitest";
import React from "react";
import HandHistoryModal from "./HandHistoryModal";
import type { HandHistoryRow } from "@/utils/handHistory";
import {
  collectRenderedTree,
  flattenRenderedText,
  findByType,
  findByClass,
} from "@/utils/reactTree.fixtures";

// Mock CSS modules
vi.mock("./HandHistoryModal.module.css", () => ({
  default: {
    backdrop: "backdrop",
    panel: "panel",
    header: "header",
    closeBtn: "closeBtn",
    body: "body",
  },
}));

// Mock HandHistoryTable so we can test integration without its internals
vi.mock("../HandHistoryTable/HandHistoryTable", () => ({
  default: ({ rows }: { rows: HandHistoryRow[] }) => {
    if (rows.length === 0) {
      return React.createElement("p", { "data-testid": "empty-table" }, "No hands played yet");
    }
    return React.createElement(
      "table",
      { "aria-label": "Hand history", "data-testid": "hand-table" },
      React.createElement(
        "tbody",
        null,
        rows.map((r) =>
          React.createElement("tr", { key: r.handNumber },
            React.createElement("td", null, `H${r.handNumber}`)
          )
        )
      )
    );
  },
}));

// ---------------------------------------------------------------------------
// Fixture helpers
// ---------------------------------------------------------------------------

function makeRow(overrides: Partial<HandHistoryRow> = {}): HandHistoryRow {
  return {
    handNumber: 1,
    bidderTeam: "NS",
    bidderSeat: "N",
    bidderLabel: "You",
    bidAmount: 120,
    bidMade: true,
    shotMoon: false,
    moonShooterWentSet: false,
    moonOutcome: null,
    nsDelta: 120,
    ewDelta: -120,
    nsCumulative: 120,
    ewCumulative: -120,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("HandHistoryModal", () => {
  it('1. renders "Hand History" h2 heading', () => {
    const onClose = vi.fn();
    const tree = HandHistoryModal({ rows: [], onClose });
    const { elements, strings } = collectRenderedTree(tree);
    const h2s = findByType(elements, "h2");
    expect(h2s).toHaveLength(1);
    const h2Text = flattenRenderedText(h2s[0]);
    expect(h2Text).toBe("Hand History");
    expect(strings.join("")).toContain("Hand History");
  });

  it("2. clicking the close button calls onClose", () => {
    const onClose = vi.fn();
    const tree = HandHistoryModal({ rows: [], onClose });
    const { elements } = collectRenderedTree(tree);
    const closeBtns = findByClass(elements, "closeBtn");
    expect(closeBtns).toHaveLength(1);
    const onClick = (closeBtns[0].props as Record<string, unknown>).onClick as () => void;
    onClick();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("3. clicking the backdrop calls onClose", () => {
    const onClose = vi.fn();
    const tree = HandHistoryModal({ rows: [], onClose });
    const { elements } = collectRenderedTree(tree);
    const backdrops = findByClass(elements, "backdrop");
    expect(backdrops).toHaveLength(1);
    const onClick = (backdrops[0].props as Record<string, unknown>).onClick as () => void;
    onClick();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("4. clicking the panel does NOT call onClose (stopPropagation)", () => {
    const onClose = vi.fn();
    const tree = HandHistoryModal({ rows: [], onClose });
    const { elements } = collectRenderedTree(tree);
    const panels = findByClass(elements, "panel");
    expect(panels).toHaveLength(1);
    const onClick = (panels[0].props as Record<string, unknown>).onClick as (
      e: { stopPropagation: () => void }
    ) => void;
    // Simulate a click event with stopPropagation
    const fakeEvent = { stopPropagation: vi.fn() };
    onClick(fakeEvent);
    expect(onClose).not.toHaveBeenCalled();
    expect(fakeEvent.stopPropagation).toHaveBeenCalledOnce();
  });

  it('5. empty rows renders HandHistoryTable showing "No hands played yet"', () => {
    const onClose = vi.fn();
    const tree = HandHistoryModal({ rows: [], onClose });
    const { strings } = collectRenderedTree(tree);
    expect(strings.join("")).toContain("No hands played yet");
  });

  it("6. non-empty rows renders HandHistoryTable with row data visible", () => {
    const onClose = vi.fn();
    const rows = [makeRow({ handNumber: 1 }), makeRow({ handNumber: 2 })];
    const tree = HandHistoryModal({ rows, onClose });
    const { strings } = collectRenderedTree(tree);
    const joined = strings.join("");
    expect(joined).toContain("H1");
    expect(joined).toContain("H2");
  });

  it("7. panel has role=dialog, aria-modal, aria-labelledby and h2 has matching id", () => {
    const onClose = vi.fn();
    const tree = HandHistoryModal({ rows: [], onClose });
    const { elements } = collectRenderedTree(tree);
    const panels = findByClass(elements, "panel");
    expect(panels).toHaveLength(1);
    const panelProps = panels[0].props as Record<string, unknown>;
    expect(panelProps.role).toBe("dialog");
    expect(panelProps["aria-modal"]).toBe("true");
    expect(panelProps["aria-labelledby"]).toBe("hand-history-modal-title");

    const h2s = findByType(elements, "h2");
    expect(h2s).toHaveLength(1);
    const h2Props = h2s[0].props as Record<string, unknown>;
    expect(h2Props.id).toBe("hand-history-modal-title");
  });

  it("8. pressing Escape on the panel calls onClose", () => {
    const onClose = vi.fn();
    const tree = HandHistoryModal({ rows: [], onClose });
    const { elements } = collectRenderedTree(tree);
    const panels = findByClass(elements, "panel");
    expect(panels).toHaveLength(1);
    const onKeyDown = (panels[0].props as Record<string, unknown>).onKeyDown as (
      e: { key: string }
    ) => void;
    onKeyDown({ key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });
});
