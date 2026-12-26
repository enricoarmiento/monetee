import { COINS, NOTES } from "./shared";

const files = import.meta.glob<string>("./money/*.webp", { eager: true, query: "?url", import: "default" });

/** L'immagine di un taglio, in centesimi. */
export const picture = (cents: number) => files[`./money/${cents >= 500 ? "n" + cents / 100 : "c" + cents}.webp`];

export const isNote = (cents: number) => cents >= 500;

/** Misure vere, in millimetri: le proporzioni fra i tagli sono quelle reali. */
const MM: Record<number, [number, number]> = {
  1: [16.25, 16.25], 2: [18.75, 18.75], 5: [21.25, 21.25], 10: [19.75, 19.75], 20: [22.25, 22.25], 50: [24.25, 24.25],
  100: [23.25, 23.25], 200: [25.75, 25.75], 500: [120, 62], 1000: [127, 67], 2000: [133, 72], 5000: [140, 77],
  10000: [147, 77], 20000: [153, 77], 50000: [160, 82],
};

/** Larghezza e altezza in pixel. Le monete sono ingrandite rispetto alle banconote, o non si toccherebbero. */
export function sizeOf(cents: number): [number, number] {
  const [w, h] = MM[cents];
  const k = isNote(cents) ? Math.min(1, 70 / h) : 2.95;
  return [Math.round(w * k), Math.round(h * k)];
}

/** Un importo in pezzi veri, dal più grande, con al massimo `max` pezzi. */
export function pieces(cents: number, max = 10): number[] {
  const out: number[] = [];
  for (const v of [...NOTES].reverse().concat(COINS)) {
    while (cents >= v && out.length < max) {
      out.push(v);
      cents -= v;
    }
  }
  return out;
}
