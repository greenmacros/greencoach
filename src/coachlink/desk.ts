import { applyDecisions, type Decision } from "../coach/apply";
import { planNextWeek } from "../coach/engine";
import type { CoachPlan } from "../coach/types";
import type { SorenessRecord } from "../feedback/soreness";
import { bandsOf } from "../bands/bands";
import type { BackupFile, Profile, Settings } from "../db/types";
import { dayKey } from "../lib/id";
import { substitutes } from "../library/search";
import { myEquipment } from "../library/equipment";
import type { CustomExerciseRecord, Exercise, ExerciseFlagRecord } from "../library/types";
import { customToExercise } from "../library/useLibrary";
import { addDays, weekStart } from "../program/schedule";
import type { Program } from "../program/types";
import type { WorkoutLog } from "../workout/types";

/** A user's backup opened on the coach desk: everything the coach engine needs, from their data only. */
export interface DeskData {
  exportedAt: string;
  profile: Profile;
  settings: Settings;
  programs: Program[];
  workouts: WorkoutLog[];
  customs: Exercise[];
  lookup: (id: string) => Exercise | undefined;
  all: Exercise[];
  addedMax: (id: string) => number | null | undefined;
  soreness: SorenessRecord[];
  bodyWeights: { dayKey: string; kg: number }[];
}

export function openBackup(b: BackupFile, bundled: readonly Exercise[]): DeskData {
  const tb = b.tables as Record<string, Record<string, unknown>[]>;
  const ex = tb.exercises ?? [];
  const customs = ex.filter(r => String(r.id).startsWith("custom:")).map(r => customToExercise(r as unknown as CustomExerciseRecord));
  const all = [...bundled, ...customs];
  const map = new Map(all.map(e => [e.id, e]));
  const flags = new Map(ex.filter(r => String(r.id).startsWith("flag:")).map(r => r as unknown as ExerciseFlagRecord).filter(f => f.addedMaxKg !== undefined).map(f => [f.exerciseId, f.addedMaxKg ?? null]));
  return {
    exportedAt: b.exportedAt,
    profile: tb.profile?.[0] as unknown as Profile,
    settings: tb.settings?.[0] as unknown as Settings,
    programs: (tb.programs ?? []).filter(p => String(p.id).startsWith("prog:")) as unknown as Program[],
    workouts: ((tb.workouts ?? []) as unknown as WorkoutLog[]).filter(w => w.finishedAt).sort((a, z) => a.dayKey.localeCompare(z.dayKey)),
    customs, all, lookup: id => map.get(id), addedMax: id => flags.get(id),
    soreness: (tb.feedback ?? []).filter(r => r.kind === "soreness") as unknown as SorenessRecord[],
    bodyWeights: (tb.bodyMetrics ?? []).filter(r => typeof r.weightKg === "number").map(r => ({ dayKey: r.dayKey as string, kg: r.weightKg as number })),
  };
}

/** The Monday after the backup was made: the week an update is for. */
export function deskWeek(d: DeskData): { today: string; target: string } {
  const today = dayKey(new Date(d.exportedAt), d.settings?.dayStartHour ?? 4);
  return { today, target: addDays(weekStart(today), 7) };
}

/** The coach engine's plan for next week, as the user's own app would make it, and the program with all of it accepted. */
export function suggest(d: DeskData, program: Program, dumbbells?: { steps: Profile["dumbbellSteps"]; maxKg: number | null }): { plan: CoachPlan; program: Program } {
  const { today, target } = deskWeek(d);
  // Plan with the dumbbells the update is about to set, or suggestions would use the old ones.
  const p = dumbbells ? { ...d.profile, dumbbellSteps: dumbbells.steps, dumbbellMaxKg: dumbbells.maxKg } : d.profile;
  const avail = myEquipment(p);
  const plan = planNextWeek({
    today, targetWeekStart: target, program, workouts: d.workouts, soreness: d.soreness, bodyWeights: d.bodyWeights, rejections: [],
    bands: bandsOf(d.settings), nutrition: d.settings?.nutrition ?? null, addedMax: d.addedMax,
    profile: {
      experience: p.experience, goal: p.goal, phase: p.phase, equipment: p.equipment, region: d.settings?.region ?? "JP", weightUnit: d.settings?.weightUnit ?? "kg",
      dumbbellMaxKg: p.dumbbellMaxKg ?? null, dumbbellSteps: p.dumbbellSteps, focus: p.focusMuscles ?? [],
    },
    lookup: d.lookup, substitutes: ex => substitutes(d.all, ex, avail),
  });
  const all = new Map<string, Decision>(plan.slots.map(s => [s.slotId, { status: "accepted" }]));
  return { plan, program: applyDecisions(program, plan, all) };
}

/** "9.5×10, 10, 9" for the last time this slot (or exercise) was done, with the date. */
export function lastDone(d: DeskData, slotId: string, exerciseId: string): string {
  for (let i = d.workouts.length - 1; i >= 0; i--) {
    const w = d.workouts[i];
    const e = w.exercises.find(x => x.slotId === slotId) ?? w.exercises.find(x => x.exerciseId === exerciseId);
    if (!e) continue;
    const sets = e.sets.filter(s => s.done && s.type !== "warmup");
    if (!sets.length) continue;
    const ws = [...new Set(sets.map(s => s.weightKg))];
    const reps = sets.map(s => `${s.reps ?? "–"}${s.rir != null ? `@${s.rir}` : ""}`).join(", ");
    const load = ws.length === 1 ? (ws[0] != null ? `${ws[0]} kg × ` : "") : "";
    return `${w.dayKey.slice(5)}: ${load}${ws.length === 1 ? reps : sets.map(s => `${s.weightKg ?? "bw"}×${s.reps}`).join(", ")}${e.jointPain ? ` · joint ${e.jointPain}` : ""}`;
  }
  return "—";
}
