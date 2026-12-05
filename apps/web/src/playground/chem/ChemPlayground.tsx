import { chem, kinetics } from "@academic-benchmark/labs";
import { useMemo, useState } from "react";
import { Chart } from "../../labs/predict/Chart.tsx";
import { Readouts, r2, r3, Segments, Slider } from "../ui.tsx";

type Tab = "mix" | "titrate" | "equilibrium";

export default function ChemPlayground() {
  const [tab, setTab] = useState<Tab>("mix");
  return (
    <div className="bench">
      <Segments
        label="Chemistry tool"
        value={tab}
        onChange={setTab}
        options={[
          { id: "mix", label: "Balance and mix" },
          { id: "titrate", label: "Titration" },
          { id: "equilibrium", label: "Rates and equilibrium" },
        ]}
      />
      {tab === "mix" ? <Mix /> : tab === "titrate" ? <Titrate /> : <Equilibrium />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Balance and mix

const REACTIONS: { group: string; label: string; eq: string }[] = [
  { group: "Synthesis", label: "Water from hydrogen and oxygen", eq: "H2 + O2 -> H2O" },
  { group: "Synthesis", label: "Making ammonia (Haber process)", eq: "N2 + H2 -> NH3" },
  { group: "Synthesis", label: "Rusting iron", eq: "Fe + O2 -> Fe2O3" },
  { group: "Synthesis", label: "Burning magnesium", eq: "Mg + O2 -> MgO" },
  { group: "Synthesis", label: "Table salt from its elements", eq: "Na + Cl2 -> NaCl" },
  { group: "Combustion", label: "Burning methane (natural gas)", eq: "CH4 + O2 -> CO2 + H2O" },
  { group: "Combustion", label: "Burning propane", eq: "C3H8 + O2 -> CO2 + H2O" },
  { group: "Combustion", label: "Burning octane (petrol)", eq: "C8H18 + O2 -> CO2 + H2O" },
  { group: "Combustion", label: "Burning ethanol", eq: "C2H5OH + O2 -> CO2 + H2O" },
  { group: "Combustion", label: "Respiration (glucose)", eq: "C6H12O6 + O2 -> CO2 + H2O" },
  { group: "Decomposition", label: "Splitting water (electrolysis)", eq: "H2O -> H2 + O2" },
  { group: "Decomposition", label: "Heating limestone", eq: "CaCO3 -> CaO + CO2" },
  { group: "Decomposition", label: "Hydrogen peroxide breaking down", eq: "H2O2 -> H2O + O2" },
  { group: "Decomposition", label: "Potassium chlorate for oxygen", eq: "KClO3 -> KCl + O2" },
  { group: "Acids and bases", label: "Baking soda and vinegar", eq: "NaHCO3 + CH3COOH -> CH3COONa + H2O + CO2" },
  { group: "Acids and bases", label: "Neutralizing stomach acid", eq: "Mg(OH)2 + HCl -> MgCl2 + H2O" },
  { group: "Acids and bases", label: "Sulfuric acid and sodium hydroxide", eq: "H2SO4 + NaOH -> Na2SO4 + H2O" },
  { group: "Acids and bases", label: "Acid on chalk", eq: "CaCO3 + HCl -> CaCl2 + H2O + CO2" },
  { group: "Displacement", label: "Zinc in hydrochloric acid", eq: "Zn + HCl -> ZnCl2 + H2" },
  { group: "Displacement", label: "Iron nail in copper sulfate", eq: "Fe + CuSO4 -> FeSO4 + Cu" },
  { group: "Displacement", label: "Copper in silver nitrate", eq: "Cu + AgNO3 -> Cu(NO3)2 + Ag" },
  { group: "Displacement", label: "Thermite", eq: "Al + Fe2O3 -> Al2O3 + Fe" },
  { group: "Displacement", label: "Sodium in water", eq: "Na + H2O -> NaOH + H2" },
  { group: "Precipitation", label: "Silver chloride", eq: "AgNO3 + NaCl -> AgCl + NaNO3" },
  { group: "Precipitation", label: "Golden rain (lead iodide)", eq: "Pb(NO3)2 + KI -> PbI2 + KNO3" },
  { group: "Precipitation", label: "Barium sulfate", eq: "BaCl2 + Na2SO4 -> BaSO4 + NaCl" },
  { group: "Redox", label: "Permanganate and hydrochloric acid", eq: "KMnO4 + HCl -> KCl + MnCl2 + H2O + Cl2" },
  { group: "Redox", label: "Smelting iron in a blast furnace", eq: "Fe2O3 + CO -> Fe + CO2" },
  { group: "Redox", label: "Copper and nitric acid", eq: "Cu + HNO3 -> Cu(NO3)2 + NO + H2O" },
  { group: "Living things", label: "Photosynthesis", eq: "CO2 + H2O -> C6H12O6 + O2" },
  { group: "Living things", label: "Fermentation", eq: "C6H12O6 -> C2H5OH + CO2" },
];
const REACTION_GROUPS = [...new Set(REACTIONS.map((r) => r.group))];

function Mix() {
  const [text, setText] = useState(REACTIONS[0]!.eq);
  const [grams, setGrams] = useState<number[]>([4, 16, 10, 10, 10]);
  const [formula, setFormula] = useState("CuSO4·5H2O");
  const parsed = useMemo(() => {
    try {
      return { eq: chem.balance(text) };
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [text]);
  const mm = useMemo(() => {
    try {
      const c = chem.parseFormula(formula);
      return { mass: chem.molarMass(c), counts: c };
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [formula]);

  const eq = parsed.eq;
  const result = eq ? chem.react(eq, grams) : undefined;
  const species = eq ? [...eq.reactants, ...eq.products] : [];
  const maxMoles = result ? Math.max(...species.map((_, i) => Math.max(i < eq!.reactants.length ? (grams[i] ?? 0) / result.masses[i]! : 0, result.molesAfter[i]!)), 1e-9) : 1;

  return (
    <div className="practice">
      <section className="col-main">
        <div className="card">
          <label className="label" htmlFor="chem-eq">
            Reaction (type one, or pick below)
          </label>
          <input id="chem-eq" className="text-input" spellCheck={false} autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. C3H8 + O2 -> CO2 + H2O" />
          {eq ? <div className="chem-eq">{chem.formatEquation(eq)}</div> : <div className="warn">{parsed.error}</div>}
          {eq && result && (
            <>
              <div className="muted small">Set how many grams of each reactant go in. Products start at zero, and the reaction runs until one reactant is used up.</div>
              <div className="controls">
                {eq.reactants.map((s, i) => (
                  <Slider key={s + i} label={s} value={grams[i] ?? 0} min={0} max={100} step={0.5} unit="g" onChange={(v) => setGrams((g) => Object.assign([...g], { [i]: v }))} />
                ))}
              </div>
              <table className="runs chem-table">
                <thead>
                  <tr>
                    <th>Species</th>
                    <th>Molar mass</th>
                    <th>Before</th>
                    <th>After</th>
                    <th className="chem-bar-col">Moles before → after</th>
                  </tr>
                </thead>
                <tbody>
                  {species.map((s, i) => {
                    const isR = i < eq.reactants.length;
                    const before = isR ? (grams[i] ?? 0) / result.masses[i]! : 0;
                    return (
                      <tr key={s + i} className={isR && i === result.limiting && result.extent > 0 ? "tested" : undefined}>
                        <th scope="row">
                          {eq.coeffs[i] === 1 ? "" : eq.coeffs[i]}
                          {s} {isR && i === result.limiting && result.extent > 0 && <span className="pill">limiting</span>}
                        </th>
                        <td>{r2(result.masses[i]!)} g/mol</td>
                        <td>
                          {r3(before)} mol
                          <div className="tiny muted">{r2(isR ? (grams[i] ?? 0) : 0)} g</div>
                        </td>
                        <td>
                          {r3(Math.max(0, result.molesAfter[i]!))} mol
                          <div className="tiny muted">{r2(result.after[i]!)} g</div>
                        </td>
                        <td className="chem-bar-col">
                          <div className="chem-bar before" style={{ width: `${(100 * before) / maxMoles}%` }} />
                          <div className="chem-bar after" style={{ width: `${(100 * Math.max(0, result.molesAfter[i]!)) / maxMoles}%` }} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="muted small">
                Mass in: {r2(eq.reactants.reduce((s, _, i) => s + (grams[i] ?? 0), 0))} g. Mass out: {r2(result.after.reduce((s, g) => s + g, 0))} g. Reaction ran {r3(result.extent)} times over (moles of reaction).
              </div>
            </>
          )}
        </div>
      </section>
      <aside className="col-side">
        <div className="card">
          <label className="card-title" htmlFor="chem-pick">
            Reactions to try
          </label>
          <select id="chem-pick" className="pg-select" value={REACTIONS.find((r) => r.eq === text)?.eq ?? ""} onChange={(e) => e.target.value && setText(e.target.value)}>
            <option value="">Choose a reaction…</option>
            {REACTION_GROUPS.map((g) => (
              <optgroup key={g} label={g}>
                {REACTIONS.filter((r) => r.group === g).map((r) => (
                  <option key={r.eq} value={r.eq}>
                    {r.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <div className="muted small">Or type your own above: any equation with up to a few dozen atoms balances. Coefficients you type are ignored and worked out again.</div>
        </div>
        <div className="card">
          <label className="card-title" htmlFor="chem-mm">
            Molar mass calculator
          </label>
          <input id="chem-mm" className="text-input" spellCheck={false} autoComplete="off" value={formula} onChange={(e) => setFormula(e.target.value)} />
          {mm.counts ? (
            <>
              <div className="big">{r2(mm.mass!)} g/mol</div>
              <div className="muted small">
                {Object.entries(mm.counts)
                  .map(([el, n]) => `${el} × ${n}`)
                  .join(", ")}
              </div>
            </>
          ) : (
            <div className="warn">{mm.error}</div>
          )}
        </div>
      </aside>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Titration

function Titrate() {
  const [analyteId, setAnalyteId] = useState("acetic");
  const [conc, setConc] = useState(0.1);
  const [volume, setVolume] = useState(25);
  const [titrant, setTitrant] = useState(0.1);
  const [indId, setIndId] = useState("phenolphthalein");
  const [added, setAdded] = useState(0);
  const preset = chem.ANALYTES.find((a) => a.id === analyteId)!;
  const analyte = { kind: preset.kind, pK: preset.pK, conc, volume };
  const eqv = chem.equivalenceVolumes(analyte, titrant);
  const maxAdded = Math.min(100, Math.ceil((eqv[eqv.length - 1]! * 1.6) / 5) * 5);
  const curve = useMemo(() => chem.titrationCurve(analyte, titrant, maxAdded), [analyteId, conc, volume, titrant, maxAdded]);
  const v = Math.min(added, maxAdded);
  const pH = chem.titrationPH(analyte, titrant, v);
  const ind = chem.INDICATORS.find((i) => i.id === indId)!;
  const titrantName = preset.kind === "acid" ? "NaOH" : "HCl";

  return (
    <div className="practice">
      <section className="col-main">
        <div className="card">
          <Chart
            sweep={false}
            label={`Titration curve of ${preset.name}`}
            chart={{
              x: `${titrantName} added (mL)`,
              y: "pH",
              xMax: maxAdded,
              yMin: 0,
              yMax: 14,
              series: [
                { label: "pH", color: 0, pts: curve },
                { label: "Burette now", color: 3, dashed: true, pts: [[v, 0], [v, 14]] },
              ],
              marks: [{ y: 7, label: "neutral" }],
              labels: eqv.filter((e) => e <= maxAdded).map((e, k) => ({ x: e, y: Math.min(13.2, chem.titrationPH(analyte, titrant, e) + 1.2), text: eqv.length > 1 ? `eq ${k + 1}` : "equivalence" })),
            }}
          />
          <Slider label="Added" value={v} min={0} max={maxAdded} step={0.1} unit="mL" onChange={setAdded} format={(x) => x.toFixed(1)} />
          <div className="row">
            <div className="flask" style={{ background: chem.indicatorColor(ind, pH) }} aria-label={`Flask colour with ${ind.name}`} role="img" />
            <Readouts
              rows={[
                ["pH now", r2(pH)],
                ["Equivalence", eqv.map((e) => `${r2(e)} mL`).join(", ")],
                ["pH at equivalence", eqv.map((e) => r2(chem.titrationPH(analyte, titrant, e))).join(", ")],
                ["Half-way pH", r2(chem.titrationPH(analyte, titrant, eqv[0]! / 2))],
              ]}
            />
          </div>
          <div className="muted small">
            {ind.name} changes between pH {ind.range[0]} and {ind.range[1]}. A good indicator changes colour on the steep part of the curve. Half-way to the first equivalence point, pH equals the analyte's {preset.kind === "acid" ? "pKa" : "pKa (of its conjugate acid)"} for a weak one.
          </div>
        </div>
      </section>
      <aside className="col-side">
        <div className="card controls">
          <label className="label" htmlFor="ti-analyte">
            In the flask
          </label>
          <select id="ti-analyte" className="pg-select" value={analyteId} onChange={(e) => setAnalyteId(e.target.value)}>
            {chem.ANALYTES.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <Slider label="Conc." value={conc} min={0.01} max={1} step={0.01} unit="M" onChange={setConc} />
          <Slider label="Volume" value={volume} min={5} max={50} step={1} unit="mL" onChange={setVolume} />
          <div className="label">In the burette: {titrantName}</div>
          <Slider label="Conc." value={titrant} min={0.05} max={1} step={0.01} unit="M" onChange={setTitrant} />
          <label className="label" htmlFor="ti-ind">
            Indicator
          </label>
          <select id="ti-ind" className="pg-select" value={indId} onChange={(e) => setIndId(e.target.value)}>
            {chem.INDICATORS.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name} ({i.range[0]}–{i.range[1]})
              </option>
            ))}
          </select>
        </div>
      </aside>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Rates and equilibrium

const SYSTEMS: { id: string; name: string; species: [string, string, string, string]; eq: chem.Equilibrium; start: chem.Conc; note: string }[] = [
  {
    id: "iso",
    name: "A ⇌ B (isomerization)",
    species: ["A", "", "B", ""],
    eq: { a: 1, b: 0, c: 1, d: 0, kf: 0.2, kr: 0.1, EaF: 60, EaR: 40 },
    start: { A: 1, B: 0, C: 0, D: 0 },
    note: "The forward step has the bigger activation energy, so heating favours B.",
  },
  {
    id: "dimer",
    name: "2 NO₂ ⇌ N₂O₄",
    species: ["NO₂", "", "N₂O₄", ""],
    eq: { a: 2, b: 0, c: 1, d: 0, kf: 0.5, kr: 0.05, EaF: 10, EaR: 68 },
    start: { A: 1, B: 0, C: 0, D: 0 },
    note: "Making N₂O₄ releases heat (exothermic), so heating pushes it back toward brown NO₂.",
  },
  {
    id: "hi",
    name: "H₂ + I₂ ⇌ 2 HI",
    species: ["H₂", "I₂", "HI", ""],
    eq: { a: 1, b: 1, c: 2, d: 0, kf: 0.4, kr: 0.008, EaF: 165, EaR: 175 },
    start: { A: 1, B: 1, C: 0, D: 0 },
    note: "Two molecules in, two out: pressure changes wouldn't shift this one, but concentrations do.",
  },
  {
    id: "haber",
    name: "N₂ + 3 H₂ ⇌ 2 NH₃ (Haber)",
    species: ["N₂", "H₂", "NH₃", ""],
    eq: { a: 1, b: 3, c: 2, d: 0, kf: 0.5, kr: 0.05, EaF: 20, EaR: 112 },
    start: { A: 1, B: 1.5, C: 0, D: 0 },
    note: "Making ammonia is exothermic: heat makes it faster but lowers the yield, the trade-off real plants balance with a catalyst and high pressure.",
  },
  {
    id: "ester",
    name: "Acid + alcohol ⇌ ester + water",
    species: ["Acid", "Alcohol", "Ester", "Water"],
    eq: { a: 1, b: 1, c: 1, d: 1, kf: 0.08, kr: 0.02, EaF: 45, EaR: 45 },
    start: { A: 1, B: 1, C: 0, D: 0 },
    note: "K is about 4, so equal starting amounts end up two-thirds converted. Add excess alcohol to push it further.",
  },
];

const KEYS = ["A", "B", "C", "D"] as const;
const RATE_CONSTANTS = { min: -3, max: 1 };

function Equilibrium() {
  const [sysId, setSysId] = useState("iso");
  const sys = SYSTEMS.find((s) => s.id === sysId)!;
  const [temp, setTemp] = useState(25);
  const [logKf, setLogKf] = useState(Math.log10(sys.eq.kf));
  const [logKr, setLogKr] = useState(Math.log10(sys.eq.kr));
  const [start, setStart] = useState<chem.Conc>(sys.start);
  const [spike, setSpike] = useState("none");
  const pick = (id: string) => {
    const s = SYSTEMS.find((x) => x.id === id)!;
    setSysId(id);
    setLogKf(Math.log10(s.eq.kf));
    setLogKr(Math.log10(s.eq.kr));
    setStart(s.start);
    setSpike("none");
  };
  const eq = { ...sys.eq, kf: 10 ** logKf, kr: 10 ** logKr };
  const tEnd = 60;
  const present = KEYS.map((_, i) => !!sys.species[i]);
  const spikes: chem.Spike[] =
    spike === "none"
      ? []
      : spike === "heat"
        ? [{ at: tEnd / 2, temp: temp + 40 }]
        : spike === "cool"
          ? [{ at: tEnd / 2, temp: temp - 30 }]
          : [{ at: tEnd / 2, add: { [spike.slice(4)]: spike.startsWith("add") ? 0.5 : -0.3 } }];
  const run = useMemo(() => chem.runEquilibrium(eq, start, temp, tEnd, spikes, 3000), [sysId, logKf, logKr, temp, start, spike]);
  const last = run[run.length - 1]!;
  const yMax = Math.max(...run.flatMap((p) => p.y)) * 1.15 || 1;
  const series = KEYS.flatMap((_, i) =>
    present[i] ? [{ label: sys.species[i]!, color: ([0, 1, 2, 3] as const)[i]!, dashed: i % 2 === 1, pts: run.filter((_, j) => j % 10 === 0).map((p) => [p.t, p.y[i]!] as [number, number]) }] : [],
  );
  const half = kinetics.halfLife(
    run.map((p) => p.t),
    run.map((p) => p.y[0]!),
  );

  return (
    <div className="practice">
      <section className="col-main">
        <div className="card">
          <Chart sweep={false} label={`Concentrations over time for ${sys.name}`} chart={{ x: "time (s)", y: "concentration (mol/L)", xMax: tEnd, yMin: 0, yMax: Number(yMax.toPrecision(2)), series }} />
          <Readouts
            rows={[
              ["K at the end (kf / kr)", r3(last.K)],
              ["Q at the end", r3(last.Q)],
              ["Status", Math.abs(Math.log10(last.Q / last.K)) < 0.02 ? "At equilibrium" : last.Q < last.K ? "Still moving forward" : "Moving backward"],
              [`Half-life of ${sys.species[0]}`, Number.isFinite(half) ? `${r2(half)} s` : "not reached"],
            ]}
          />
          <div className="muted small">{sys.note} Rates follow mass action (the orders match the coefficients), and each rate constant changes with temperature by the Arrhenius equation.</div>
        </div>
      </section>
      <aside className="col-side">
        <div className="card controls">
          <label className="label" htmlFor="eq-sys">
            Reaction
          </label>
          <select id="eq-sys" className="pg-select" value={sysId} onChange={(e) => pick(e.target.value)}>
            {SYSTEMS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <Slider label="Temp." value={temp} min={0} max={100} step={1} unit="°C" onChange={setTemp} />
          <Slider label="kf (25 °C)" value={logKf} min={RATE_CONSTANTS.min} max={RATE_CONSTANTS.max} step={0.05} onChange={setLogKf} format={(x) => r3(10 ** x)} />
          <Slider label="kr (25 °C)" value={logKr} min={RATE_CONSTANTS.min} max={RATE_CONSTANTS.max} step={0.05} onChange={setLogKr} format={(x) => r3(10 ** x)} />
          <div className="label">Starting amounts (mol/L)</div>
          {KEYS.map((k, i) =>
            present[i] ? <Slider key={k} label={sys.species[i]!} value={start[k]} min={0} max={2} step={0.05} onChange={(v) => setStart((s) => ({ ...s, [k]: v }))} /> : null,
          )}
          <label className="label" htmlFor="eq-spike">
            Disturb it half-way (Le Chatelier)
          </label>
          <select id="eq-spike" className="pg-select" value={spike} onChange={(e) => setSpike(e.target.value)}>
            <option value="none">Leave it alone</option>
            {KEYS.map((k, i) =>
              present[i] ? (
                <option key={`add${k}`} value={`add:${k}`}>
                  Add more {sys.species[i]}
                </option>
              ) : null,
            )}
            {KEYS.map((k, i) =>
              present[i] && i >= 2 ? (
                <option key={`rem${k}`} value={`rem:${k}`}>
                  Remove some {sys.species[i]}
                </option>
              ) : null,
            )}
            <option value="heat">Heat it up by 40 °C</option>
            <option value="cool">Cool it by 30 °C</option>
          </select>
        </div>
      </aside>
    </div>
  );
}
