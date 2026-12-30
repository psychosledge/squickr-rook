import { describe, it, expect } from "vitest";
import { MAX_MISPLAY_NOTE_LENGTH, createMisplayReport, parseMisplayReport } from "@rook/engine";
import type { HandLog, MisplayReport } from "@rook/engine";
import { setUpPausableTable, store } from "@/store/gameStore.pause.fixtures";
import { longestHand, playUntil, sampleReport, startExpertGame } from "@/store/misplayReport.fixtures";
import { expectSavedPosition, savedReports, setUpSavedReports } from "@/store/savedMisplayReports.fixtures";
import { misplayIssueUrl } from "./misplayIssueUrl";

setUpPausableTable();
setUpSavedReports();

function issueFrom(report: MisplayReport) {
  const url = new URL(misplayIssueUrl(report)!);
  return { url, title: url.searchParams.get("title")!, body: url.searchParams.get("body")! };
}

function withNote({ hand, flagged }: Pick<MisplayReport, "hand" | "flagged">, note: string): MisplayReport {
  const created = createMisplayReport({ hand, flagged, appVersion: "1.10.0", note });
  if (!created.ok) throw new Error(created.error);
  return created.report;
}

describe("the prefilled issue", () => {
  it("opens a new issue in this repo, with only a title and a body", () => {
    const { url } = issueFrom(sampleReport());

    expect(url.origin + url.pathname).toBe("https://github.com/psychosledge/squickr-rook/issues/new");
    expect([...url.searchParams.keys()]).toEqual(["title", "body"]);
  });

  it("names the flagged decision in the title and in a heading above the report, with the note once", () => {
    const { title, body } = issueFrom(sampleReport("threw away a trump"));

    const summary = /^Bot misplay: (P2 played \w+, hand 1 trick 1)$/.exec(title)?.[1];
    expect(summary).toBeDefined();
    expect(body.startsWith(`## ${summary}\n\nNote:\n> threw away a trump\n\n`)).toBe(true);
    expect(body.split("threw away a trump")).toHaveLength(2);
  });
});

describe("the body read back out of the link", () => {
  it.each([
    "a & b = c # d + e % f %20 ? g",
    "first\nsecond\r\nthird\n\nlast",
    "`code` and\n```\na fence\n```",
    "Rook misplay report v1\nApp: 9\nCheck: 00000000",
    "🃏 👩‍👩‍👧 é 漢字",
    "cut emoji \ud83c",
    "\udccf cut emoji",
    "<b>\"quoted\"</b> 'n' [link](x)",
  ])("rebuilds the position from the game, with the note %j", (note) => {
    startExpertGame(3);
    playUntil(() => store().gameState!.tricksPlayed === 4);
    const flagged = store().eventLog.flatMap((e) =>
      e.type === "CardPlayed" && e.trickIndex === 3 && e.seat === "E"
        ? [{ kind: "play" as const, trickIndex: 3, seat: e.seat, cardId: e.cardId }]
        : [],
    )[0]!;
    const original = expectSavedPosition(flagged, 0);
    const report = withNote(savedReports()[0]!.report, note);

    const rebuilt = parseMisplayReport(issueFrom(report).body);

    expect(rebuilt).toStrictEqual({ ok: true, report, position: original });
    expect(report.note).not.toBeNull();
  });
});

describe("the link's length", () => {
  const urlLengths = (hand: HandLog, note: string) =>
    hand.decisions
      .filter(({ seat }) => seat !== "N")
      .map((flagged) => misplayIssueUrl(withNote({ hand, flagged }, note))?.length ?? Infinity);

  it.each([
    { name: "three-byte characters", note: "漢".repeat(MAX_MISPLAY_NOTE_LENGTH) },
    { name: "one-character lines", note: "漢\n".repeat(MAX_MISPLAY_NOTE_LENGTH / 2 - 1) + "漢漢" },
    { name: "emoji", note: "🃏".repeat(MAX_MISPLAY_NOTE_LENGTH / 2) },
    { name: "cut emoji", note: "\ud83c".repeat(MAX_MISPLAY_NOTE_LENGTH) },
  ])("stays under 8,000 for a complete hand, the longest auction and a full note of $name", ({ note }) => {
    const hand = longestHand();
    expect(hand.decisions.filter((d) => d.kind === "bid")).toHaveLength(24);
    expect(note).toHaveLength(MAX_MISPLAY_NOTE_LENGTH);

    const lengths = urlLengths(hand, note);

    expect(Math.max(...lengths)).toBeLessThan(8000);
    expect(Math.min(...lengths)).toBeGreaterThan(4000);
  });

  it("gives no link once the encoded address reaches 8,000", () => {
    const report = sampleReport();
    const withLength = (length: number) => ({ ...report, note: "x".repeat(length) });
    const fixedPart = misplayIssueUrl(withLength(1))!.length - 1;

    expect(misplayIssueUrl(withLength(7999 - fixedPart))).toHaveLength(7999);
    expect(misplayIssueUrl(withLength(8000 - fixedPart))).toBeNull();
  });
});
