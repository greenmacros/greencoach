import { useState } from "react";
import { useApp } from "../app-context";
import { dumbbellPatch, fetchUpdate, isCodeShaped, programChanges, type CoachUpdate } from "../coachlink/update";
import { formatDateTime } from "../lib/format";
import { bandsOf } from "../bands/bands";
import { shareData } from "../lib/exportFile";
import type { LibraryApi } from "../library/useLibrary";
import type { ProgramApi } from "../program/useProgram";

/**
 * "From your coach": send your data to your coach, and get the program they adjusted back by typing the code they
 * gave you. No account: the update is a file next to the app that only this code can find and open.
 */
export default function CoachUpdateCard({ lib, prog }: { lib: LibraryApi; prog: ProgramApi }) {
  const { t, settings, update, updateProfile } = useApp();
  const [code, setCode] = useState(settings.coachCode ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [found, setFound] = useState<CoachUpdate | null>(null);

  const send = async () => {
    const r = await shareData(update);
    setMsg(r === "cancelled" ? "" : t(r === "shared" ? "cu.sent" : "cu.downloaded"));
  };

  const check = async () => {
    setMsg(""); setFound(null);
    if (!isCodeShaped(code)) return setMsg(t("cu.badCode"));
    setBusy(true);
    try {
      if (code !== settings.coachCode) await update({ coachCode: code.trim().toUpperCase() });
      const r = await fetchUpdate(code);
      if (!r.ok) return setMsg(t(`cu.err.${r.error}`));
      if (settings.coachUpdateApplied?.id === r.update.id) return setMsg(t("cu.upToDate", { when: formatDateTime(settings.coachUpdateApplied.at, settings.lang) }));
      setFound(r.update);
    } finally { setBusy(false); }
  };

  const local = found?.program ? prog.programs.find(p => p.id === found.program!.id) : undefined;
  const allBands = bandsOf(settings);
  const changes = found?.program ? programChanges(local, found.program, id => allBands.find(b => b.id === id)?.name ?? id) : [];
  // The program was changed on this phone after the data was sent: applying replaces those changes.
  const changedSince = !!(local && found?.programUpdatedAt && local.updatedAt > found.programUpdatedAt);
  const name = (id: string) => lib.byId(id)?.name[settings.lang] ?? id;

  const apply = async () => {
    if (!found) return;
    setBusy(true);
    try {
      if (found.program) {
        const next = { ...found.program, createdAt: local?.createdAt ?? found.program.createdAt };
        await prog.save(next);
        await prog.setActive(next.id);
      }
      if (found.dumbbells) await updateProfile(dumbbellPatch(found.dumbbells));
      await update({ coachUpdateApplied: { id: found.id, at: new Date().toISOString() } });
      setFound(null);
      setMsg(t("cu.applied"));
    } finally { setBusy(false); }
  };

  return (
    <div className="card grid gap-3" role="region" aria-labelledby="cu-h">
      <div>
        <h2 id="cu-h" className="font-bold">{t("cu.title")}</h2>
        <p className="muted text-sm">{t("cu.hint")}</p>
      </div>
      <button className="btn justify-self-start" onClick={() => void send()}>{t("cu.send")}</button>
      <form className="flex gap-2" onSubmit={e => { e.preventDefault(); void check(); }}>
        <input className="field" style={{ letterSpacing: 1, textTransform: "uppercase" }} autoCapitalize="characters" autoComplete="off" spellCheck={false}
          placeholder="XXXXX-XXXXX" aria-label={t("cu.code")} value={code} onChange={e => setCode(e.target.value)} />
        <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? "…" : t("cu.check")}</button>
      </form>
      {found && (
        <div role="dialog" aria-label={t("cu.found")} className="card grid gap-2" style={{ borderColor: "var(--accent)" }}>
          <p className="font-semibold">{t("cu.found")} <span className="muted font-normal text-sm">· {formatDateTime(found.createdAt, settings.lang)}</span></p>
          {found.note && <p className="text-sm" style={{ whiteSpace: "pre-wrap" }}>{found.note}</p>}
          {changes.length > 0 && (
            <ul className="grid gap-1 text-sm" aria-label={t("cu.changes")}>
              {changes.map((c, i) => (
                <li key={i}><span className="muted">{c.session} · </span><span className="font-semibold">{name(c.exerciseId)}</span>: {c.before ? `${c.before} → ` : ""}{c.after ?? t("cu.removed")}{!c.before && c.after ? ` (${t("cu.new")})` : ""}</li>
              ))}
            </ul>
          )}
          {found.program && changes.length === 0 && <p className="muted text-sm">{t("cu.noProgramChange")}</p>}
          {found.dumbbells && <p className="text-sm">{t("cu.dumbbells")}</p>}
          {changedSince && <p className="text-sm" role="alert" style={{ color: "var(--danger)" }}>{t("cu.changedSince")}</p>}
          <div className="flex gap-2">
            <button className="btn btn-primary" disabled={busy} onClick={() => void apply()}>{t("cu.apply")}</button>
            <button className="btn" onClick={() => setFound(null)}>{t("cu.notNow")}</button>
          </div>
        </div>
      )}
      {msg && <p role="status" className="text-sm font-semibold">{msg}</p>}
    </div>
  );
}
