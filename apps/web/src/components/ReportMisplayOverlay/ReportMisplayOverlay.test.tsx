import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { MAX_MISPLAY_NOTE_LENGTH } from "@rook/engine";
import { createEffectRunner } from "@/utils/reactEffects.fixtures";
import type { RecordedEffect } from "@/utils/reactEffects.fixtures";
import ReportMisplayOverlay, { ReportMisplayView } from "./ReportMisplayOverlay";
import type { ReportMisplayOverlayProps, ReportMisplayViewProps } from "./ReportMisplayOverlay";
import { finishedHand, play, renderView, trumpAndBids, twoTricks } from "./ReportMisplayOverlay.fixtures";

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
      decisionGroups: twoTricks(),
      finishedHand: null,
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

  it("passes the finished hand to its view", () => {
    const { render } = mount({ finishedHand: finishedHand() });

    expect(render().finishedHand).toEqual(finishedHand());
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

  it.each([
    { name: "play", groupIndex: 1, choice: 1, checked: 3 },
    { name: "trump choice", groupIndex: 2, choice: 0, checked: 5 },
    { name: "repeat bid", groupIndex: 3, choice: 3, checked: 9 },
  ])("keeps the same $name picked after receiving newly built lists", ({ groupIndex, choice, checked }) => {
    const groupsNow = () => [...twoTricks(), ...trumpAndBids()];
    const { render } = mount({ decisionGroups: groupsNow() });
    render().onPick(groupsNow()[groupIndex]!.decisions[choice]!);
    render().onNoteChange("kept");

    const view = render({ decisionGroups: groupsNow() });

    const radios = renderView(view).groups.flatMap((group) => group.radios);
    expect(radios).toHaveLength(10);
    expect(radios.flatMap((radio, i) => (radio.checked ? [i] : []))).toEqual([checked]);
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
    render({ decisionGroups: twoTricks() });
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
