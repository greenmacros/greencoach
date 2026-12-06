import { useState } from "react";
import { useApp } from "../app-context";
import type { WeightUnit } from "../db/types";
import { fmtWeight, fromDisplayWeight } from "../lib/format";
import NumInput from "./NumInput";

interface Props {
  name: string;
  unit: WeightUnit;
  /** kg: 0 = none, null = no limit, undefined = not said. */
  value: number | null | undefined;
  onChange: (kg: number | null | undefined) => void;
}

/**
 * Bodyweight exercises: how much extra weight the user can actually add (none at home for push-ups, a belt that
 * holds 20 kg, plates on the back up to a point). The coach never suggests more; past it, more reps, then a harder
 * variation.
 */
export default function AddedWeightLimit({ name, unit, value, onChange }: Props) {
  const { t } = useApp();
  const [open, setOpen] = useState(false);
  const capped = typeof value === "number" && value > 0;
  const [draft, setDraft] = useState<number | null>(capped ? Number(fmtWeight(value, unit)) : null);
  const summary = value === undefined ? t("bwl.unset") : value === null ? t("bwl.noLimit") : value === 0 ? t("bwl.none") : t("bwl.upTo", { w: fmtWeight(value, unit), u: unit });

  return (
    <div className="grid gap-2 text-sm">
      <button type="button" className="text-left muted" aria-expanded={open} aria-label={`${t("bwl.title")}: ${summary} (${name})`}
        style={{ background: "none", border: 0, padding: 0, minHeight: 32, cursor: "pointer", color: "var(--muted)", font: "inherit", fontSize: 13 }} onClick={() => setOpen(o => !o)}>
        {t("bwl.title")}: <span className="font-semibold" style={{ color: "var(--text)", textDecoration: "underline dotted" }}>{summary}</span>
      </button>
      {open && (
        <div className="card grid gap-2" style={{ padding: 10 }}>
          <p className="muted text-xs">{t("bwl.help")}</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label={t("bwl.title")}>
            <button className="chip" aria-pressed={value === 0} onClick={() => { onChange(0); setOpen(false); }}>{t("bwl.none")}</button>
            <button className="chip" aria-pressed={value === null} onClick={() => { onChange(null); setOpen(false); }}>{t("bwl.noLimit")}</button>
          </div>
          <form className="flex items-center gap-2" onSubmit={e => { e.preventDefault(); if (draft && draft > 0) { onChange(fromDisplayWeight(draft, unit)); setOpen(false); } }}>
            <span className="whitespace-nowrap">{t("bwl.upToLabel", { u: unit })}</span>
            <div className="flex-1 min-w-0" style={{ maxWidth: 200 }}>
              <NumInput decimal label={t("bwl.upToLabel", { u: unit })} value={draft} max={300} step={unit === "kg" ? 2.5 : 5} onChange={setDraft} />
            </div>
            <button className="btn btn-primary" type="submit" disabled={!draft || draft <= 0} aria-pressed={capped}>{t("bwl.save")}</button>
          </form>
        </div>
      )}
    </div>
  );
}
