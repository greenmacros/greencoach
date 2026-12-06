import { useMemo, useState } from "react";
import { parseBackup } from "../db/backup";
import type { BackupFile } from "../db/types";
import { lastDone, openBackup, suggest, deskWeek, type DeskData } from "../coachlink/desk";
import { newCode, isCodeShaped, normalizeCode, sealUpdate, type CoachUpdate } from "../coachlink/update";
import { cleanWeights, parseWeights } from "../library/dumbbells";
import type { LibraryApi } from "../library/useLibrary";
import type { ExerciseSlot, Program } from "../program/types";
import { explain } from "../coach/explain";
import { useApp } from "../app-context";

const REPO_UPLOAD = "https://github.com/greenmacros/greencoach/upload/main/public/u";

/**
 * Coach desk (#desk): turn a user's backup into an update they fetch with their code. Everything happens on this
 * device; nothing is sent anywhere. Not linked from the app's menus.
 */
export default function Desk({ lib }: { lib: LibraryApi }) {
  const { t } = useApp();
  const [data, setData] = useState<DeskData | null>(null);
  const [err, setErr] = useState("");
  const [program, setProgram] = useState<Program | null>(null);
  const [why, setWhy] = useState<Map<string, string>>(new Map());
  const [note, setNote] = useState("");
  const [code, setCode] = useState("");
  const [dbText, setDbText] = useState("");
  const [sendDb, setSendDb] = useState(false);
  const [done, setDone] = useState<{ file: string; code: string } | null>(null);

  const load = async (f: File | undefined) => {
    if (!f) return;
    setErr(""); setDone(null);
    try {
      const d = openBackup(parseBackup(JSON.parse(await f.text())) as BackupFile, lib.all);
      const p = d.programs.find(x => x.active) ?? d.programs[0];
      if (!p) throw new Error("This backup has no program.");
      setData(d); setProgram(p); setWhy(new Map());
      const steps = d.profile.dumbbellSteps;
      setDbText(Array.isArray(steps) ? steps.join(", ") : ""); setSendDb(false);
    } catch (e) { setErr((e as Error).message || "Not a GreenCoach backup."); }
  };

  const fill = () => {
    if (!data || !program) return;
    const list = cleanWeights(parseWeights(dbText));
    const r = suggest(data, data.programs.find(p => p.id === program.id) ?? program, sendDb && list.length ? { steps: list, maxKg: list[list.length - 1] } : undefined);
    setProgram(r.program);
    setWhy(new Map(r.plan.slots.map(s => [s.slotId, explain(s.reason, t)])));
  };

  const patch = (slotId: string, p: Partial<ExerciseSlot>) =>
    setProgram(pr => pr && { ...pr, sessions: pr.sessions.map(s => ({ ...s, exercises: s.exercises.map(e => (e.id === slotId ? { ...e, ...p } : e)) })) });

  const original = useMemo(() => new Map((data?.programs.find(p => p.id === program?.id)?.sessions ?? []).flatMap(s => s.exercises.map(e => [e.id, e] as const))), [data, program?.id]);

  const download = async () => {
    if (!data || !program) return;
    const c = code.trim() || newCode();
    if (!isCodeShaped(c)) return setErr("A code has 10 letters/digits.");
    const list = cleanWeights(parseWeights(dbText));
    const upd: CoachUpdate = {
      v: 1, id: `${new Date().toISOString()}-${Math.random().toString(36).slice(2, 7)}`, createdAt: new Date().toISOString(),
      basedOn: data.exportedAt, programUpdatedAt: data.programs.find(p => p.id === program.id)?.updatedAt ?? null, note: note.trim(),
      program: { ...program, updatedAt: new Date().toISOString() },
      ...(sendDb && list.length ? { dumbbells: { steps: list, maxKg: list[list.length - 1] } } : {}),
    };
    const { file, body } = await sealUpdate(upd, c);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([body], { type: "application/json" }));
    a.download = file;
    document.body.append(a); a.click(); a.remove();
    setCode(c); setDone({ file, code: c });
  };

  const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));
  const cell = { width: 64, minHeight: 36, padding: "0 6px", fontSize: 16 } as const;

  return (
    <section className="grid gap-4" style={{ paddingBottom: "4rem" }}>
      <header>
        <h1 className="text-xl font-bold">Coach desk</h1>
        <p className="muted text-sm">Open a user's backup, adjust their program, download the update, upload it to the repo. Their app gets it with the code. Nothing leaves this device until you upload.</p>
      </header>

      <label className="btn btn-primary justify-self-start flex items-center">
        Open backup…
        <input type="file" accept="application/json,.json" hidden aria-label="Backup file" onChange={e => void load(e.target.files?.[0])} />
      </label>
      {err && <p role="alert" style={{ color: "var(--danger)" }}>{err}</p>}

      {data && program && (
        <>
          <div className="card grid gap-1 text-sm">
            <p className="font-semibold">{program.name} <span className="muted font-normal">· backup {data.exportedAt.slice(0, 16).replace("T", " ")} · plan for week of {deskWeek(data).target}</span></p>
            <p className="muted">{data.profile.experience} · {data.profile.goal} · {data.profile.phase} · {data.workouts.length} workouts · dumbbells: {Array.isArray(data.profile.dumbbellSteps) ? data.profile.dumbbellSteps.join(", ") : `${data.profile.dumbbellSteps ?? "?"} steps, max ${data.profile.dumbbellMaxKg ?? "?"}`}</p>
            {data.programs.length > 1 && (
              <label className="flex items-center gap-2">Program:
                <select className="btn" value={program.id} onChange={e => { setProgram(data.programs.find(p => p.id === e.target.value)!); setWhy(new Map()); }}>
                  {data.programs.map(p => <option key={p.id} value={p.id}>{p.name}{p.active ? " (active)" : ""}</option>)}
                </select>
              </label>
            )}
          </div>

          <button className="btn justify-self-start" onClick={fill}>Fill in the coach's suggestions for next week</button>

          {program.sessions.map(s => (
            <div key={s.id} className="card grid gap-2">
              <h2 className="font-bold">{s.name}</h2>
              {s.exercises.map(e => {
                const o = original.get(e.id);
                const changed = o && (o.sets !== e.sets || o.repMin !== e.repMin || o.repMax !== e.repMax || (o.weightKg ?? null) !== (e.weightKg ?? null));
                return (
                  <div key={e.id} className="grid gap-1" style={{ borderTop: "1px solid var(--border)", paddingTop: 8 }}>
                    <p className="font-semibold text-sm">{data.lookup(e.exerciseId)?.name.en ?? e.exerciseId}{changed && <span style={{ color: "var(--accent)" }}> · changed (was {o.sets}×{o.repMin}-{o.repMax}{o.weightKg != null ? ` ${o.weightKg} kg` : ""})</span>}</p>
                    <p className="muted text-xs">Last: {lastDone(data, e.id, e.exerciseId)}</p>
                    {why.get(e.id) && <p className="muted text-xs">Coach: {why.get(e.id)}</p>}
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <label className="flex items-center gap-1">sets <input className="field" style={cell} inputMode="numeric" aria-label={`${e.exerciseId} sets`} value={e.sets} onChange={x => patch(e.id, { sets: Math.max(1, Number(x.target.value) || 1) })} /></label>
                      <label className="flex items-center gap-1">reps <input className="field" style={cell} inputMode="numeric" aria-label={`${e.exerciseId} min reps`} value={e.repMin} onChange={x => patch(e.id, { repMin: Number(x.target.value) || 1 })} />
                        – <input className="field" style={cell} inputMode="numeric" aria-label={`${e.exerciseId} max reps`} value={e.repMax} onChange={x => patch(e.id, { repMax: Number(x.target.value) || 1 })} /></label>
                      <label className="flex items-center gap-1">kg <input className="field" style={cell} inputMode="decimal" aria-label={`${e.exerciseId} weight`} value={e.weightKg ?? ""} onChange={x => patch(e.id, { weightKg: num(x.target.value) })} /></label>
                    </div>
                  </div>
                );
              })}
            </div>
          ))}

          <div className="card grid gap-2">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={sendDb} onChange={e => setSendDb(e.target.checked)} /> Also set their dumbbells to these exact weights (kg). Set this before “Fill in”, so suggestions use them:</label>
            <textarea className="field" rows={2} value={dbText} onChange={e => setDbText(e.target.value)} placeholder="2, 4.5, 7, 9.5, 12" aria-label="Dumbbell weights" />
            <label className="grid gap-1 text-sm">Note to the user (shown before they apply)
              <textarea className="field" rows={4} value={note} onChange={e => setNote(e.target.value)} aria-label="Note" />
            </label>
            <label className="grid gap-1 text-sm">Their code (empty = make a new one; reuse it for later updates)
              <div className="flex gap-2">
                <input className="field" value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="XXXXX-XXXXX" aria-label="Code" />
                <button className="btn" type="button" onClick={() => setCode(newCode())}>New</button>
              </div>
            </label>
            <button className="btn btn-primary" onClick={() => void download()}>Download update file</button>
          </div>

          {done && (
            <div className="card grid gap-2" role="status" style={{ borderColor: "var(--accent)" }}>
              <p className="font-bold">Code: <span style={{ letterSpacing: 1 }}>{done.code}</span></p>
              <ol className="list-decimal pl-5 text-sm grid gap-1">
                <li>Upload the downloaded file <code>{done.file}</code> to the repo folder <code>public/u</code>: <a href={REPO_UPLOAD} target="_blank" rel="noreferrer" style={{ color: "var(--accent)" }}>open the upload page</a>, drop the file, “Commit changes”. A newer file with the same name replaces the old one.</li>
                <li>Wait a few minutes for the site to rebuild (Actions tab: green check).</li>
                <li>Send the user the code <b>{normalizeCode(done.code).slice(0, 5)}-{normalizeCode(done.code).slice(5)}</b> (only the first time). They open Settings → Your coach → type it → Get update.</li>
              </ol>
            </div>
          )}
        </>
      )}
    </section>
  );
}
