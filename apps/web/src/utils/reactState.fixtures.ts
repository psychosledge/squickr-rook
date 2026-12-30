const slots: unknown[] = [];
let nextSlot = 0;

/** Stands in for React's `useState`, keeping values from one `startRender` to the next. */
export function useStateStub<T>(initial: T): [T, (value: T | ((current: T) => T)) => void] {
  const slot = nextSlot++;
  if (!(slot in slots)) slots[slot] = initial;
  return [
    slots[slot] as T,
    (value) => {
      slots[slot] = typeof value === "function" ? (value as (current: T) => T)(slots[slot] as T) : value;
    },
  ];
}

/** Call before each render. */
export function startRender() {
  nextSlot = 0;
}

export function forgetState() {
  slots.length = 0;
}
