import { TEMPLATES, instantiateTemplate } from "../program/templates";
import type { Program } from "../program/types";
import type { CoachProfile } from "./types";
import type { Persona } from "./simulate";

/** Simulated lifters modelled on the real users and the setups the app supports (see simulate.test.ts). */
const START = "2026-01-05"; // a Monday

function programFrom(id: string): Program {
  const spec = TEMPLATES.find(t => t.id === id)!;
  return { ...instantiateTemplate(spec, "en", START), id: `prog:${id}`, createdAt: "", updatedAt: "", schemaVersion: 1 } as Program;
}

const prof = (p: Partial<CoachProfile>): CoachProfile => ({ experience: "intermediate", goal: "muscle", phase: "maintain", equipment: "gym", region: "JP", weightUnit: "kg", ...p });

const RACK_A = [5, 7, 9, 11, 13, 15, 19, 21, 23, 25, 27, 29, 32, 34, 36, 38, 40];
const RACK_B = [2.5, 3.5, 4.5, 5.5, 6.5, 8, 9, 10, 11.5, 13.5, 16, 18, 20.5, 22.5, 24];
const ODD_RACK = [2, 4.5, 7, 9.5, 12, 14.5, 17, 19.5, 22, 24.5];
const BANDS = [
  { id: "band-1", name: "Extra light", kg: 3 }, { id: "band-2", name: "Light", kg: 6 }, { id: "band-3", name: "Medium", kg: 10 },
  { id: "band-4", name: "Heavy", kg: 15 }, { id: "band-5", name: "Extra heavy", kg: 22 },
];

export const personas = (): Persona[] => [
  { name: "gym intermediate, logs RIR", profile: prof({}), program: programFrom("upper-lower-4"), weeks: 20, start: START, strength: 1, growth: 0.008, rack: null, rir: "accurate", seed: 1 },
  { name: "gym beginner, rough RIR, eager", profile: prof({ experience: "beginner" }), program: programFrom("full-body-3"), weeks: 20, start: START, strength: 0.6, growth: 0.02, rack: null, rir: "rough", eager: true, seed: 2 },
  { name: "advanced PPL on a cut", profile: prof({ experience: "advanced", phase: "cut" }), program: programFrom("ppl-6"), weeks: 16, start: START, strength: 1.4, growth: 0, rack: null, rir: "accurate", seed: 3, skip: 0.1 },
  {
    name: "home, exact dumbbells (two sets), push-ups no weight", profile: prof({ equipment: "home", dumbbellSteps: [...new Set([...RACK_A, ...RACK_B])].sort((a, b) => a - b), dumbbellMaxKg: 40 }),
    program: programFrom("home-4"), weeks: 20, start: START, strength: 0.8, growth: 0.01, rack: [...new Set([...RACK_A, ...RACK_B])].sort((a, b) => a - b),
    bands: BANDS, addedMax: 0, addedMaxSetting: 0, rir: "accurate", seed: 4,
  },
  {
    name: "home beginner, settings say 2.5 steps but rack starts at 2 kg, no RIR, achy joints", profile: prof({ equipment: "home", experience: "beginner", dumbbellSteps: 2.5, dumbbellMaxKg: 24.5 }),
    program: programFrom("home-4"), weeks: 20, start: START, strength: 0.45, growth: 0.015, rack: ODD_RACK, bands: BANDS, addedMax: 0, rir: "none", joints: "achy", seed: 5, skip: 0.15,
  },
  {
    name: "home, one exercise always hurts, breaks", profile: prof({ equipment: "home", dumbbellSteps: 2, dumbbellMaxKg: 30 }),
    program: programFrom("home-4"), weeks: 20, start: START, strength: 0.7, growth: 0.01, rack: Array.from({ length: 15 }, (_, i) => 2 + i * 2), bands: BANDS, addedMax: 10, addedMaxSetting: 10,
    rir: "rough", joints: { hurts: "Dumbbell_Shoulder_Press" }, breakWeeks: [6, 7, 13], seed: 6,
  },
  { name: "bro split, lb user", profile: prof({ weightUnit: "lb" }), program: programFrom("bro-5"), weeks: 16, start: START, strength: 1.1, growth: 0.006, rack: null, rir: "accurate", seed: 7 },
  {
    name: "gym, mixed dumbbells, cutting, eager, rough RIR, achy", profile: prof({ phase: "cut", dumbbellSteps: "mixed", dumbbellMaxKg: 40 }), program: programFrom("ppl-6"), weeks: 16, start: START,
    strength: 0.9, growth: 0, rack: [...Array.from({ length: 10 }, (_, i) => i + 1), ...Array.from({ length: 15 }, (_, i) => 12 + i * 2)], rir: "rough", eager: true, joints: "achy", seed: 9, skip: 0.1,
  },
  { name: "beginner on example plan, no RIR, skips a lot", profile: prof({ experience: "beginner", goal: "strength" }), program: programFrom("example-4"), weeks: 20, start: START, strength: 0.5, growth: 0.02, rack: null, rir: "none", skip: 0.3, seed: 8 },
];

