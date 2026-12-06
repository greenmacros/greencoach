import type { WeightUnit } from "../db/types";
import { KG_PER_LB } from "../lib/format";

/**
 * How the user's dumbbells step. Dumbbells are fixed weights, so the coach only suggests ones that exist.
 * "mixed": 1 kg steps up to 10 kg, then 2 kg (common in Japanese gyms). A number: one step size in kg everywhere.
 * A list: the exact weights the user has, in kg (adjustable dumbbells with uneven steps, or several sets combined).
 */
export type DumbbellSteps = "mixed" | number | number[];

/** Clean an exact list: positive, rounded, no duplicates, lightest first. */
export const cleanWeights = (list: readonly number[]): number[] =>
  [...new Set(list.filter(w => Number.isFinite(w) && w > 0 && w <= 200).map(w => Math.round(w * 1000) / 1000))].sort((a, b) => a - b);

/** Parse "2.5, 3.5 4.5; 5" (any separators; decimals with a dot) into numbers. */
export function parseWeights(text: string): number[] {
  return (text.replace(/[．]/g, ".").replace(/[０-９]/g, d => String(d.charCodeAt(0) - 0xff10)).match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
}

/**
 * One typed weight: "2.5", "2,5" (comma as decimal mark), full-width digits. Null unless it is exactly one number:
 * "2.5 3" or "2,5,3" is refused, so a list can never be misread as one weight or the other way round.
 */
export function parseOneWeight(text: string): number | null {
  const t = text.normalize("NFKC").trim();
  if (!/^\d+(?:[.,]\d+)?$/.test(t)) return null;
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Weights from `from` to `to` every `every` (inclusive, both directions of rounding tolerated); empty when unreasonable. */
export function weightSeries(from: number, to: number, every: number): number[] {
  if (!(from > 0) || !(to >= from) || !(every > 0) || (to - from) / every > 60) return [];
  const out: number[] = [];
  for (let w = from; w <= to + 1e-6; w += every) out.push(Math.round(w * 1000) / 1000);
  return out;
}

/**
 * A gap in an exact list that looks like a typo (25 typed for 2.5): much larger than the usual gap between
 * neighbours. Returns the weights on both sides of the largest such gap, or null.
 */
export function suspiciousGap(list: readonly number[]): [number, number] | null {
  if (list.length < 3) return null;
  const gaps = list.slice(1).map((w, i) => w - list[i]);
  const sorted = [...gaps].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const i = gaps.indexOf(Math.max(...gaps));
  return gaps[i] > Math.max(6, 4 * median) && list[i + 1] > 2.5 * list[i] ? [list[i], list[i + 1]] : null;
}

/** Adding `w` to `list` looks off: far heavier or lighter than everything already there. */
export const farFromList = (list: readonly number[], w: number): boolean =>
  list.length >= 2 && (w > 2.5 * list[list.length - 1] + 2 || w < list[0] / 2.5 - 1);

export const DUMBBELL_STEP_CHOICES: Record<WeightUnit, DumbbellSteps[]> = {
  kg: ["mixed", 1, 2, 2.5],
  lb: [2.5 * KG_PER_LB, 5 * KG_PER_LB],
};

/**
 * Every dumbbell weight (kg) on the user's rack, lightest first, up to their heaviest (no heaviest set: 100 kg).
 * `anchor`: a weight the user really uses. A step pattern is lined up with it, because many adjustable dumbbells step by
 * 2.5 kg from an odd start (2, 4.5, 7, 9.5, 12): "every 2.5 kg" must not mean 2.5, 5, 7.5 for them.
 */
export function dumbbellRack(s: DumbbellSteps, maxKg?: number | null, anchor?: number | null): number[] {
  if (Array.isArray(s)) {
    const list = cleanWeights(s);
    return maxKg ? list.filter(w => w <= maxKg + 1e-6) : list;
  }
  const top = maxKg ?? 100;
  const out: number[] = [];
  if (s === "mixed") {
    for (let w = 1; w <= Math.min(10, top) + 1e-9; w += 1) out.push(w);
    for (let w = 12; w <= top + 1e-9; w += 2) out.push(w);
  } else {
    // Start of the grid: the anchor's offset within one step (0 means the plain grid s, 2s, ...).
    const off = anchor != null && anchor > 0 ? Math.round((anchor % s) * 1000) / 1000 : 0;
    const first = off > 1e-6 && off < s - 1e-6 ? off : s;
    for (let w = first; w <= top + 1e-9; w += s) out.push(Math.round(w * 1000) / 1000);
  }
  if (maxKg && !out.some(w => Math.abs(w - maxKg) < 1e-6)) out.push(maxKg);
  return out.sort((a, b) => a - b);
}

/** The rack weight nearest to `w` (ties go to the lighter one). */
export function nearestOnRack(rack: readonly number[], w: number): number {
  let best = rack[0];
  for (const x of rack) if (Math.abs(x - w) < Math.abs(best - w) - 1e-9) best = x;
  return best;
}

/** `steps` dumbbells up (or down, when negative) from the one nearest to `from`. */
export function stepOnRack(rack: readonly number[], from: number, steps: number): number {
  const i = rack.indexOf(nearestOnRack(rack, from));
  return rack[Math.max(0, Math.min(rack.length - 1, i + steps))];
}
