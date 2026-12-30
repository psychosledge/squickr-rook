import { describe, it, expect, vi } from "vitest";
import { MAX_MISPLAY_NOTE_LENGTH } from "@rook/engine";
import { collectRenderedTree } from "@/utils/reactTree.fixtures";
import { finishedHand, play, propsOf, renderView, trumpAndBids, twoTricks } from "./ReportMisplayOverlay.fixtures";

vi.mock("./ReportMisplayOverlay.module.css", () => ({ default: {} }));

function bidLines(text: string) {
  const lines = text.split("\n");
  return ["You", "P2", "P3", "P4"].map((name) => lines[lines.indexOf(name) + 1]);
}

const click = (props: Record<string, unknown>) => (props.onClick as () => void)();

describe("ReportMisplayView", () => {
  it("is a dialog titled Report misplay that says the game is paused", () => {
    const { withRole, text } = renderView();

    expect(propsOf(withRole("dialog"))["aria-label"]).toBe("Report misplay");
    expect(propsOf(withRole("dialog"))["aria-modal"]).toBe("true");
    expect(text).toContain("Report misplay");
    expect(text).toMatch(/game is paused/i);
  });

  it("does nothing when the background is tapped", () => {
    const { clickable } = renderView();

    expect(clickable.map((el) => el.type)).toEqual(["button", "button"]);
  });

  it("lists the plays of both tricks by table name and card", () => {
    const { groups } = renderView();

    expect(groups.map((group) => group.lines)).toEqual([
      ["Current trick", "P3 played Red 14", "P4 played the Rook"],
      ["Previous trick", "P2 played Green 5", "P3 played Green 6", "P4 played Green 7"],
    ]);
  });

  it("lists trump and bids after the tricks, in auction order", () => {
    const { groups } = renderView({ decisionGroups: [...twoTricks(), ...trumpAndBids()] });

    expect(groups.slice(2).map((group) => group.lines)).toEqual([
      ["Trump", "P4 chose Red"],
      ["Bids", "P2: 100", "P3: Pass", "P4: Shoot the moon", "P2: Pass"],
    ]);
  });

  it("shares one selection between plays, trump and bids", () => {
    const pass = trumpAndBids()[1]!.decisions[1]!;
    const { groups, props } = renderView({ decisionGroups: [...twoTricks(), ...trumpAndBids()], picked: pass });
    const radios = groups.flatMap((group) => group.radios);

    expect(radios.map((radio) => radio.checked)).toEqual([
      false, false, false, false, false, false, false, true, false, false,
    ]);
    expect(new Set(radios.map((radio) => radio.name)).size).toBe(1);

    (radios[5]!.onChange as () => void)();
    expect(props.onPick).toHaveBeenCalledExactlyOnceWith({ kind: "trump", seat: "W", color: "Red" });
  });

  it("offers bids alone during bidding, with no line about tricks", () => {
    const { groups, text, button } = renderView({ decisionGroups: [trumpAndBids()[1]!] });

    expect(groups).toHaveLength(1);
    expect(text).not.toMatch(/trick|played/i);
    expect(button("Save")).toBeDefined();
  });

  it("shows no dealt hands or scores during a hand", () => {
    const { text } = renderView();

    expect(text).not.toMatch(/dealt|scores/i);
  });

  it("shows each seat's dealt cards and bids, and the starting scores, once the hand is finished", () => {
    const { text, elements } = renderView({
      decisionGroups: [{ title: "Final trick", decisions: [play(9, "E", "G5")] }, ...trumpAndBids()],
      finishedHand: finishedHand(),
    });
    const cardNames = elements.filter((el) => propsOf(el).role === "img").map((el) => propsOf(el)["aria-label"]);

    expect(cardNames).toEqual(["Black 14", "Red 5", "Green 1", "the Rook", "Yellow 10", "Red 1"]);
    expect(bidLines(text)).toEqual(["Pass", "100, Pass", "Pass", "Shoot the moon"]);
    expect(text).toContain("Scores at the start: You & P3 120, P2 & P4 -45");
    expect(text).toContain("Final trick\nP2 played Green 5");
    expect(text).not.toMatch(/Current trick|Previous trick|No bot has played yet/);
  });

  it("prints each dealt card's number and color letter", () => {
    const { elements } = renderView({ finishedHand: finishedHand() });
    const cards = elements.filter((el) => propsOf(el).role === "img");

    expect(cards.map((el) => collectRenderedTree(el).strings)).toEqual([
      ["14", "B"], ["5", "R"], ["1", "G"], ["RK", "R"], ["10", "Y"], ["1", "R"],
    ]);
  });

  it("says a seat was forced to bid, after any pass of its own", () => {
    const hand = finishedHand();
    const [player, p2, p3, p4] = hand.seats;
    const { text } = renderView({
      finishedHand: {
        ...hand,
        seats: [player!, p2!, { ...p3!, forcedBid: 100 }, { ...p4!, bids: [], forcedBid: 105 }],
      },
    });

    expect(bidLines(text)).toEqual(["Pass", "100, Pass", "Pass, Forced to bid 100", "Forced to bid 105"]);
  });

  it("shares one selection between both tricks, and picking passes the play on", () => {
    const { groups, props } = renderView({ picked: play(0, "S", "G6") });
    expect(groups).toHaveLength(2);
    const [current, previous] = groups;

    expect(current!.radios.map((radio) => radio.checked)).toEqual([false, false]);
    expect(previous!.radios.map((radio) => radio.checked)).toEqual([false, true, false]);
    expect(new Set([...current!.radios, ...previous!.radios].map((radio) => radio.name)).size).toBe(1);

    (current!.radios[1]!.onChange as () => void)();
    expect(props.onPick).toHaveBeenCalledExactlyOnceWith(play(1, "W", "ROOK"));

    (previous!.radios[2]!.onChange as () => void)();
    expect(props.onPick).toHaveBeenLastCalledWith(play(0, "W", "G7"));
  });

  it("says the current trick is empty when only the previous one has plays", () => {
    const { groups } = renderView({
      decisionGroups: [
        { title: "Current trick", decisions: [] },
        { title: "Previous trick", decisions: [play(0, "E", "G5")] },
      ],
    });

    expect(groups.map((group) => group.lines)).toEqual([
      ["Current trick", "No bot has played yet."],
      ["Previous trick", "P2 played Green 5"],
    ]);
  });

  it("says there is nothing to report before any bot has acted, and offers only Cancel", () => {
    const { text, groups, textarea, buttons, button, props } = renderView({ decisionGroups: [] });

    expect(text).toContain("There is nothing to report yet.");
    expect(groups).toEqual([]);
    expect(textarea).toBeUndefined();
    expect(buttons.map((el) => propsOf(el).children)).toEqual(["Cancel"]);
    click(button("Cancel"));
    expect(props.onCancel).toHaveBeenCalledOnce();
  });

  it("enables Save only once a decision is picked", () => {
    expect(renderView().button("Save").disabled).toBe(true);

    const { button, props } = renderView({ picked: play(0, "E", "G5") });
    expect(button("Save").disabled).toBe(false);
    click(button("Save"));
    expect(props.onSave).toHaveBeenCalledOnce();
    expect(props.onCancel).not.toHaveBeenCalled();
  });

  it("limits the note, shows how much is used, and passes typing on", () => {
    const { textarea, text, props } = renderView({ note: "hello world!" });

    expect(propsOf(textarea)).toMatchObject({ value: "hello world!", maxLength: MAX_MISPLAY_NOTE_LENGTH });
    expect(text).toContain("12/500");
    (propsOf(textarea).onChange as (e: unknown) => void)({ target: { value: "typed" } });
    expect(props.onNoteChange).toHaveBeenCalledExactlyOnceWith("typed");
  });

  it("shows no alert until a save fails", () => {
    expect(renderView({ picked: play(0, "E", "G5") }).withRole("alert")).toBeUndefined();
  });

  it.each([
    { saveStatus: "not-stored" as const, message: "Your phone couldn't store this report. Try again or cancel." },
    { saveStatus: "not-rebuildable" as const, message: "This choice can't be saved as a report. Pick another or cancel." },
  ])("shows the $saveStatus message and keeps the pick, note, Save and Cancel", ({ saveStatus, message }) => {
    const { withRole, groups, textarea, button } = renderView({
      saveStatus,
      picked: play(0, "E", "G5"),
      note: "kept",
    });

    expect(propsOf(withRole("alert")).children).toBe(message);
    expect(groups[1]!.radios[0]!.checked).toBe(true);
    expect(propsOf(textarea).value).toBe("kept");
    expect(button("Save").disabled).toBe(false);
    expect(button("Cancel").onClick).toBeDefined();
  });

  it("shows only the confirmation once saved, with no button to double-tap", () => {
    const { withRole, text, buttons, groups, textarea } = renderView({
      saveStatus: "saved",
      picked: play(0, "E", "G5"),
    });

    expect(propsOf(withRole("status")).children).toBe("Report saved");
    expect(withRole("dialog")).toBeDefined();
    expect(text.trim()).toBe("Report saved");
    expect(buttons).toEqual([]);
    expect(groups).toEqual([]);
    expect(textarea).toBeUndefined();
  });
});
