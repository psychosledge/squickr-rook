import type { DependencyList, EffectCallback } from "react";

export type RecordedEffect = { run: EffectCallback; deps: DependencyList | undefined };

/** Runs the effects a stubbed `useEffect` recorded, as React would from one render to the next. */
export function createEffectRunner() {
  let mounted: { deps: RecordedEffect["deps"]; cleanup: ReturnType<EffectCallback> }[] = [];

  return {
    /** Call once per render, with that render's effects in order. */
    commit(effects: RecordedEffect[]) {
      const changed = effects.map(({ deps }, i) => {
        const previous = mounted[i]?.deps;
        return !deps || !previous || deps.some((dep, j) => !Object.is(dep, previous[j]));
      });
      mounted.forEach(({ cleanup }, i) => {
        if (changed[i] && cleanup) cleanup();
      });
      mounted = effects.map(({ run, deps }, i) =>
        changed[i] ? { deps, cleanup: run() } : mounted[i]!,
      );
    },
    unmount() {
      mounted.forEach(({ cleanup }) => cleanup && cleanup());
    },
  };
}
