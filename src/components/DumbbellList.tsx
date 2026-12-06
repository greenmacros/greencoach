import { useState } from "react";
import { useApp } from "../app-context";
import { cleanWeights, farFromList, parseOneWeight, suspiciousGap, weightSeries } from "../library/dumbbells";
import { fmtWeight, fromDisplayWeight } from "../lib/format";
import Icon from "./Icon";

/**
 * The exact dumbbell weights a user has, entered one at a time (never a typed list: "25, 34,5" for "2.5, 3, 4.5"
 * is too easy). Each weight shows as a chip that can be removed; a weight far from the rest asks first; a big gap
 * in the list is pointed out. A series helper (from, to, every) covers regular sets in one go.
 */
export default function DumbbellList({ value, onChange }: { value: number[]; onChange: (kg: number[]) => void }) {
  const { t, settings } = useApp();
  const unit = settings.weightUnit;
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<number | null>(null);
  const [series, setSeries] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [every, setEvery] = useState("");
  const show = (kg: number) => `${fmtWeight(kg, unit)} ${unit}`;
  const has = (kg: number) => value.some(w => Math.abs(w - kg) < 1e-3);

  const put = (kgs: number[]) => onChange(cleanWeights([...value, ...kgs]));
  const add = (force = false) => {
    const n = parseOneWeight(text);
    if (n === null) return setMsg(text.trim() ? t("equip.dbOne") : null);
    const kg = fromDisplayWeight(n, unit);
    if (kg > 200) return setMsg(t("equip.dbTooHeavy"));
    if (has(kg)) return setMsg(t("equip.dbDup", { w: show(kg) }));
    if (!force && farFromList(value, kg)) { setConfirm(kg); setMsg(null); return; }
    put([kg]); setText(""); setMsg(null); setConfirm(null);
  };
  const addSeries = () => {
    const [a, b, c] = [from, to, every].map(parseOneWeight);
    const list = a !== null && b !== null && c !== null ? weightSeries(a, b, c).map(v => fromDisplayWeight(v, unit)).filter(kg => kg <= 200) : [];
    if (!list.length) return setMsg(t("equip.dbSeriesBad"));
    put(list); setFrom(""); setTo(""); setEvery(""); setSeries(false); setMsg(null);
  };
  const gap = suspiciousGap(value);
  const small = { width: 76, minHeight: 44, fontSize: 16, textAlign: "center" } as const;

  return (
    <div className="grid gap-2">
      <span className="muted" id="db-list">{t("equip.dbExactLabel", { u: unit })}</span>
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-labelledby="db-list">
          {value.map(w => (
            <li key={w}>
              <button type="button" className="chip flex items-center gap-1" aria-label={t("equip.dbRemove", { w: show(w) })} onClick={() => onChange(value.filter(x => x !== w))}>
                {fmtWeight(w, unit)} <Icon name="close" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className="flex gap-2 items-center" onSubmit={e => { e.preventDefault(); add(); }}>
        <input className="field" style={{ width: 110, minHeight: 44, fontSize: 18, textAlign: "center" }} inputMode="decimal" enterKeyHint="done"
          aria-label={t("equip.dbAddLabel", { u: unit })} placeholder={unit === "kg" ? "2.5" : "5"} value={text}
          onChange={e => { setText(e.target.value); setConfirm(null); setMsg(null); }} />
        <span className="muted">{unit}</span>
        <button type="submit" className="btn btn-primary">{t("equip.dbAdd")}</button>
      </form>
      {confirm !== null && (
        <div className="card grid gap-2" role="alert">
          <p>{t("equip.dbFar", { w: show(confirm), lo: show(value[0]), hi: show(value[value.length - 1]) })}</p>
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={() => add(true)}>{t("equip.dbFarYes", { w: show(confirm) })}</button>
            <button type="button" className="btn" onClick={() => { setConfirm(null); setText(""); }}>{t("equip.dbFarNo")}</button>
          </div>
        </div>
      )}
      {msg && <p className="text-xs" role="alert" style={{ color: "var(--danger)" }}>{msg}</p>}
      {gap && <p className="text-xs" role="status" style={{ color: "var(--danger)" }}>{t("equip.dbGap", { a: show(gap[0]), b: show(gap[1]) })}</p>}
      <button type="button" className="btn justify-self-start text-sm" aria-expanded={series} onClick={() => setSeries(s => !s)}>{t("equip.dbSeries")}</button>
      {series && (
        <form className="flex flex-wrap items-center gap-2 text-sm" onSubmit={e => { e.preventDefault(); addSeries(); }}>
          <label className="flex items-center gap-1">{t("equip.dbFrom")} <input className="field" style={small} inputMode="decimal" aria-label={`${t("equip.dbFrom")} (${unit})`} value={from} onChange={e => setFrom(e.target.value)} /></label>
          <label className="flex items-center gap-1">{t("equip.dbTo")} <input className="field" style={small} inputMode="decimal" aria-label={`${t("equip.dbTo")} (${unit})`} value={to} onChange={e => setTo(e.target.value)} /></label>
          <label className="flex items-center gap-1">{t("equip.dbEvery")} <input className="field" style={small} inputMode="decimal" aria-label={`${t("equip.dbEvery")} (${unit})`} value={every} onChange={e => setEvery(e.target.value)} /></label>
          <span className="muted">{unit}</span>
          <button type="submit" className="btn">{t("equip.dbAdd")}</button>
        </form>
      )}
      <span className="muted text-xs">{value.length
        ? t("equip.dbExactCount", { n: value.length, lo: fmtWeight(value[0], unit), hi: fmtWeight(value[value.length - 1], unit), u: unit })
        : t("equip.dbExactHint")}</span>
    </div>
  );
}
