export const SCHEMA_VERSION = 1;

/** Every stored record carries these. Dates are ISO strings in UTC. */
export interface BaseRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
  schemaVersion: number;
}

export type Lang = "en" | "ja";
export type ThemePref = "system" | "light" | "dark";
export type WeightUnit = "kg" | "lb";
export type LengthUnit = "cm" | "in";

export interface Settings extends BaseRecord {
  lang: Lang;
  theme: ThemePref;
  weightUnit: WeightUnit;
  lengthUnit: LengthUnit;
  /** Hour (0-23) at which a new training day starts; 4 means 02:00 still counts as "yesterday". */
  dayStartHour: number;
  region: "JP" | "north" | "south";
  backupReminderDays: number;
  lastBackupAt: string | null;
  keepAwake: boolean;
  restSound: boolean;
  restVibrate: boolean;
  restNotify: boolean;
  onboarded: boolean;
  /** "auto" (default when missing): weekly coach changes are applied with a summary. "ask": every change is reviewed. */
  coachMode?: "auto" | "ask";
  /** When the user confirmed the safety notice (shown once until then). */
  safetyAcceptedAt?: string | null;
  /** When the quick tour was finished or skipped (shown once after setup; replayable in Settings). */
  tourSeenAt?: string | null;
  /** Program-check findings the user ignored, with the day (asked again after four weeks). */
  programCheckDismissed?: Record<string, string>;
  /** Planned week from GreenMacros (daily totals only), when linked. */
  nutrition?: import("../nutrition/nutrition").NutritionPlan | null;
  /** The user's own resistance bands, lightest first (defaults when missing). */
  bands?: import("../bands/bands").Band[];
  /** Code their personal coach gave them, for "Update from your coach". */
  coachCode?: string;
  /** Id and time of the last coach update applied. */
  coachUpdateApplied?: { id: string; at: string } | null;
}

export type Goal = "muscle" | "cut" | "strength" | "maintain" | "recomp";
export type Phase = "bulk" | "cut" | "maintain";
export type Experience = "beginner" | "intermediate" | "advanced";
export type Equipment = "home" | "bands" | "dumbbells" | "gym";

export interface Profile extends BaseRecord {
  sex?: "male" | "female" | "other";
  age?: number;
  bodyWeightKg?: number;
  heightCm?: number;
  experience: Experience;
  goal: Goal;
  phase: Phase;
  daysPerWeek: number;
  equipment: Equipment;
  /** Exactly what the user has (set in "My equipment"); falls back to the preset of `equipment`. */
  myEquipment?: import("../library/types").EquipmentId[];
  /** Heaviest dumbbell the user has, in kg (per dumbbell). The coach never suggests more. */
  dumbbellMaxKg?: number | null;
  /** How the user's dumbbells step ("mixed" = 1 kg to 10 kg then 2 kg; or a step in kg). */
  dumbbellSteps?: import("../library/dumbbells").DumbbellSteps;
  /** Muscles to prioritize (up to 3), used by the weekly coach and the program check. */
  focusMuscles?: import("../library/types").Muscle[];
}

/** Tables that hold user data. Later milestones give these concrete record types. */
export const TABLES = [
  "profile",
  "settings",
  "exercises",
  "programs",
  "mesocycles",
  "workouts",
  "feedback",
  "bodyMetrics",
  "goals",
  "suggestions",
  "timerPresets",
] as const;
export type TableName = (typeof TABLES)[number];

export type AnyRecord = BaseRecord & Record<string, unknown>;

export interface BackupFile {
  app: "GreenCoach";
  version: number;
  exportedAt: string;
  counts: Record<string, number>;
  tables: Record<string, AnyRecord[]>;
}

export type ImportMode = "merge" | "replace";
