/**
 * Closed-loop coach simulation: a simulated lifter trains for months on what the coach prescribes, and every week's
 * plan is checked against rules a good coach never breaks. It exists because single-week unit tests cannot show
 * what only appears over time with real behaviour: weights the user does not own, exercises stuck for months,
 * volume creeping up, huge jumps after rounding.
 *
 * The lifter: each exercise has a true capacity (an estimated 1RM, in load units) that grows a little every week
 * (less on a cut), with day-to-day noise. Reps possible at a load follow Epley, minus fatigue set after set. The
 * lifter only lifts what they own (the nearest owned weight to a suggestion), stops at the top of the range (or
 * goes on, if eager), logs RIR accurately, roughly or not at all, and answers the feedback questions.
 */
import { addDays, mesoPosition } from "../program/schedule";
import { KG_PER_LB } from "../lib/format";
import { increment } from "./load";
import type { Program } from "../program/types";
import type { Exercise } from "../library/types";
import type { WorkoutLog, ExerciseLog, SetLog } from "../workout/types";
import type { CoachPlan, CoachProfile, Reason } from "./types";
import { planNextWeek } from "./engine";
import { applyDecisions, type Decision } from "./apply";
import { autoAction } from "./auto";
import { isDumbbellLoad, isAssisted } from "./load";
import { isBandsOnly } from "../bands/bands";
import { weightKind } from "../workout/weightHint";
import { COACH_CONFIG } from "./config";

export interface Persona {
  name: string;
  profile: CoachProfile;
  program: Program;
  weeks: number;
  /** First Monday. */
  start: string;
  /** Capacity multiplier against the default strength of each exercise. */
  strength: number;
  /** Weekly capacity growth (0.01 = 1%). */
  growth: number;
  /** Dumbbells actually owned (kg); null = a gym (anything in 1 kg steps up to 50). */
  rack: number[] | null;
  /** Bands owned, lightest first, with their resistance in kg (the lifter's truth; settings may lack kg). */
  bands?: { id: string; name: string; kg: number }[];
  /** Most extra weight they can add to bodyweight moves (0 = none). */
  addedMax?: number;
  /** What they told the app about that (undefined = not said). */
  addedMaxSetting?: number | null;
  rir: "accurate" | "rough" | "none";
  /** Does reps past the top of the range when they can. */
  eager?: boolean;
  /** Answers to the joint question: none, some aches, or one exercise that always hurts. */
  joints?: "none" | "achy" | { hurts: string };
  /** Chance of missing a planned session. */
  skip?: number;
  /** Weeks (0-based) with no training at all. */
  breakWeeks?: number[];
  bodyWeightKg?: number;
  seed?: number;
  /** Debug: print each week's plan and log for exercises whose name contains this. */
  trace?: string;
}

export interface Violation { persona: string; week: number; rule: string; detail: string }

export interface SimResult { violations: Violation[]; workouts: WorkoutLog[]; plans: CoachPlan[]; program: Program }

/** Small deterministic PRNG so failures reproduce. */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; };
}

const LOWER = ["quadriceps", "hamstrings", "glutes", "calves"];

/** Default capacity (e1RM in kg of load) of an intermediate man for an exercise, by equipment and size. */
function baseCapacity(ex: Exercise): number {
  const lower = LOWER.includes(ex.primary[0]);
  const iso = ex.mechanic === "isolation";
  const eq = ex.equipment;
  let c: number;
  if (eq.includes("barbell") || eq.includes("smith") || eq.includes("landmine")) c = iso ? 45 : 95;
  else if (eq.includes("dumbbell") || eq.includes("kettlebell")) c = iso ? 16 : 32;
  else if (eq.includes("machine")) c = iso ? 70 : 130;
  else if (eq.includes("cable")) c = iso ? 30 : 85;
  else c = iso ? 30 : 60;
  return c * (lower ? 1.4 : 1);
}

const epleyReps = (e1rm: number, load: number) => (load <= 0 ? 60 : 30 * (e1rm / load - 1));

