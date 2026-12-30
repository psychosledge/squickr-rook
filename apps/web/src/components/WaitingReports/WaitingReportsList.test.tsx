import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ReactElement } from "react";
import { MAX_MISPLAY_NOTE_LENGTH } from "@rook/engine";
import { useGameStore } from "@/store/gameStore";
import { dealtState, loadGame, setUpPausableTable, tableSnapshot } from "@/store/gameStore.pause.fixtures";
import { sampleReport } from "@/store/misplayReport.fixtures";
import { useMisplayReportStore } from "@/store/misplayReportStore";
import { phoneStorage, savedReports, setUpSavedReports } from "@/store/savedMisplayReports.fixtures";
import { misplayIssueUrl } from "@/utils/misplayIssueUrl";
import { forgetState, startRender } from "@/utils/reactState.fixtures";
import { collectRenderedTree, findByType } from "@/utils/reactTree.fixtures";
import { throws } from "@/utils/storage.fixtures";
import WaitingReportsList from "./WaitingReportsList";

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  const { useStateStub } = await import("@/utils/reactState.fixtures");
  return { ...actual, useState: useStateStub, useEffect: () => {} };
});

vi.mock("@/store/gameStore", async (importOriginal) => {
  const { useGameStore: real } = await importOriginal<typeof import("@/store/gameStore")>();
  const readWithoutSubscribing = (selector: (s: unknown) => unknown) => selector(real.getState());
  return { useGameStore: Object.assign(readWithoutSubscribing, real) };
});

vi.mock("@/store/misplayReportStore", async (importOriginal) => {
  const { useMisplayReportStore: real } = await importOriginal<typeof import("@/store/misplayReportStore")>();
  const readWithoutSubscribing = (selector: (s: unknown) => unknown) => selector(real.getState());
  return { useMisplayReportStore: Object.assign(readWithoutSubscribing, real) };
});

vi.mock("./WaitingReportsList.module.css", () => ({ default: {} }));

setUpPausableTable();
setUpSavedReports();
beforeEach(forgetState);

const PREFIX = "rookMisplayReport:";
const propsOf = (el: ReactElement) => el.props as Record<string, unknown>;

function saveReport(note?: string, gameId = "earlier game") {
  expect(useMisplayReportStore.getState().add({ gameId, report: sampleReport(note) })).toBe(true);
}

function addUnreadable(id: string) {
  phoneStorage().set(PREFIX + id, "{");
  useMisplayReportStore.setState((s) => ({ unreadableIds: [...s.unreadableIds, id] }));
}

const labelled = (elements: ReactElement[], label: string) =>
  elements.find((el) => (el.type === "button" || el.type === "a") && propsOf(el).children === label);

function open(onClose = vi.fn()) {
  startRender();
  const { elements, strings } = collectRenderedTree(WaitingReportsList({ onClose }));
  const items = findByType(elements, "li").map((li) => {
    const item = collectRenderedTree(li);
    return {
      text: item.strings.join("\n"),
      paragraphs: findByType(item.elements, "p").length,
      controls: item.elements.filter((el) => el.type === "button" || el.type === "a").map((el) => propsOf(el).children),
      control: (label: string) => {
        const found = labelled(item.elements, label);
        expect(found, label).toBeDefined();
        return propsOf(found!);
      },
      alerts: item.elements.filter((el) => propsOf(el).role === "alert").map((el) => propsOf(el).children),
    };
  });
  return {
    items,
    text: strings.join("\n"),
    dialog: elements.find((el) => propsOf(el).role === "dialog"),
    close: () => (propsOf(labelled(elements, "Close")!).onClick as () => void)(),
  };
}

function press(index: number, label: string) {
  const { onClick, disabled } = open().items[index]!.control(label);
  expect(disabled).not.toBe(true);
  (onClick as () => void)();
}

const RESTING_CONTROLS = ["Send", "Mark as sent", "Delete"];

describe("the list", () => {
  it("shows each report's flagged decision, note and saved time, oldest first", () => {
    vi.setSystemTime(new Date(2026, 0, 5, 15, 30));
    saveReport("  threw away a trump\nwith the lead");
    vi.setSystemTime(new Date(2026, 1, 9, 9, 15));
    saveReport();

    const { items } = open();

    expect(items).toHaveLength(2);
    expect(items[0]!.text).toMatch(/P2 played \w+, hand 1 trick 1/);
    expect(items[0]!.text).toContain("threw away a trump\nwith the lead");
    expect(items[0]!.text).toContain(new Date(2026, 0, 5, 15, 30).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }));
    expect(items[1]!.text).toContain(new Date(2026, 1, 9, 9, 15).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }));
    expect(items[1]!.text).not.toMatch(/null|undefined/);
    expect(items[0]!.paragraphs).toBe(3);
    expect(items[1]!.paragraphs).toBe(2);
  });

  it("is a dialog that says submitted reports and notes are public", () => {
    saveReport();

    const { dialog, text } = open();

    expect(propsOf(dialog!)).toMatchObject({ "aria-modal": "true", "aria-label": "Waiting reports" });
    expect(text).toContain("Submitted reports and notes are public.");
  });

  it("closes through onClose", () => {
    saveReport();
    const onClose = vi.fn();

    open(onClose).close();

    expect(onClose).toHaveBeenCalledOnce();
  });

  it("offers only Delete for an unreadable report, and removes just that one", () => {
    saveReport();
    addUnreadable("bad");
    expect(open().items[1]!.text).toContain("This report can't be read.");
    expect(open().items[1]!.controls).toEqual(["Delete"]);

    press(1, "Delete");
    expect(phoneStorage().has(PREFIX + "bad")).toBe(true);
    press(1, "Delete");

    expect(phoneStorage().has(PREFIX + "bad")).toBe(false);
    expect(useMisplayReportStore.getState().unreadableIds).toEqual([]);
    expect(savedReports()).toHaveLength(1);
  });

  it("doesn't say it's empty when only an unreadable report is listed", () => {
    addUnreadable("bad");

    expect(open().items).toHaveLength(1);
    expect(open().text).not.toContain("No reports are waiting.");
  });

  it("says so once nothing is left", () => {
    saveReport();
    press(0, "Delete");
    press(0, "Delete");

    expect(open().items).toEqual([]);
    expect(open().text).toContain("No reports are waiting.");
  });
});

