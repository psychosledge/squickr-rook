const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");

export function installStorage(descriptor: PropertyDescriptor) {
  Object.defineProperty(globalThis, "localStorage", { configurable: true, ...descriptor });
}

export function installWorkingStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  installStorage({
    value: {
      get length() {
        return values.size;
      },
      key: (index: number) => [...values.keys()][index] ?? null,
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
      removeItem: (key: string) => void values.delete(key),
    },
  });
  return values;
}

export function restoreStorage() {
  if (originalStorage) {
    Object.defineProperty(globalThis, "localStorage", originalStorage);
  } else {
    Reflect.deleteProperty(globalThis, "localStorage");
  }
}

export const throws = () => {
  throw new Error("storage refused");
};

export const BROKEN_STORAGE: { name: string; descriptor: PropertyDescriptor }[] = [
  { name: "is missing", descriptor: { value: undefined } },
  { name: "throws on access", descriptor: { get: throws } },
  {
    name: "throws on use",
    descriptor: {
      value: {
        get length() {
          return throws();
        },
        key: throws,
        getItem: throws,
        setItem: throws,
        removeItem: throws,
      },
    },
  },
];