export function simulate(p: Persona, lookup: (id: string) => Exercise | undefined, substitutes: (ex: Exercise) => Exercise[]): SimResult {
  const rand = rng(p.seed ?? 7);
  const bw = p.bodyWeightKg ?? 75;
  const cap = new Map<string, number>();
  const violations: Violation[] = [];
  const workouts: WorkoutLog[] = [];
  const plans: CoachPlan[] = [];
  let program = p.program;
  const v = (week: number, rule: string, detail: string) => violations.push({ persona: p.name, week, rule, detail });
  const exName = (id: string) => lookup(id)?.name.en ?? id;

  const kindOf = (ex: Exercise) => (isBandsOnly(ex) ? "band" : weightKind(ex) === "addWeight" && !isAssisted(ex) ? "bw" : isDumbbellLoad(ex) ? "db" : "load");
  const bwShare = (ex: Exercise) => (/push|dip/i.test(ex.name.en) ? 0.65 : /pull|chin|row/i.test(ex.name.en) ? 0.95 : 0.6);

  const capacity = (ex: Exercise, range: { min: number; max: number }) => {
    if (!cap.has(ex.id)) {
      const k = kindOf(ex);
      const r = 0.9 + rand() * 0.2;
      // Bodyweight: reps at bodyweight around the middle of the range, scaled by strength (a weak beginner may not reach
      // the bottom). Bands: about 15 reps on the middle band. Weighted: a default 1RM by equipment.
      const c = k === "bw" ? bw * bwShare(ex) * (1 + ((range.min + range.max) / 2) * p.strength * r / 30)
        : k === "band" ? (p.bands?.[Math.floor((p.bands.length - 1) / 2)]?.kg ?? 10) * 1.5 * p.strength * r
        : baseCapacity(ex) * p.strength * r;
      cap.set(ex.id, c);
    }
    return cap.get(ex.id)!;
  };

  /** What the lifter really puts on the bar for a suggested weight. */
  const owned = (ex: Exercise, want: number): number => {
    const k = kindOf(ex);
    if (k === "db") {
      const rack = rackOf(p);
      return rack.reduce((b, x) => (Math.abs(x - want) < Math.abs(b - want) - 1e-9 ? x : b), rack[0]);
    }
    if (k === "bw") {
      const max = p.addedMax ?? 0;
      return Math.min(max, Math.max(0, Math.round(want / 2.5) * 2.5));
    }
    // Plates and pins: kg users load 1 kg (dumbbells) or 2.5 kg steps, lb users 5 lb.
    const step = p.profile.weightUnit === "lb" ? 5 * KG_PER_LB : ex.equipment.includes("dumbbell") ? 1 : 2.5;
    return Math.max(0, Math.round(Math.round(want / step) * step * 1000) / 1000);
  };
  const loadOf = (ex: Exercise, w: number | null, bands: string[] | null | undefined) => {
    const k = kindOf(ex);
    if (k === "bw") return bw * bwShare(ex) + (w ?? 0);
    if (k === "band") return (p.bands ?? []).filter(b => bands?.includes(b.id)).reduce((s, b) => s + b.kg, 0) || (p.bands?.[0]?.kg ?? 5);
    return w ?? 0;
  };

  let monday = p.start;
  for (let week = 0; week < p.weeks; week++, monday = addDays(monday, 7)) {
    // ---- the coach plans this week (as the app does on Monday) ----
    const plan = planNextWeek({
      today: addDays(monday, -1), targetWeekStart: monday, program, workouts, soreness: [], bodyWeights: [], rejections: [],
      bands: p.bands?.map(b => ({ id: b.id, name: b.name, kg: b.kg })), profile: p.profile, lookup, substitutes,
      addedMax: id => (lookup(id) && kindOf(lookup(id)!) === "bw" ? p.addedMaxSetting : undefined),
    });
    plans.push(plan);
    if (autoAction(plan) !== "skip") program = applyDecisions(program, plan, new Map(plan.slots.map(s => [s.slotId, { status: "accepted" } as Decision])));
    checkPlan(p, week, plan, plans[week - 1], plans.slice(0, week).map(x => x.mode), workouts, lookup, kindOf, v, exName);
    if (p.trace) for (const s of plan.slots) if (exName(s.exerciseId).includes(p.trace)) {
      const last = [...workouts].reverse().flatMap(w => w.exercises).find(e => e.slotId === s.slotId);
      console.log(`w${week} ${plan.mode} ${exName(s.exerciseId)} last: ${last?.sets.map(x => `${x.weightKg ?? "bw"}x${x.reps}@${x.rir ?? "-"}${x.bands ? x.bands.join("+") : ""}`).join(" ")} j${last?.jointPain} -> ${s.next.sets}x${s.next.repMin}-${s.next.repMax} ${s.next.weightKg ?? ""} ${s.next.bands?.join("+") ?? ""} rir${s.next.rir} [${s.reason.key} ${JSON.stringify(s.reason.params ?? {})}] ${s.extra.map(e => e.key).join(",")}`);
    }

    // ---- the lifter trains ----
    if (p.breakWeeks?.includes(week)) continue;
    for (let d = 0; d < 7; d++) {
      const sid = program.week[d];
      const sess = program.sessions.find(s => s.id === sid);
      if (!sess || rand() < (p.skip ?? 0)) continue;
      const dayKey = addDays(monday, d);
      const deload = plan.mode === "deload";
      const exercises: ExerciseLog[] = [];
      for (const slot of sess.exercises) {
        const ex = lookup(slot.exerciseId);
        if (!ex) continue;
        const k = kindOf(ex);
        const c = capacity(ex, { min: slot.repMin, max: slot.repMax }) * (0.97 + rand() * 0.06);
        const prev = [...workouts].reverse().flatMap(w => w.exercises).find(e => e.slotId === slot.id && e.sets.some(s => s.done));
        const prevW = prev?.sets.find(s => s.done)?.weightKg ?? null;
        // weight: the plan's, else last time's, else a sensible first guess (about 3 reps in reserve at the top)
        let w: number | null = slot.weightKg ?? prevW;
        if (w === null && (k === "load" || k === "db")) w = c / (1 + (slot.repMax + 3) / 30);
        if (w !== null) w = owned(ex, w);
        if (k === "bw" && w === 0) w = null;
        let bands: string[] | null = null;
        if (k === "band") {
          bands = slot.bands?.length ? slot.bands : prev?.sets.find(s => s.done)?.bands ?? null;
          if (!bands?.length) {
            const pick = (p.bands ?? []).find(b => epleyReps(c, b.kg) <= slot.repMax + 4) ?? p.bands?.[p.bands.length - 1];
            bands = pick ? [pick.id] : null;
          }
        }
        const load = loadOf(ex, w, bands);
        const fade = ex.mechanic === "isolation" ? 0.8 : 1.1;
        const targetRir = slot.rir;
        const sets: SetLog[] = [];
        for (let i = 0; i < slot.sets; i++) {
          const avail = epleyReps(c, load) - i * fade * (targetRir <= 1 ? 1 : 0.7);
          let reps = Math.floor(avail - targetRir);
          if (!p.eager || deload) reps = Math.min(reps, slot.repMax);
          reps = Math.max(1, Math.min(reps, slot.repMax + 5));
          const trueRir = Math.max(0, Math.round(avail - reps));
          const rir = p.rir === "none" ? null : p.rir === "rough" ? Math.max(0, Math.min(5, trueRir + Math.round(rand() * 2 - 1))) : Math.min(5, trueRir);
          sets.push({ id: `${dayKey}-${slot.id}-${i}`, type: "normal", weightKg: w, reps, rir, done: true, doneAt: `${dayKey}T10:00:00.000Z`, ...(bands ? { bands: [...bands] } : {}) } as SetLog);
        }
        const j = p.joints === "achy" ? (rand() < 0.5 ? 2 : 1) : typeof p.joints === "object" && p.joints.hurts === ex.id ? 2 : 0;
        const avgRir = sets.reduce((s, x) => s + (x.rir ?? 2), 0) / sets.length;
        exercises.push({
          id: `${dayKey}-${slot.id}`, exerciseId: ex.id, slotId: slot.id, restSec: slot.restSec, notes: "", supersetGroup: null,
          target: { sets: slot.sets, repMin: slot.repMin, repMax: slot.repMax, rir: slot.rir, weightKg: slot.weightKg ?? null }, sets,
          jointPain: j as 0 | 1 | 2, pump: (rand() < 0.5 ? 1 : 2) as 1 | 2, volume: 2, difficulty: (avgRir <= 0.5 ? 5 : avgRir <= 1.5 ? 4 : avgRir <= 3 ? 3 : 2) as 2 | 3 | 4 | 5,
        } as ExerciseLog);
      }
      workouts.push({
        id: `w-${dayKey}`, createdAt: "", updatedAt: "", schemaVersion: 1, dayKey, programId: program.id, sessionId: sess.id, sessionName: sess.name,
        startedAt: `${dayKey}T09:00:00.000Z`, finishedAt: `${dayKey}T10:30:00.000Z`, unit: p.profile.weightUnit, exercises, notes: "", mesoWeek: mesoPosition(program, dayKey).week,
      } as unknown as WorkoutLog);
    }
    // ---- capacity grows (on a cut it holds) ----
    for (const [id, c] of cap) cap.set(id, c * (1 + p.growth * (0.5 + rand())));
  }
  checkOutcome(p, workouts, program, lookup, kindOf, v, exName);
  return { violations, workouts, plans, program };
}

