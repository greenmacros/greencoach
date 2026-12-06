import type { Profile } from "../db/types";
import { cleanWeights, type DumbbellSteps } from "../library/dumbbells";
import type { Program } from "../program/types";

/**
 * Updates from a personal coach, without accounts or a server.
 *
 * The coach (the app's owner) opens a user's backup on the coach desk (#desk), adjusts the program, and downloads
 * one file. Uploaded to the site's `u/` folder (public/u in the repo), the app finds it by the user's code.
 * The repository is public, so the file is encrypted with the code, and its name is derived from the code
 * the same slow way: without the code, nobody can find out whose it is or read it.
 */

export interface CoachUpdate {
  v: 1;
  /** Unique per update: the app remembers which one it applied. */
  id: string;
  createdAt: string;
  /** When the backup this update was made from was exported. */
  basedOn: string;
  /** The program's `updatedAt` in that backup (to warn when the user changed it since). */
  programUpdatedAt: string | null;
  /** A note from the coach, shown before applying. */
  note: string;
  /** The user's own program (same ids), with the coach's changes. */
  program?: Program;
  /** Dumbbells: the step pattern or exact list, and the heaviest. */
  dumbbells?: { steps: DumbbellSteps | null; maxKg: number | null };
}

export const UPDATE_DIR = "u/";

/** No 0/O, 1/I/L: easy to read out and type. */
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const CODE_LENGTH = 10;

/** A new random code, shown as XXXXX-XXXXX. */
export function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  const s = [...bytes].map(b => ALPHABET[b % ALPHABET.length]).join("");
  return `${s.slice(0, 5)}-${s.slice(5)}`;
}

/** Upper case, without spaces or dashes (full-width input too). */
export const normalizeCode = (code: string) => code.normalize("NFKC").toUpperCase().replace(/[^0-9A-Z]/g, "");

export const isCodeShaped = (code: string) => normalizeCode(code).length === CODE_LENGTH;

const enc = new TextEncoder();
const SALT = enc.encode("greencoach-coach-update-v1");
const ITERATIONS = 150_000;

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

/** One slow derivation gives both the file name and the key, so neither can be guessed quickly. */
async function derive(code: string): Promise<{ file: string; key: CryptoKey }> {
  const base = await crypto.subtle.importKey("raw", enc.encode(normalizeCode(code)), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: SALT, iterations: ITERATIONS, hash: "SHA-256" }, base, 512);
  const key = await crypto.subtle.importKey("raw", bits.slice(0, 32), "AES-GCM", false, ["encrypt", "decrypt"]);
  return { file: hex(bits.slice(32)).slice(0, 24) + ".json", key };
}

export const updateFileName = async (code: string) => (await derive(code)).file;

export interface SealedUpdate { v: 1; iv: string; data: string }

export async function sealUpdate(u: CoachUpdate, code: string): Promise<{ file: string; body: string }> {
  const { file, key } = await derive(code);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(JSON.stringify(u))));
  const sealed: SealedUpdate = { v: 1, iv: b64(iv), data: b64(data) };
  return { file, body: JSON.stringify(sealed) };
}

export type FetchResult = { ok: true; update: CoachUpdate } | { ok: false; error: "none" | "offline" | "bad" };

/** Look for this code's update next to the app. */
export async function fetchUpdate(code: string, base = new URL(".", location.href).href): Promise<FetchResult> {
  const { file, key } = await derive(code);
  let res: Response;
  try { res = await fetch(new URL(UPDATE_DIR + file, base), { cache: "no-store" }); } catch { return { ok: false, error: "offline" }; }
  if (res.status === 404) return { ok: false, error: "none" };
  if (!res.ok) return { ok: false, error: "offline" };
  try {
    const sealed = (await res.json()) as SealedUpdate;
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(sealed.iv) }, key, unb64(sealed.data));
    return { ok: true, update: validateUpdate(JSON.parse(new TextDecoder().decode(plain))) };
  } catch { return { ok: false, error: "bad" }; }
}

export async function openUpdate(body: string, code: string): Promise<CoachUpdate> {
  const { key } = await derive(code);
  const sealed = JSON.parse(body) as SealedUpdate;
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(sealed.iv) }, key, unb64(sealed.data));
  return validateUpdate(JSON.parse(new TextDecoder().decode(plain)));
}

const str = (x: unknown, max = 2000) => (typeof x === "string" ? x.slice(0, max) : "");
const num = (x: unknown, lo: number, hi: number, dflt: number) => (typeof x === "number" && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : dflt);
const int = (x: unknown, lo: number, hi: number, dflt: number) => Math.round(num(x, lo, hi, dflt));

