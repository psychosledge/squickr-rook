import type { Seat } from "./types.js";

export function perSeat<T>(valueFor: (seat: Seat) => T): Record<Seat, T> {
  return { N: valueFor("N"), E: valueFor("E"), S: valueFor("S"), W: valueFor("W") };
}
