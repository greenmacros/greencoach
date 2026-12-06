import { beforeAll, describe, expect, it } from "vitest";
import { loadBundled } from "../library/data";
import { substitutes } from "../library/search";
import { myEquipment } from "../library/equipment";
import type { Exercise } from "../library/types";
import { translate } from "../i18n/translate";
import { MESSAGES } from "../i18n/messages";
import { explain } from "./explain";
import { simulate, reasonProblems } from "./simulate";
import { personas } from "./sim-personas";

/**
 * Months of training on what the coach prescribes, for lifters like the real users: the rules in simulate.ts must
 * hold every week. A failure prints the persona, the week and what went wrong.
 */
let all: Exercise[];
beforeAll(async () => { all = await loadBundled(); });

describe("coach over months (closed-loop simulation)", () => {
  const cases = personas().flatMap((p, i) => (process.env.SIM_SEEDS ? Array.from({ length: Number(process.env.SIM_SEEDS) }, (_, x) => x) : [0, 1, 2]).map(k => ({ i, k, name: p.name })));
  it.each(cases)("$name (seed $k) keeps every rule", ({ i, k }) => {
    const base = personas()[i];
    const p = { ...base, seed: (base.seed ?? 1) * 101 + k };
    const lookup = (id: string) => all.find(e => e.id === id);
    const have = myEquipment({ equipment: p.profile.equipment });
    const r = simulate(p, lookup, ex => substitutes(all, ex, have));
    const msgs = MESSAGES as Record<string, { en?: string; ja?: string }>;
    const text = r.plans.flatMap(pl => reasonProblems(pl, k => !!msgs[k]?.en && !!msgs[k]?.ja, (x, lang) => explain(x, (k, v) => translate(lang, k, v))));
    const report = [...new Set([...r.violations.map(x => `w${x.week} ${x.rule}: ${x.detail}`), ...text])];
    expect(report, `${p.name}\n${report.join("\n")}`).toEqual([]);
  });
});
