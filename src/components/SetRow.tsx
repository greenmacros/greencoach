import { useState } from "react";
import { useApp } from "../app-context";
import { fmtWeight, fromDisplayWeight } from "../lib/format";
import type { WeightUnit } from "../db/types";
import type { ExerciseLog, SetLog, SetType } from "../workout/types";
import NumInput from "./NumInput";
import SetMenu from "./SetMenu";
import BandPicker, { BandDot } from "./BandPicker";
import SkipSheet from "./SkipSheet";
import { bandLabel, bandsIn, bandsOf } from "../bands/bands";
import Icon from "./Icon";

interface Props {
  exLog: ExerciseLog;
  set: SetLog;
  index: number;
  unit: WeightUnit;
  step: number;
  /** The user's dumbbells (kg, lightest first): −/+ move to the next one that exists. */
  rack?: readonly number[];
  prev: SetLog | undefined;
  /** Records this set broke (shows a trophy). */
  isPR?: boolean;
  /** Band exercise: the weight column becomes a band picker. */
  bandMode?: boolean;
  onChange: (patch: Partial<SetLog>) => void;
  onToggleDone: () => void;
  onCopy: () => void;
  onAddBelow: () => void;
  onRemove: () => void;
}

type Field = "weight" | "reps" | null;

/** One compact line per set: menu | weight | reps | RIR | log. A stepper strip appears under the focused field. */
export default function SetRow({ exLog, set, index, unit, step, rack, prev, isPR, bandMode, onChange, onToggleDone, onCopy, onAddBelow, onRemove }: Props) {
  const { t, settings } = useApp();
  const [picking, setPicking] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const allBands = bandsOf(settings);
  const setBands = bandsIn(set.bands, allBands);
  const [field, setField] = useState<Field>(null);
  const [menu, setMenu] = useState(false);
  const tgt = exLog.target;
  const canDone = set.reps !== null && set.reps > 0 && !set.skipped;
  const typeShort = set.type === "normal" ? String(index + 1) : t(`wk.typeShort.${set.type}`);
  const label = t("wk.set", { n: index + 1 });
  const workingIdx = exLog.sets.slice(0, index + 1).filter(s => s.type !== "warmup").length;
  const weightDisp = set.weightKg === null ? null : Number(fmtWeight(set.weightKg, unit));

  /** The next dumbbell that exists, lighter or heavier than the current weight. */
  const rackNext = (dir: 1 | -1): number | null => {
    if (!rack?.length) return null;
    const cur = set.weightKg;
    if (cur === null) return dir > 0 ? rack[0] : null;
    const found = dir > 0 ? rack.find(w => w > cur + 1e-6) : [...rack].reverse().find(w => w < cur - 1e-6);
    return found ?? null;
  };
  const stepLabel = (dir: 1 | -1) => {
    if (field !== "weight") return "1";
    if (!rack?.length) return String(step);
    const n = rackNext(dir);
    return n === null ? "–" : fmtWeight(n, unit);
  };

  const bump = (dir: 1 | -1) => {
    if (field === "weight" && rack?.length) {
      const n = rackNext(dir);
      if (n !== null) onChange({ weightKg: n });
    } else if (field === "weight") {
      const base = weightDisp ?? 0;
      onChange({ weightKg: fromDisplayWeight(Math.max(0, Math.round((base + dir * step) * 100) / 100), unit) });
    } else if (field === "reps") onChange({ reps: Math.max(0, (set.reps ?? (tgt && workingIdx ? tgt.repMax : 0)) + dir) });
  };

  const hint = prev
    ? bandMode && prev.bands?.length ? t("wk.lastBand", { b: bandLabel(prev.bands, allBands), r: prev.reps ?? "–" })
    : prev.weightKg != null ? t("wk.last", { w: fmtWeight(prev.weightKg, unit), r: prev.reps ?? "–" }) : t("wk.lastBw", { r: prev.reps ?? "–" })
    : tgt && set.type !== "warmup" ? t("wk.target", { lo: tgt.repMin, hi: tgt.repMax, rir: tgt.rir }) : "";

  return (
    <li style={{ borderTop: "1px solid var(--border)", opacity: set.skipped ? 0.5 : 1 }}
      onBlur={e => {
        // Close the stepper strip a moment later: closing it at once shifts the layout mid-tap, so a tap on the
        // button below (e.g. "Add set") would land on empty space.
        const li = e.currentTarget;
        if (!li.contains(e.relatedTarget as Node | null)) setTimeout(() => { if (!li.contains(document.activeElement)) setField(null); }, 250);
      }}>
      <div className="grid items-center gap-1 py-1.5" style={{ gridTemplateColumns: "40px minmax(0,1.3fr) minmax(0,1fr) 54px 48px", background: set.done ? "color-mix(in srgb, var(--accent) 14%, transparent)" : undefined, borderRadius: 8 }}>
        <button type="button" className="chip" style={{ minWidth: 40, padding: 0 }} aria-haspopup="dialog" aria-label={`${label}: ${t(`wk.type.${set.type}`)}. ${t("wk.menu.title")}`} onClick={() => setMenu(true)}>
          {typeShort}
        </button>
        {bandMode ? (
          <button type="button" className="field flex items-center justify-center gap-1" style={{ minHeight: 44, padding: "0 4px", opacity: set.done ? 0.6 : 1, fontWeight: 600, fontSize: 14 }}
            aria-label={`${label} ${t("wk.col.band")}: ${setBands.length ? setBands.map(b => b.name).join(" + ") : t("band.none")}`} onClick={() => setPicking(true)}>
            {setBands.length ? (
              <>
                {setBands.map(b => <BandDot key={b.id} band={b} />)}
                <span className="truncate">{setBands.length === 1 ? setBands[0].name : `×${setBands.length}`}</span>
              </>
            ) : <span className="muted">{t("band.choose")}</span>}
          </button>
        ) : (
          <NumInput bare decimal label={`${label} ${t("wk.weight", { unit })}`} value={weightDisp} step={step} max={1000}
            onChange={v => onChange({ weightKg: v === null ? null : fromDisplayWeight(v, unit) })} dim={set.done} onFocus={() => setField("weight")} />
        )}
        <NumInput bare label={`${label} ${t("wk.reps")}`} value={set.reps} placeholder={tgt && workingIdx > 0 ? String(tgt.repMax) : undefined} max={200}
          onChange={v => onChange({ reps: v })} dim={set.done} onFocus={() => setField("reps")} />
        <select className="field" style={{ minHeight: 44, padding: "0 2px", textAlign: "center" }} aria-label={`${label} ${t("wk.rir")} (${t("wk.rirHint")})`} title={t("wk.rirHint")}
          value={set.rir ?? ""} onChange={e => onChange({ rir: e.target.value === "" ? null : Number(e.target.value) })}>
          <option value="">{t("wk.rir")}</option>
          {[0, 1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n === 5 ? "5+" : n}</option>)}
        </select>
        <button type="button" className={set.done ? "btn btn-primary" : "btn"} style={{ minHeight: 44, padding: 0, fontSize: 20 }}
          aria-pressed={set.done} aria-disabled={!canDone && !set.done} title={!canDone && !set.done ? t("wk.needReps") : undefined}
          aria-label={set.done ? `${t("wk.undone")}: ${label}` : `${t("wk.done")}: ${label}`}
          onClick={() => { if (canDone || set.done) { setField(null); onToggleDone(); } }}>
          <Icon name={set.done ? "check" : "ring"} size={22} />
        </button>
      </div>
      <div className="flex items-center gap-2 pb-1 text-xs muted" style={{ paddingLeft: 44 }}>
        <span className="flex-1 min-w-0 truncate">{set.skipped ? (set.skipReason ? `${t("wk.skippedLabel")} · ${t(`skip.r.${set.skipReason}`)}` : t("wk.skippedLabel")) : hint}{set.type !== "normal" && ` · ${t(`wk.type.${set.type}`)}`}</span>
        {isPR && <span title={t("pr.badge")} style={{ color: "var(--accent)" }}><Icon name="trophy" label={t("pr.badge")} /></span>}
      </div>
      {field && (
        <div className="flex gap-2 pb-2" role="group" aria-label={t("wk.stepper", { field: field === "weight" ? t("wk.col.weight") : t("wk.col.reps") })}>
          <button type="button" className="btn flex-1" onMouseDown={e => e.preventDefault()} aria-label={`− ${label} ${field}`} onClick={() => bump(-1)}>{rack?.length && field === "weight" ? `◀ ${stepLabel(-1)}` : `− ${stepLabel(-1)}`}</button>
          <span className="muted text-sm self-center text-center" style={{ minWidth: 64 }}>{field === "weight" ? t("wk.col.weight") : t("wk.col.reps")}</span>
          <button type="button" className="btn flex-1" onMouseDown={e => e.preventDefault()} aria-label={`+ ${label} ${field}`} onClick={() => bump(1)}>{rack?.length && field === "weight" ? `${stepLabel(1)} ▶` : <><Icon name="plus" /> {stepLabel(1)}</>}</button>
        </div>
      )}
      {menu && (
        <SetMenu set={set} index={index} onClose={() => setMenu(false)}
          onType={(ty: SetType) => onChange({ type: ty })} onAddBelow={onAddBelow} onCopy={onCopy}
          onSkip={() => (set.skipped ? onChange({ skipped: false, skipReason: undefined }) : setSkipping(true))} onDelete={onRemove} />
      )}
      {picking && <BandPicker value={set.bands ?? []} label={`${label} ${t("wk.col.band")}`} onChange={ids => onChange({ bands: ids })} onClose={() => setPicking(false)} />}
      {skipping && <SkipSheet title={t("skip.setTitle", { n: index + 1 })} onCancel={() => setSkipping(false)}
        onSkip={r => { setSkipping(false); onChange({ skipped: true, skipReason: r, done: false, doneAt: null }); }} />}
    </li>
  );
}