describe("Send", () => {
  it("is a link to the prefilled issue in a new tab, cut off from this one", () => {
    saveReport("a & b");

    expect(open().items[0]!.control("Send")).toMatchObject({
      href: misplayIssueUrl(savedReports()[0]!.report),
      target: "_blank",
      rel: "noopener noreferrer",
    });
  });

  it("has nothing that runs in the app, so the report stays and can be sent again", () => {
    saveReport();

    expect(open().items[0]!.control("Send").onClick).toBeUndefined();
    expect(open().items[0]!.controls).toEqual(RESTING_CONTROLS);
  });

  it("waits for the hand being played, and is released by a new game", () => {
    loadGame(dealtState("N"), { gameId: "this game" });
    saveReport(undefined, "this game");
    saveReport(undefined, "earlier game");

    const [current, earlier] = open().items;
    expect(current!.controls).toEqual(["Available when this hand ends", "Mark as sent", "Delete"]);
    expect(current!.control("Available when this hand ends")).toMatchObject({ disabled: true });
    expect(earlier!.controls).toEqual(RESTING_CONTROLS);

    useGameStore.setState({ gameId: "new game" });
    expect(open().items[0]!.controls).toEqual(RESTING_CONTROLS);
  });

  it("is blocked with a message when the link would be too long, and the note is shown whole", () => {
    saveReport();
    const [saved] = savedReports();
    const note = "漢".repeat(MAX_MISPLAY_NOTE_LENGTH * 2);
    useMisplayReportStore.setState({ saved: [{ ...saved!, report: { ...saved!.report, note } }] });

    const [item] = open().items;

    expect(item!.control("Send")).toMatchObject({ disabled: true });
    expect(item!.control("Send").href).toBeUndefined();
    expect(item!.text).toContain("This report is too long to send.");
    expect(item!.text).toContain(note);
  });
});

describe("removing a report", () => {
  beforeEach(() => {
    saveReport("first");
    saveReport("second");
  });

  it.each([
    { action: "Mark as sent", question: "Mark this report as sent? It will be removed from your phone." },
    { action: "Delete", question: "Delete this report? It can't be recovered." },
  ])("$action asks first, and removes only that report for good once confirmed", ({ action, question }) => {
    press(1, action);

    expect(savedReports()).toHaveLength(2);
    expect(phoneStorage().size).toBe(2);
    expect(open().items[1]!.text).toContain(question);
    expect(open().items[1]!.controls).toEqual(["Send", "Cancel", action]);

    press(1, action);

    expect(savedReports().map(({ report }) => report.note)).toEqual(["first"]);
    expect(phoneStorage().size).toBe(1);
    expect(open().items).toHaveLength(1);
  });

  it("keeps the report on Cancel", () => {
    press(1, "Delete");
    press(1, "Cancel");

    expect(phoneStorage().size).toBe(2);
    expect(open().items[1]!.controls).toEqual(RESTING_CONTROLS);
  });

  it("holds the other reports' removals while it asks", () => {
    press(0, "Delete");

    const other = open().items[1]!;
    expect(other.controls).toEqual(RESTING_CONTROLS);
    expect(other.control("Mark as sent").disabled).toBe(true);
    expect(other.control("Delete").disabled).toBe(true);
  });

  it("keeps the report and tells the player when the phone refuses, until a retry works", () => {
    const refusal = vi.spyOn(localStorage, "removeItem").mockImplementation(throws);
    press(0, "Delete");
    press(0, "Delete");

    const [refused, other] = open().items;
    expect(refused!.text).toContain("first");
    expect(refused!.alerts).toEqual(["Your phone couldn't remove this report. Try again."]);
    expect(refused!.controls).toEqual(RESTING_CONTROLS);
    expect(other!.alerts).toEqual([]);
    expect(phoneStorage().size).toBe(2);

    refusal.mockRestore();
    press(0, "Delete");
    press(0, "Delete");

    expect(savedReports().map(({ report }) => report.note)).toEqual(["second"]);
    expect(open().items[0]!.alerts).toEqual([]);
  });

  it("clears a refused report's message once another report is removed", () => {
    const refusal = vi.spyOn(localStorage, "removeItem").mockImplementation(throws);
    press(0, "Delete");
    press(0, "Delete");
    expect(open().items[0]!.alerts).toHaveLength(1);

    refusal.mockRestore();
    press(1, "Delete");
    press(1, "Delete");

    expect(savedReports().map(({ report }) => report.note)).toEqual(["first"]);
    expect(open().items[0]!.alerts).toEqual([]);
  });
});

it("leaves the game alone while reports are asked about and removed", () => {
  loadGame(dealtState("N"), { gameId: "this game", overlay: "hand-result" });
  saveReport();
  const before = tableSnapshot();

  press(0, "Mark as sent");
  press(0, "Mark as sent");

  expect(savedReports()).toEqual([]);
  expect(tableSnapshot()).toEqual(before);
});