type Kind = "band" | "bw" | "db" | "load";

/** The dumbbells the lifter really has: their own, or a gym's (1 kg apart, or 5 lb). */
const rackOf = (p: Persona): number[] =>
  p.rack ?? (p.profile.weightUnit === "lb" ? Array.from({ length: 30 }, (_, i) => Math.round((i + 1) * 5 * KG_PER_LB * 1000) / 1000) : Array.from({ length: 50 }, (_, i) => i + 1));

/** Rules every weekly plan must keep. */
function checkPlan(
  p: Persona, week: number, plan: CoachPlan, prev: CoachPlan | undefined, prevModes: string[], workouts: readonly WorkoutLog[], lookup: (id: string) => Exercise | undefined,
  kindOf: (ex: Exercise) => Kind, v: (w: number, r: string, d: string) => void, exName: (id: string) => string,
) {
  const cfg = COACH_CONFIG;
  for (const s of plan.slots) {
    const ex = lookup(s.exerciseId);
    if (!ex) continue;
    const k = kindOf(ex);
    const n = s.next;
    const name = exName(s.exerciseId);
    if (n.sets < 1 || n.sets > cfg.volume.maxSetsPerExercise) v(week, "bounds", `${name}: ${n.sets} sets`);
    if (n.repMin > n.repMax || n.repMin < 1 || n.repMax > (ex.name.en.match(/plank|hold|hang\b/i) ? 180 : 30)) v(week, "bounds", `${name}: reps ${n.repMin}-${n.repMax}`);
    if (n.rir < 0 || n.rir > 5) v(week, "bounds", `${name}: RIR ${n.rir}`);
    // Only weights the user owns.
    if (k === "db" && p.rack && n.weightKg != null && !p.rack.some(x => Math.abs(x - n.weightKg!) < 1e-6)) v(week, "owned", `${name}: ${n.weightKg} kg is not one of their dumbbells`);
    if (k === "bw" && n.weightKg != null && n.weightKg > (p.addedMaxSetting === undefined ? Infinity : p.addedMaxSetting ?? Infinity) + 1e-6) v(week, "owned", `${name}: ${n.weightKg} kg added, limit ${p.addedMaxSetting}`);
    if (k === "band" && n.bands?.some(b => !p.bands?.some(x => x.id === b))) v(week, "owned", `${name}: unknown band`);
    // No huge jumps or cuts from what was actually lifted last time (deloads and breaks excepted for cuts).
    // From the last real session (a deload week is light on purpose).
    const deloadNo = Math.min(8, Math.max(3, p.program.accumulationWeeks)) + 1;
    // The coach follows the exercise (the same lift in two slots shares its weight): compare with its last session.
    const lastLog = [...workouts].reverse().filter(w => w.mesoWeek !== deloadNo).flatMap(w => w.exercises).find(e => e.exerciseId === s.exerciseId && e.sets.some(x => x.done));
    const lastW = lastLog?.sets.find(x => x.done)?.weightKg ?? null;
    if (lastW && n.weightKg != null && k !== "bw" && lastW >= 4) {
      const ch = (n.weightKg - lastW) / lastW;
      // One step (the next dumbbell, or one increment) is always fine, however big in percent.
      const rack = k === "db" ? rackOf(p) : null;
      const inc = increment(ex, lastW, p.profile.weightUnit, cfg) ?? 0;
      const upStep = rack ? (rack.find(x => x > lastW + 1e-6) ?? lastW) - lastW : inc;
      const downStep = rack ? lastW - ([...rack].reverse().find(x => x < lastW - 1e-6) ?? lastW) : inc;
      if (ch > Math.max(0.2, upStep / lastW + 1e-6)) v(week, "jump", `${name}: ${lastW} -> ${n.weightKg} kg (+${Math.round(ch * 100)}%)`);
      const pain = (lastLog?.jointPain ?? 0) >= cfg.load.jointHold;
      if (ch < -Math.max(0.26, downStep / lastW + 1e-6) && !pain && plan.mode !== "ramp" && plan.mode !== "deload") v(week, "cut", `${name}: ${lastW} -> ${n.weightKg} kg (${Math.round(ch * 100)}%)`);
    }
    if (lastW != null && n.weightKg == null && (k === "load" || k === "db")) v(week, "lost-weight", `${name}: weight dropped to none (was ${lastW})`);
  }
  // Volume moves gradually (coming back from a deload or a break, it returns to where it was: not checked here).
  const back = prev?.mode === "deload" || plan.mode === "ramp" || plan.mode === "welcome-back" || plan.newMeso;
  if (!back) for (const m of plan.muscles) if (m.newSets - m.lastSets > 4) v(week, "volume-jump", `${m.muscle}: ${m.lastSets} -> ${m.newSets} sets`);
  // Never past the most a muscle can recover from (rounding of shared sets aside); added sets must not push it there.
  for (const m of plan.muscles) if (m.newSets > m.band.mrv + 1 && m.newSets > m.lastSets) v(week, "over-mrv", `${m.muscle}: ${m.newSets} sets, MRV ${m.band.mrv}`);
  // Deloads: not two within three weeks, and not the first week back from a break.
  if (plan.mode === "deload") {
    if (prevModes.slice(-2).includes("deload")) v(week, "deload-again", `deload after ${prevModes.slice(-2).join(", ")}`);
    if (prev && (prev.mode === "ramp" || prev.mode === "welcome-back")) v(week, "deload-after-break", `deload right after ${prev.mode}`);
  }
}

