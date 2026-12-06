import type { BaseRecord, WeightUnit } from "../db/types";

export type SetType = "normal" | "warmup" | "drop" | "myo" | "failure";
export const SET_TYPES: SetType[] = ["normal", "warmup", "drop", "myo", "failure"];

/** Why a set or exercise was skipped (asked when skipping; "pain" also counts as joint-pain feedback). */
export type SkipReason = "time" | "tired" | "dizzy" | "pain" | "equipment" | "other";
export const SKIP_REASONS: SkipReason[] = ["time", "tired", "dizzy", "pain", "equipment", "other"];

export interface SetLog {
  id: string;
  type: SetType;
  /** Canonical kilograms; converted for display, so history survives a kg/lb switch. */
  weightKg: number | null;
  reps: number | null;
  /** Reps in reserve reported for this set (0 = nothing left). */
  rir: number | null;
  done: boolean;
  doneAt: string | null;
  /** Skipped on purpose: kept visible but never counted. */
  skipped?: boolean;
  skipReason?: SkipReason;
  /** Resistance bands used (ids from settings.bands), for band exercises. */
  bands?: string[];
}

export interface ExerciseTarget {
  sets: number; repMin: number; repMax: number; rir: number;
  /** The weight the program asked for when the workout started (to tell "did not have that weight" from "not asked"). */
  weightKg?: number | null;
}

export interface ExerciseLog {
  id: string;
  exerciseId: string;
  slotId: string | null;
  restSec: number;
  notes: string;
  supersetGroup: number | null;
  target: ExerciseTarget | null;
  sets: SetLog[];
  /** Marked optional in the program: fine to leave out. */
  optional?: boolean;
  /** The whole exercise was skipped in this session. */
  skip?: { reason: SkipReason };
  /** Quick feedback (milestone 5). */
  difficulty?: 1 | 2 | 3 | 4 | 5;
  pump?: 0 | 1 | 2 | 3;
  jointPain?: 0 | 1 | 2 | 3;
  /** Volume of work for the main muscle: 1 not enough, 2 just right, 3 pushed my limits, 4 too much. */
  volume?: 1 | 2 | 3 | 4;
}

/** A workout in progress (finishedAt === null) or finished. Stored in `workouts`. */
export interface WorkoutLog extends BaseRecord {
  dayKey: string;
  programId: string | null;
  sessionId: string | null;
  sessionName: string;
  startedAt: string;
  finishedAt: string | null;
  unit: WeightUnit;
  exercises: ExerciseLog[];
  notes: string;
  /** Mesocycle week when it was done (for the coach). */
  mesoWeek?: number;
  /** Which training day of the week this is (1-based), for the "Week 2 Day 1" header. */
  mesoDay?: number;
  /** Whole-session feedback (milestone 5). */
  feel?: 1 | 2 | 3 | 4 | 5;
  sessionFatigue?: 1 | 2 | 3 | 4 | 5;
  /** Optional check-in at the start: how the night's sleep was (1 poor, 2 OK, 3 well). */
  sleep?: 1 | 2 | 3;
}
