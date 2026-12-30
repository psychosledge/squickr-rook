import { describe, it, expect, vi } from "vitest";
import { MAX_MISPLAY_NOTE_LENGTH } from "@rook/engine";
import { play, propsOf, renderView } from "./ReportMisplayOverlay.fixtures";

vi.mock("./ReportMisplayOverlay.module.css", () => ({ default: {} }));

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
    const { groups } = renderView({ plays: { current: [], previous: [play(0, "E", "G5")] } });

    expect(groups.map((group) => group.lines)).toEqual([
      ["Current trick", "No bot has played yet."],
      ["Previous trick", "P2 played Green 5"],
    ]);
  });

  it("leaves out the previous trick during the first one", () => {
    const { groups } = renderView({ plays: { current: [play(0, "E", "G5")], previous: [] } });

    expect(groups.map((group) => group.lines)).toEqual([["Current trick", "P2 played Green 5"]]);
  });

  it("says there is nothing to report before any bot has played, and offers only Cancel", () => {
    const { text, groups, textarea, buttons, button, props } = renderView({ plays: { current: [], previous: [] } });

    expect(text).toContain("There is nothing to report yet.");
    expect(groups).toEqual([]);
    expect(textarea).toBeUndefined();
    expect(buttons.map((el) => propsOf(el).children)).toEqual(["Cancel"]);
    click(button("Cancel"));
    expect(props.onCancel).toHaveBeenCalledOnce();
  });

  it("enables Save only once a play is picked", () => {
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
    { saveStatus: "not-rebuildable" as const, message: "This play can't be saved as a report. Pick another or cancel." },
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