/** Rules about the whole run: nothing stays stuck, and the coach keeps up with a lifter who gets stronger. */
function checkOutcome(
  p: Persona, workouts: readonly WorkoutLog[], program: Program, lookup: (id: string) => Exercise | undefined,
  kindOf: (ex: Exercise) => Kind, v: (w: number, r: string, d: string) => void, exName: (id: string) => string,
) {
  const lastWeek = p.weeks - 1;
  for (const sess of program.sessions) for (const slot of sess.exercises) {
    const ex = lookup(slot.exerciseId);
    if (!ex) continue;
    const logs = workouts.flatMap(w => w.exercises.filter(e => e.slotId === slot.id).map(e => ({ w, e })));
    // Stuck: 5 sessions in a row under the range with the same load.
    let run = 0, worst = 0;
    let key = "";
    for (const { e } of logs) {
      const done = e.sets.filter(s => s.done);
      if (!done.length || !e.target) continue;
      const avg = done.reduce((s, x) => s + (x.reps ?? 0), 0) / done.length;
      const k = `${done[0].weightKg}|${done[0].bands?.join("+") ?? ""}|${e.target.repMin}`;
      if (avg < e.target.repMin && (k === key || run === 0)) { run++; key = k; } else { run = avg < e.target.repMin ? 1 : 0; key = k; }
      worst = Math.max(worst, run);
    }
    if (worst >= 5) v(lastWeek, "stuck", `${exName(ex.id)}: ${worst} sessions in a row under the rep range with nothing changed`);
    // Keeps up: with capacity growing, the last month should not sit at the same load as the first month (load exercises).
    // Keeps up: a lifter who got stronger lifts more (weight or reps) at the end than early on. Deload weeks excluded;
    // a weight the lifter chose for the first sessions may be off, so compare weeks 3-5 with the last three.
    // Joint pain holds the weight by design: not counted when it was reported in a third of the sessions or more.
    const hurts = (typeof p.joints === "object" && p.joints.hurts === ex.id) || logs.filter(x => (x.e.jointPain ?? 0) >= COACH_CONFIG.load.jointHold).length * 3 >= logs.length;
    const perf = logs.filter(x => x.w.mesoWeek !== (Math.min(8, Math.max(3, program.accumulationWeeks)) + 1)).map(x => {
      const s = x.e.sets.filter(y => y.done);
      return s.length ? Math.max(...s.map(y => (y.weightKg ?? 0) * (1 + ((y.reps ?? 0) + (y.rir ?? 0)) / 30))) : 0;
    });
    if (p.growth >= 0.005 && perf.length >= 12 && (kindOf(ex) === "load" || kindOf(ex) === "db") && !hurts) {
      const avg = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
      const a = avg(perf.slice(2, 5)), b = avg(perf.slice(-3));
      if (a > 0 && b <= a) v(lastWeek, "no-progress", `${exName(ex.id)}: strength estimate ${a.toFixed(1)} early, ${b.toFixed(1)} after ${p.weeks} weeks`);
    }
  }
}

/** Every reason the plan gives must exist in both languages and fill all its placeholders. */
export function reasonProblems(plan: CoachPlan, has: (key: string) => boolean, text: (r: Reason, lang: "en" | "ja") => string): string[] {
  const out: string[] = [];
  const all: Reason[] = [
    ...plan.slots.flatMap(s => [s.reason, ...s.extra]), ...plan.muscles.flatMap(m => [m.reason, ...m.extra]),
    ...plan.notes.map(n => n.reason), ...plan.swaps.map(s => s.reason), ...plan.deload.reasons,
  ];
  for (const r of all) {
    if (!has(r.key)) { out.push(`missing text: ${r.key}`); continue; }
    for (const lang of ["en", "ja"] as const) { const t = text(r, lang); if (/\{\w+\}/.test(t)) out.push(`${r.key} (${lang}): unfilled ${t}`); }
  }
  return [...new Set(out)];
}
