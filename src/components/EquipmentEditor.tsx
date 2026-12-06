import { useState } from "react";
import { useApp } from "../app-context";
import type { Equipment, Profile } from "../db/types";
import { PICKABLE, PRESETS, myEquipment, setupFor } from "../library/equipment";
import type { EquipmentId } from "../library/types";
import { DUMBBELL_STEP_CHOICES, cleanWeights, parseWeights, type DumbbellSteps } from "../library/dumbbells";
import { fmtWeight, fromDisplayWeight } from "../lib/format";
import Icon from "./Icon";
import NumInput from "./NumInput";

type Value = Pick<Profile, "equipment" | "myEquipment" | "dumbbellMaxKg" | "dumbbellSteps">;

/** "My equipment": quick presets, then tick exactly what you have; dumbbells get a heaviest-weight field. */
export default function EquipmentEditor({ value, onChange }: { value: Value; onChange: (v: Value) => void }) {
  const { t, settings } = useApp();
  const unit = settings.weightUnit;
  const have = myEquipment(value);
  const list = PICKABLE.filter(e => have.has(e));
  const set = (next: EquipmentId[]) => onChange({ ...value, myEquipment: next, equipment: setupFor(next) });
  const exact = Array.isArray(value.dumbbellSteps);
  const [exactText, setExactText] = useState(() => (Array.isArray(value.dumbbellSteps) ? value.dumbbellSteps.map(w => fmtWeight(w, unit)).join(", ") : ""));
  const exactList = cleanWeights(parseWeights(exactText).map(v => fromDisplayWeight(v, unit)));
  /** An exact list also sets the heaviest dumbbell (its top weight). */
  const saveExact = (text: string) => {
    setExactText(text);
    const list = cleanWeights(parseWeights(text).map(v => fromDisplayWeight(v, unit)));
    onChange({ ...value, dumbbellSteps: list, dumbbellMaxKg: list.length ? list[list.length - 1] : value.dumbbellMaxKg ?? null });
  };
  const toggle = (e: EquipmentId) => set(have.has(e) ? list.filter(x => x !== e) : PICKABLE.filter(x => x === e || have.has(x)));

  return (
    <div className="grid gap-3">
      <div className="grid gap-1">
        <span className="muted text-sm">{t("equip.quick")}</span>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("equip.quick")}>
          {(["gym", "dumbbells", "bands", "home"] as Equipment[]).map(k => (
            <button key={k} type="button" className="chip" onClick={() => onChange({ ...value, equipment: k, myEquipment: [...PRESETS[k]] })}>{t(`profile.eq.${k}`)}</button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2" role="group" aria-label={t("equip.mine")}>
        {PICKABLE.map(e => (
          <button key={e} type="button" className="btn flex items-center gap-2 text-left" aria-pressed={have.has(e)} onClick={() => toggle(e)}
            style={{ justifyContent: "flex-start", ...(have.has(e) ? { borderColor: "var(--accent)", background: "color-mix(in srgb, var(--accent) 14%, var(--surface))" } : {}) }}>
            <span style={{ width: 20, color: "var(--accent)" }}>{have.has(e) && <Icon name="check" />}</span>
            <span className="flex-1">{t(`equip.${e}`)}</span>
          </button>
        ))}
      </div>
      {have.has("dumbbell") && !exact && (
        <label className="grid gap-1 text-sm"><span className="muted">{t("equip.dbMax", { u: unit })}</span>
          <div style={{ maxWidth: 220 }}>
            <NumInput decimal label={t("equip.dbMax", { u: unit })} value={value.dumbbellMaxKg == null ? null : Number(fmtWeight(value.dumbbellMaxKg, unit))} max={200}
              onChange={v => onChange({ ...value, dumbbellMaxKg: v === null || v === 0 ? null : fromDisplayWeight(v, unit) })} />
          </div>
          <span className="muted text-xs">{t("equip.dbMaxHint")}</span>
        </label>
      )}
      {have.has("dumbbell") && (
        <div className="grid gap-1 text-sm">
          <span className="muted" id="db-steps">{t("equip.dbSteps")}</span>
          <div className="flex flex-wrap gap-2" role="group" aria-labelledby="db-steps">
            {([null, ...DUMBBELL_STEP_CHOICES[unit]] as (DumbbellSteps | null)[]).map(s => (
              <button key={String(s)} type="button" className="chip" aria-pressed={(value.dumbbellSteps ?? null) === s}
                onClick={() => onChange({ ...value, dumbbellSteps: s ?? undefined })}>
                {s === null ? t("equip.dbStepsAny") : s === "mixed" ? t("equip.dbStepsMixed") : t("equip.dbStepsEvery", { n: fmtWeight(s as number, unit), u: unit })}
              </button>
            ))}
            <button type="button" className="chip" aria-pressed={exact} onClick={() => !exact && saveExact(exactText)}>{t("equip.dbExact")}</button>
          </div>
          {exact && (
            <label className="grid gap-1">
              <span className="muted">{t("equip.dbExactLabel", { u: unit })}</span>
              <textarea className="field" rows={3} inputMode="decimal" placeholder="2.5, 3.5, 4.5, 5, 5.5 …" value={exactText} onChange={e => saveExact(e.target.value)} />
              <span className="muted text-xs">{exactList.length
                ? t("equip.dbExactCount", { n: exactList.length, lo: fmtWeight(exactList[0], unit), hi: fmtWeight(exactList[exactList.length - 1], unit), u: unit })
                : t("equip.dbExactHint")}</span>
            </label>
          )}
          <span className="muted text-xs">{t("equip.dbStepsHint")}</span>
        </div>
      )}
      <p className="muted text-xs">{t("equip.always")}</p>
    </div>
  );
}
