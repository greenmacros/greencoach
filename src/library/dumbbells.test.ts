import { describe, expect, it } from "vitest";
import { cleanWeights, dumbbellRack, farFromList, nearestOnRack, parseOneWeight, parseWeights, stepOnRack, suspiciousGap, weightSeries } from "./dumbbells";

describe("dumbbell rack", () => {
  it("mixed: 1 kg to 10 kg, then 2 kg, capped at the heaviest", () => {
    const r = dumbbellRack("mixed", 20);
    expect(r).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20]);
  });
  it("an odd heaviest dumbbell is still on the rack", () => {
    expect(dumbbellRack(2, 25).slice(-2)).toEqual([24, 25]);
  });
  it("nearest and stepping never leave the rack", () => {
    const r = dumbbellRack(2, 30);
    expect(nearestOnRack(r, 25)).toBe(24);
    expect(nearestOnRack(r, 21.6)).toBe(22);
    expect(stepOnRack(r, 24, 1)).toBe(26);
    expect(stepOnRack(r, 30, 1)).toBe(30);
    expect(stepOnRack(r, 2, -1)).toBe(2);
  });
});

describe("exact dumbbell weights (adjustable sets with uneven steps, several sets together)", () => {
  // a 40 kg set (5..40 in 17 steps) and a 24 kg set (2.5..24 in 15 steps)
  const A = [5, 7, 9, 11, 13, 15, 19, 21, 23, 25, 27, 29, 32, 34, 36, 38, 40];
  const B = [2.5, 3.5, 4.5, 5.5, 6.5, 8, 9, 10, 11.5, 13.5, 16, 18, 20.5, 22.5, 24];
  const rack = dumbbellRack(cleanWeights([...A, ...B]));

  it("merges, sorts and de-duplicates", () => {
    expect(rack.slice(0, 6)).toEqual([2.5, 3.5, 4.5, 5, 5.5, 6.5]);
    expect(rack.filter(w => w === 9)).toHaveLength(1);
    expect(rack.at(-1)).toBe(40);
  });

  it("steps only to weights that exist", () => {
    expect(stepOnRack(rack, 11.5, 1)).toBe(13);
    expect(stepOnRack(rack, 29, 1)).toBe(32);
    expect(stepOnRack(rack, 11, -1)).toBe(10);
    expect(nearestOnRack(rack, 30.4)).toBe(29);
  });

  it("parses typed lists, full-width digits too", () => {
    expect(parseWeights("2.5, 3.5 4.5;5")).toEqual([2.5, 3.5, 4.5, 5]);
    expect(parseWeights("１１．５、１３")).toEqual([11.5, 13]);
  });
});

describe("typing exact weights safely", () => {
  it("one weight per entry; a comma is a decimal mark, never a separator", () => {
    expect(parseOneWeight("2.5")).toBe(2.5);
    expect(parseOneWeight("2,5")).toBe(2.5);
    expect(parseOneWeight(" ２．５ ")).toBe(2.5);
    expect(parseOneWeight("34,5")).toBe(34.5);
    expect(parseOneWeight("2.5 3")).toBeNull();
    expect(parseOneWeight("2,5,3")).toBeNull();
    expect(parseOneWeight("0")).toBeNull();
    expect(parseOneWeight("abc")).toBeNull();
  });
  it("a weight far from the others asks first (25 typed for 2.5)", () => {
    expect(farFromList([2.5, 3, 4, 5], 25)).toBe(true);
    expect(farFromList([2.5, 3, 4, 5], 6.5)).toBe(false);
    expect(farFromList([5], 25)).toBe(false); // too little to judge
    expect(farFromList([20, 22.5, 25], 2.5)).toBe(true);
  });
  it("a big gap in a list is pointed out; real sets (two combined) are not", () => {
    expect(suspiciousGap([2.5, 3, 4, 5, 25, 34.5])).toEqual([5, 25]);
    const real = cleanWeights([5, 7, 9, 11, 13, 15, 19, 21, 23, 25, 27, 29, 32, 34, 36, 38, 40, 2.5, 3.5, 4.5, 5.5, 6.5, 8, 9, 10, 11.5, 13.5, 16, 18, 20.5, 22.5, 24]);
    expect(suspiciousGap(real)).toBeNull();
    expect(suspiciousGap([2, 4.5, 7, 9.5, 12, 14.5])).toBeNull();
  });
  it("a series fills regular steps", () => {
    expect(weightSeries(5, 15, 2)).toEqual([5, 7, 9, 11, 13, 15]);
    expect(weightSeries(2, 9.5, 2.5)).toEqual([2, 4.5, 7, 9.5]);
    expect(weightSeries(15, 5, 2)).toEqual([]);
    expect(weightSeries(1, 200, 0.1)).toEqual([]);
  });
});
