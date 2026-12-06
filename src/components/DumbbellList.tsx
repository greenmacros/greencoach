import { useState } from "react";
import { useApp } from "../app-context";
import { cleanWeights, suspiciousGap } from "../library/dumbbells";
import { fmtWeight, fromDisplayWeight } from "../lib/format";
import type { WeightUnit } from "../db/types";

/** The grid: common weights in display units. Half steps (2.5, 11.5 kg) only when asked for, and only where dial sets have them. */
function gridValues(unit: WeightUnit, half: boolean): number[] {
  const out: number[] = [];
  if (unit === "kg") for (let w = 1; w <= 40 + 1e-9; w += half && w < 25 ? 0.5 : 1) out.push(Math.round(w * 10) / 10);
  else for (let w = 5; w <= 100 + 1e-9; w += half && w < 50 ? 2.5 : 5) out.push(Math.round(w * 10) / 10);
  return out;
}

/** The wheel for anything else: every half kilo up to 70 kg (every 2.5 lb up to 150 lb). */
function wheelValues(unit: WeightUnit): number[] {
  const [step, top] = unit === "kg" ? [0.5, 70] : [2.5, 150];
  return Array.from({ length: Math.round(top / step) }, (_, i) => Math.round((i + 1) * step * 10) / 10);
}

/**
 * The exact dumbbell weights a user has. Tap the ones you own on a grid, and pick anything else from a wheel (the
 * phone's own picker, like the RIR one): nothing is typed, so "25" for 2.5 cannot happen. Weights are kept in kg;
 * the grid and the wheel speak the user's unit.
 */
export default function DumbbellList({ value, onChange }: { value: number[]; onChange: (kg: number[]) => void }) {
  const { t, settings } = useApp();
  const unit = settings.weightUnit;
  const shown = (kg: number) => Number(fmtWeight(kg, unit));
  const ownedShown = value.map(shown);
  const [half, setHalf] = useState(() => ownedShown.some(w => (unit === "kg" ? w % 1 !== 0 : w % 5 !== 0)));
  const has = (w: number) => ownedShown.some(x => Math.abs(x - w) < 1e-6);
  // Owned weights off the grid (32.5, 45) still show in it, in order, so every weight can be unticked.
  const cells = [...new Set([...gridValues(unit, half), ...ownedShown])].sort((a, b) => a - b);
  const toggle = (w: number) => onChange(has(w) ? value.filter(kg => Math.abs(shown(kg) - w) > 1e-6) : cleanWeights([...value, fromDisplayWeight(w, unit)]));
  const extra = wheelValues(unit).filter(w => !cells.includes(w));
  const gap = suspiciousGap(value);

  return (
    <div className="grid gap-2">
      <span className="muted" id="db-list">{t("equip.dbExactLabel", { u: unit })}</span>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="chip" aria-pressed={half} onClick={() => setHalf(h => !h)}>{t(unit === "kg" ? "equip.dbHalf" : "equip.dbHalfLb")}</button>
        {value.length > 0 && <button type="button" className="chip" onClick={() => onChange([])}>{t("equip.dbClear")}</button>}
      </div>
      <div role="group" aria-labelledby="db-list" className="grid gap-1.5" style={{ gridTemplateColumns: "repeat(5, minmax(0, 1fr))" }}>
        {cells.map(w => {
          const on = has(w);
          return (
            <button key={w} type="button" aria-pressed={on} aria-label={`${w} ${unit}`} onClick={() => toggle(w)}
              style={{ minHeight: 44, borderRadius: 10, font: "inherit", fontSize: 15, fontWeight: on ? 700 : 400,
                border: on ? "2px solid var(--accent)" : "1px solid var(--border)", background: on ? "var(--accent)" : "var(--surface)", color: on ? "var(--accent-fg)" : "inherit" }}>
              {w}
            </button>
          );
        })}
      </div>
      <label className="grid gap-1">
        <span className="muted text-xs">{t("equip.dbOther")}</span>
        <select className="field" style={{ minHeight: 44 }} value="" onChange={e => { if (e.target.value) toggle(Number(e.target.value)); }}>
          <option value="">{t("equip.dbOtherPick", { u: unit })}</option>
          {extra.map(w => <option key={w} value={w}>{w} {unit}</option>)}
        </select>
      </label>
      {gap && <p className="text-xs" role="status" style={{ color: "var(--danger)" }}>{t("equip.dbGap", { a: `${fmtWeight(gap[0], unit)} ${unit}`, b: `${fmtWeight(gap[1], unit)} ${unit}` })}</p>}
      <span className="muted text-xs">{value.length
        ? t("equip.dbExactCount", { n: value.length, lo: fmtWeight(value[0], unit), hi: fmtWeight(value[value.length - 1], unit), u: unit })
        : t("equip.dbExactHint")}</span>
    </div>
  );
}