/** Defensive checks: the file is ours, but it travels through a public folder and may be old or hand-edited. */
export function validateUpdate(d: unknown): CoachUpdate {
  const u = d as Partial<CoachUpdate> | null;
  if (!u || typeof u !== "object" || u.v !== 1 || typeof u.id !== "string" || !u.id) throw new Error("bad-update");
  let program: Program | undefined;
  if (u.program) {
    const p = u.program;
    if (typeof p.id !== "string" || !p.id.startsWith("prog:") || !Array.isArray(p.sessions) || !Array.isArray(p.week) || p.sessions.length > 14) throw new Error("bad-update");
    const sessions = p.sessions.map(s => {
      if (!s || typeof s.id !== "string" || !Array.isArray(s.exercises) || s.exercises.length > 30) throw new Error("bad-update");
      return {
        id: s.id, name: str(s.name, 80),
        exercises: s.exercises.map(e => {
          if (!e || typeof e.id !== "string" || typeof e.exerciseId !== "string" || !e.exerciseId) throw new Error("bad-update");
          const repMin = int(e.repMin, 1, 100, 8);
          return {
            ...e,
            sets: int(e.sets, 1, 20, 3), repMin, repMax: Math.max(repMin, int(e.repMax, 1, 100, 12)), rir: int(e.rir, 0, 10, 2),
            restSec: int(e.restSec, 0, 900, 120), notes: str(e.notes), supersetGroup: e.supersetGroup == null ? null : int(e.supersetGroup, 0, 50, 0),
            weightKg: e.weightKg == null ? null : num(e.weightKg, 0, 1000, 0),
            bands: Array.isArray(e.bands) ? e.bands.filter((b): b is string => typeof b === "string").slice(0, 4) : null,
          };
        }),
      };
    });
    const ids = new Set(sessions.map(s => s.id));
    program = {
      ...p, sessions, name: str(p.name, 80), active: true,
      week: Array.from({ length: 7 }, (_, i) => (typeof p.week[i] === "string" && ids.has(p.week[i]!) ? p.week[i] : null)),
      accumulationWeeks: int(p.accumulationWeeks, 3, 8, 5),
      mesoStartDayKey: /^\d{4}-\d{2}-\d{2}$/.test(String(p.mesoStartDayKey)) ? p.mesoStartDayKey : new Date().toISOString().slice(0, 10),
    };
  }
  let dumbbells: CoachUpdate["dumbbells"];
  if (u.dumbbells && typeof u.dumbbells === "object") {
    const s = u.dumbbells.steps;
    const steps: DumbbellSteps | null = Array.isArray(s) ? cleanWeights(s.filter((x): x is number => typeof x === "number")) : s === "mixed" ? "mixed" : typeof s === "number" && s > 0 && s <= 10 ? s : null;
    dumbbells = { steps, maxKg: u.dumbbells.maxKg == null ? null : num(u.dumbbells.maxKg, 1, 200, 20) };
  }
  return {
    v: 1, id: str(u.id, 80), createdAt: str(u.createdAt, 40), basedOn: str(u.basedOn, 40), programUpdatedAt: u.programUpdatedAt ? str(u.programUpdatedAt, 40) : null,
    note: str(u.note, 4000), ...(program ? { program } : {}), ...(dumbbells ? { dumbbells } : {}),
  };
}

export interface SlotChange { session: string; exerciseId: string; before: string | null; after: string | null }

/** What applying the program would change, exercise by exercise (matched by slot id). `band` names a band id. */
export function programChanges(current: Program | undefined, next: Program, band: (id: string) => string = id => id): SlotChange[] {
  const fmtSlot = (e: Program["sessions"][number]["exercises"][number]) =>
    `${e.sets}×${e.repMin === e.repMax ? e.repMin : `${e.repMin}-${e.repMax}`}${e.weightKg != null ? ` · ${Math.round(e.weightKg * 100) / 100} kg` : ""}${e.bands?.length ? ` · ${e.bands.map(band).join(" + ")}` : ""}`;
  const old = new Map((current?.sessions ?? []).flatMap(s => s.exercises.map(e => [e.id, e] as const)));
  const seen = new Set<string>();
  const out: SlotChange[] = [];
  for (const s of next.sessions) for (const e of s.exercises) {
    seen.add(e.id);
    const o = old.get(e.id);
    const after = fmtSlot(e);
    const before = o ? fmtSlot(o) : null;
    if (!o || before !== after || o.exerciseId !== e.exerciseId) out.push({ session: s.name, exerciseId: e.exerciseId, before: o && o.exerciseId === e.exerciseId ? before : null, after });
  }
  for (const s of current?.sessions ?? []) for (const e of s.exercises) if (!seen.has(e.id)) out.push({ session: s.name, exerciseId: e.exerciseId, before: fmtSlot(e), after: null });
  return out;
}

/** The profile fields an update may change. */
export const dumbbellPatch = (d: NonNullable<CoachUpdate["dumbbells"]>): Partial<Profile> => ({ dumbbellSteps: d.steps ?? undefined, dumbbellMaxKg: d.maxKg });
