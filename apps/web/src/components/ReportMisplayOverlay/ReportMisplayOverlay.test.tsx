import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { MAX_MISPLAY_NOTE_LENGTH } from "@rook/engine";
import { createEffectRunner } from "@/utils/reactEffects.fixtures";
import type { RecordedEffect } from "@/utils/reactEffects.fixtures";
import ReportMisplayOverlay, { ReportMisplayView } from "./ReportMisplayOverlay";
import type { ReportMisplayOverlayProps, ReportMisplayViewProps } from "./ReportMisplayOverlay";
import { play, renderView, twoTricks } from "./ReportMisplayOverlay.fixtures";

const hooks = vi.hoisted(() => ({
  states: [] as unknown[],
  nextState: 0,
  effects: [] as unknown[],
}));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useState: (initial: unknown) => {
      const slot = hooks.nextState++;
      if (!(slot in hooks.states)) hooks.states[slot] = initial;
      return [hooks.states[slot], (value: unknown) => { hooks.states[slot] = value; }];
    },
    useEffect: (run: () => void, deps: readonly unknown[]) => {
      hooks.effects.push({ run, deps });
    },
  };
});

vi.mock("./ReportMisplayOverlay.module.css", () => ({ default: {} }));

describe("ReportMisplayOverlay", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    hooks.states = [];
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function mount(overrides: Partial<ReportMisplayOverlayProps> = {}) {
    let props: ReportMisplayOverlayProps = {
      plays: twoTricks(),
      saveStatus: "idle",
      onSave: vi.fn(),
      onClose: vi.fn(),
      ...overrides,
    };
    const effects = createEffectRunner();

    function render(changes: Partial<ReportMisplayOverlayProps> = {}): ReportMisplayViewProps {
      props = { ...props, ...changes };
      hooks.nextState = 0;
      hooks.effects = [];
      const output = ReportMisplayOverlay(props);
      expect(output.type).toBe(ReportMisplayView);
      effects.commit(hooks.effects as RecordedEffect[]);
      return output.props as ReportMisplayViewProps;
    }

    return { props, render, unmount: effects.unmount };
  }

  it("saves the picked play with the typed note", () => {
    const { props, render } = mount();
    render().onPick(play(1, "S", "R14"));
    render().onNoteChange("too high");

    render().onSave();

    expect(props.onSave).toHaveBeenCalledExactlyOnceWith(play(1, "S", "R14"), "too high");
  });

  it("saves nothing without a pick", () => {
    const { props, render } = mount();

    render().onSave();

    expect(props.onSave).not.toHaveBeenCalled();
  });

  it("cancels through onClose", () => {
    const { props, render } = mount();

    render().onCancel();

    expect(props.onClose).toHaveBeenCalledOnce();
  });

  it("cuts a note longer than the limit", () => {
    const { render } = mount();

    render().onNoteChange("x".repeat(MAX_MISPLAY_NOTE_LENGTH + 1));

    expect(render().note).toBe("x".repeat(MAX_MISPLAY_NOTE_LENGTH));
  });

  it("keeps the same play picked after receiving a newly built list", () => {
    const { render } = mount();
    render().onPick(twoTricks().previous[1]!);
    render().onNoteChange("kept");

    const view = render({ plays: twoTricks() });

    const { groups } = renderView(view);
    expect(groups.flatMap((group) => group.radios.map((radio) => radio.checked))).toEqual([
      false, false, false, true, false,
    ]);
    expect(view.note).toBe("kept");
  });

  it("keeps the pick and note when a save is refused", () => {
    const { render } = mount();
    render().onPick(play(1, "S", "R14"));
    render().onNoteChange("kept");

    expect(render({ saveStatus: "not-stored" })).toMatchObject({
      saveStatus: "not-stored",
      picked: play(1, "S", "R14"),
      note: "kept",
    });
    vi.advanceTimersByTime(60_000);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("closes once, 1.5 seconds after a save, even when re-rendered meanwhile", () => {
    const { props, render } = mount();
    render();
    expect(vi.getTimerCount()).toBe(0);

    render({ saveStatus: "saved" });
    vi.advanceTimersByTime(1000);
    render({ plays: twoTricks() });
    vi.advanceTimersByTime(499);
    expect(props.onClose).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(props.onClose).toHaveBeenCalledOnce();
  });

  it("drops the closing timer when it unmounts during the confirmation", () => {
    const { props, render, unmount } = mount();
    render({ saveStatus: "saved" });
    expect(vi.getTimerCount()).toBe(1);

    unmount();

    vi.advanceTimersByTime(60_000);
    expect(props.onClose).not.toHaveBeenCalled();
  });
});
