import { describe, expect, it } from "vitest";
import { isCodeShaped, newCode, normalizeCode, openUpdate, programChanges, sealUpdate, updateFileName, validateUpdate, type CoachUpdate } from "./update";
import type { Program } from "../program/types";

const program = (sets: number, w: number | null): Program => ({
  id: "prog:p1", name: "Mine", active: true, templateId: null, accumulationWeeks: 5, mesoStartDayKey: "2026-11-16", createdAt: "", updatedAt: "", schemaVersion: 1,
  week: ["s1", null, null, null, null, null, null],
  sessions: [{ id: "s1", name: "Upper", exercises: [{ id: "e1", exerciseId: "Dumbbell_Bench_Press", sets, repMin: 10, repMax: 12, rir: 2, restSec: 90, notes: "", supersetGroup: null, weightKg: w }] }],
});
const upd = (over: Partial<CoachUpdate> = {}): CoachUpdate => ({ v: 1, id: "u1", createdAt: "2026-12-06T00:00:00Z", basedOn: "2026-12-06T00:00:00Z", programUpdatedAt: null, note: "Hi", program: program(3, 7), ...over });

describe("coach updates", () => {
  it("codes: 10 easy characters, typed any way", () => {
    const c = newCode();
    expect(c).toMatch(/^[2-9A-HJKMNP-Z]{5}-[2-9A-HJKMNP-Z]{5}$/);
    expect(isCodeShaped(c.toLowerCase().replace("-", " "))).toBe(true);
    expect(normalizeCode("ａｂｃ２３-xyz99 q")).toBe("ABC23XYZ99Q");
  });

  it("sealed with the code; the file name comes from the code; a wrong code cannot open it", async () => {
    const code = "ABCDE-FGH23";
    const { file, body } = await sealUpdate(upd(), code);
    expect(file).toBe(await updateFileName("abcde fgh23"));
    expect(file).toMatch(/^[0-9a-f]{24}\.json$/);
    expect(body).not.toContain("Dumbbell_Bench_Press");
    expect((await openUpdate(body, "abcdefgh23")).program?.sessions[0].exercises[0].weightKg).toBe(7);
    await expect(openUpdate(body, "ABCDE-FGH24")).rejects.toBeTruthy();
    expect(await updateFileName("ABCDE-FGH24")).not.toBe(file);
  }, 20_000);

  it("validation clamps numbers and drops unknown session ids from the week", () => {
    const p = program(99, -5);
    p.week = ["s1", "nope", null, null, null, null, null];
    const v = validateUpdate(upd({ program: p }));
    expect(v.program!.sessions[0].exercises[0].sets).toBe(20);
    expect(v.program!.sessions[0].exercises[0].weightKg).toBe(0);
    expect(v.program!.week.slice(0, 2)).toEqual(["s1", null]);
    expect(() => validateUpdate({ v: 2 })).toThrow();
  });

  it("lists what changes, exercise by exercise", () => {
    const c = programChanges(program(3, 7), program(4, 9.5));
    expect(c).toEqual([{ session: "Upper", exerciseId: "Dumbbell_Bench_Press", before: "3×10-12 · 7 kg", after: "4×10-12 · 9.5 kg" }]);
    expect(programChanges(program(3, 7), program(3, 7))).toEqual([]);
  });
});
