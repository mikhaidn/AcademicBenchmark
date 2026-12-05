import { circuits, mechanics, thermo, views } from "@academic-benchmark/labs";
import { useMemo, useState } from "react";
import { Chart } from "../../labs/predict/Chart.tsx";
import { BeamView, GearView, TrussView } from "../../labs/predict/MechViews.tsx";
import { Iso, ViewDrawing } from "../../labs/predict/ViewsView.tsx";
import { Readouts, r2, r3, Segments, Slider } from "../ui.tsx";
import { SketchSandbox } from "./SketchSandbox.tsx";

type Tab = "truss" | "beam" | "gears" | "heat" | "engine" | "ac" | "blocks" | "sketch";

export default function EngineeringPlayground() {
  const [tab, setTab] = useState<Tab>("truss");
  return (
    <div className="bench">
      <Segments
        label="Engineering tool"
        value={tab}
        onChange={setTab}
        options={[
          { id: "truss", label: "Truss" },
          { id: "beam", label: "Beams" },
          { id: "gears", label: "Gears" },
          { id: "heat", label: "Heat flow" },
          { id: "engine", label: "Heat engines" },
          { id: "ac", label: "AC circuits" },
          { id: "blocks", label: "Drafting views" },
          { id: "sketch", label: "Sketch constraints" },
        ]}
      />
      {tab === "truss" ? <Truss /> : tab === "beam" ? <Beams /> : tab === "gears" ? <Gears /> : tab === "heat" ? <Heat /> : tab === "engine" ? <Engine /> : tab === "ac" ? <Ac /> : tab === "blocks" ? <Blocks /> : <SketchSandbox />}
    </div>
  );
}

function Layout({ main, side }: { main: React.ReactNode; side: React.ReactNode }) {
  return (
    <div className="practice">
      <section className="col-main">
        <div className="card">{main}</div>
      </section>
      <aside className="col-side">
        <div className="card controls">{side}</div>
      </aside>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Truss

const TRUSSES: { name: string; t: Omit<mechanics.Truss, "load"> }[] = [
  { name: "Triangle", t: { nodes: [[0, 0], [2, 0], [1, 1.2]], members: [[0, 1], [0, 2], [1, 2]], supports: [{ node: 0, type: "pin" }, { node: 1, type: "roller" }] } },
  {
    name: "Warren bridge",
    t: {
      nodes: [[0, 0], [1, 0], [2, 0], [3, 0], [0.5, 1], [1.5, 1], [2.5, 1]],
      members: [[0, 1], [1, 2], [2, 3], [4, 5], [5, 6], [0, 4], [4, 1], [1, 5], [5, 2], [2, 6], [6, 3]],
      supports: [{ node: 0, type: "pin" }, { node: 3, type: "roller" }],
    },
  },
  {
    name: "Pratt bridge",
    t: {
      nodes: [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [1, 1], [2, 1], [3, 1]],
      members: [[0, 1], [1, 2], [2, 3], [3, 4], [5, 6], [6, 7], [0, 5], [1, 5], [2, 6], [3, 7], [7, 4], [5, 2], [7, 2]],
      supports: [{ node: 0, type: "pin" }, { node: 4, type: "roller" }],
    },
  },
  { name: "Wall bracket", t: { nodes: [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0]], members: [[0, 2], [1, 3], [2, 4], [3, 4], [1, 2], [2, 3]], supports: [{ node: 0, type: "pin" }, { node: 1, type: "pin" }] } },
];

function Truss() {
  const [k, setK] = useState(1);
  const [node, setNode] = useState(2);
  const [mag, setMag] = useState(10);
  const [angle, setAngle] = useState(-90);
  const base = TRUSSES[k]!.t;
  const supported = new Set(base.supports.map((s) => s.node));
  const loadable = base.nodes.map((_, i) => i).filter((i) => !supported.has(i));
  const at = loadable.includes(node) ? node : loadable[0]!;
  const truss: mechanics.Truss = { ...base, load: { node: at, fx: mag * Math.cos((angle * Math.PI) / 180), fy: mag * Math.sin((angle * Math.PI) / 180) } };
  const result = mechanics.solveTruss(truss);
  const max = Math.max(...result.force.map(Math.abs));
  const letter = (i: number) => String.fromCharCode(65 + i);
  return (
    <Layout
      main={
        <>
          <TrussView scene={{ kind: "truss", truss, result, asked: base.members.map((_, i) => ({ member: i, label: letter(i) })) }} revealed />
          <table className="runs">
            <thead>
              <tr>
                <th>Member</th>
                <th>Force</th>
                <th>Carries</th>
              </tr>
            </thead>
            <tbody>
              {result.force.map((f, i) => {
                const s = mechanics.sense(f, max);
                return (
                  <tr key={i}>
                    <th scope="row">{letter(i)}</th>
                    <td>{r2(Math.abs(f))} kN</td>
                    <td>{s === "T" ? "Tension (pulled)" : s === "C" ? "Compression (pushed)" : "Nothing (zero-force)"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      }
      side={
        <>
          <label className="label" htmlFor="tr-shape">
            Truss
          </label>
          <select id="tr-shape" className="pg-select" value={k} onChange={(e) => setK(Number(e.target.value))}>
            {TRUSSES.map((t, i) => (
              <option key={t.name} value={i}>
                {t.name}
              </option>
            ))}
          </select>
          <label className="label" htmlFor="tr-node">
            Load at joint
          </label>
          <select id="tr-node" className="pg-select" value={at} onChange={(e) => setNode(Number(e.target.value))}>
            {loadable.map((i) => (
              <option key={i} value={i}>
                Joint {i + 1} at ({base.nodes[i]!.join(", ")}) m
              </option>
            ))}
          </select>
          <Slider label="Load" value={mag} min={1} max={50} step={1} unit="kN" onChange={setMag} />
          <Slider label="Angle" value={angle} min={-180} max={180} step={5} unit="°" onChange={setAngle} />
          <div className="muted small">−90° hangs the load straight down. Blue members are in tension, red in compression; the drawn sag is exaggerated.</div>
        </>
      }
    />
  );
}

// ---------------------------------------------------------------------------
// Beams

function Beams() {
  const [a, setA] = useState<mechanics.Beam>({ length: 2, width: 4, depth: 9, load: 500 });
  const [b, setB] = useState<mechanics.Beam>({ length: 2, width: 9, depth: 4, load: 500 });
  const curveA = mechanics.solveBeam(a);
  const curveB = mechanics.solveBeam(b);
  const tip = (c: { w: number[] }) => Math.abs(c.w[c.w.length - 1]!) * 1000;
  const controls = (name: string, beam: mechanics.Beam, set: (b: mechanics.Beam) => void) => (
    <>
      <div className="label">Beam {name}</div>
      <Slider label="Length" value={beam.length} min={0.5} max={4} step={0.1} unit="m" onChange={(length) => set({ ...beam, length })} />
      <Slider label="Width" value={beam.width} min={2} max={15} step={0.5} unit="cm" onChange={(width) => set({ ...beam, width })} />
      <Slider label="Depth" value={beam.depth} min={2} max={15} step={0.5} unit="cm" onChange={(depth) => set({ ...beam, depth })} />
      <Slider label="Load" value={beam.load} min={50} max={2000} step={50} unit="N" onChange={(load) => set({ ...beam, load })} />
    </>
  );
  return (
    <Layout
      main={
        <>
          <BeamView scene={{ kind: "beams", a, b, curveA, curveB }} revealed />
          <Readouts
            rows={[
              ["Tip sag, A", `${r2(tip(curveA))} mm`],
              ["Tip sag, B", `${r2(tip(curveB))} mm`],
              ["B sags this many times A", r3(tip(curveB) / tip(curveA))],
            ]}
          />
          <div className="muted small">Softwood cantilevers fixed at the wall, solved with beam finite elements. Same wood, same load: try turning a plank on its edge, or doubling the length.</div>
        </>
      }
      side={
        <>
          {controls("A", a, setA)}
          {controls("B", b, setB)}
        </>
      }
    />
  );
}

// ---------------------------------------------------------------------------
// Gears

const TEETH = [10, 12, 15, 18, 20, 24, 30, 36, 40, 48];

function Gears() {
  const [train, setTrain] = useState<{ teeth: number; compound: boolean }[]>([
    { teeth: 12, compound: false },
    { teeth: 36, compound: false },
    { teeth: 12, compound: true },
    { teeth: 30, compound: false },
  ]);
  const [rpm, setRpm] = useState(60);
  const gears = useMemo(() => {
    let x = 0;
    let shaft = 0;
    const out: mechanics.Gear[] = [];
    train.forEach((g, i) => {
      const prev = out[i - 1];
      const same = i > 0 && g.compound;
      if (prev && !same) x += mechanics.radius(prev.teeth) + mechanics.radius(g.teeth);
      if (!same) shaft++;
      out.push({ id: String.fromCharCode(65 + i), teeth: g.teeth, x, y: 0, shaft, rpm: 0 });
    });
    return mechanics.spinGears(out, rpm);
  }, [train, rpm]);
  const last = gears[gears.length - 1]!;
  const ratio = last.rpm / rpm;
  return (
    <Layout
      main={
        <>
          <GearView scene={{ kind: "gears", gears, input: "A", output: last.id, inputRpm: rpm }} revealed />
          <Readouts
            rows={[
              ["Input A", `${rpm} rpm clockwise`],
              [`Output ${last.id}`, `${r2(Math.abs(last.rpm))} rpm ${last.rpm >= 0 ? "clockwise" : "counterclockwise"}`],
              ["Speed ratio (out/in)", r3(Math.abs(ratio))],
              ["Torque ratio (ideal)", r3(1 / Math.abs(ratio))],
            ]}
          />
          <div className="muted small">Meshing gears swap direction and trade speed for torque by their tooth counts. Gears on the same shaft turn together.</div>
        </>
      }
      side={
        <>
          <Slider label="Input" value={rpm} min={10} max={120} step={5} unit="rpm" onChange={setRpm} />
          {train.map((g, i) => (
            <div key={i} className="row pg-gear">
              <span className="strong">{String.fromCharCode(65 + i)}</span>
              <select className="pg-select" aria-label={`Gear ${String.fromCharCode(65 + i)} teeth`} value={g.teeth} onChange={(e) => setTrain((t) => t.map((x, j) => (j === i ? { ...x, teeth: Number(e.target.value) } : x)))}>
                {TEETH.map((n) => (
                  <option key={n} value={n}>
                    {n} teeth
                  </option>
                ))}
              </select>
              {i > 0 && (
                <label className="small">
                  <input type="checkbox" checked={g.compound} onChange={(e) => setTrain((t) => t.map((x, j) => (j === i ? { ...x, compound: e.target.checked } : x)))} /> same shaft as {String.fromCharCode(64 + i)}
                </label>
              )}
            </div>
          ))}
          <div className="row">
            {train.length < 7 && (
              <button className="link" onClick={() => setTrain((t) => [...t, { teeth: 20, compound: false }])}>
                Add a gear
              </button>
            )}
            {train.length > 2 && (
              <button className="link" onClick={() => setTrain((t) => t.slice(0, -1))}>
                Remove last
              </button>
            )}
          </div>
        </>
      }
    />
  );
}

// ---------------------------------------------------------------------------
// Heat flow

const MATS = Object.values(thermo.MATERIALS);

function Heat() {
  const [a, setA] = useState<thermo.Body>({ label: "Block", material: "copper", mass: 1, temp: 90 });
  const [b, setB] = useState<thermo.Body>({ label: "Water", material: "water", mass: 1, temp: 20 });
  const [hA, setHA] = useState(20);
  const run = useMemo(() => thermo.exchange(a, b, hA, 3600, 1500), [a, b, hA]);
  const lo = Math.min(a.temp, b.temp);
  const hi = Math.max(a.temp, b.temp);
  const body = (name: string, x: thermo.Body, set: (x: thermo.Body) => void) => (
    <>
      <label className="label" htmlFor={`ht-${name}`}>
        Body {name}
      </label>
      <select id={`ht-${name}`} className="pg-select" value={x.material} onChange={(e) => set({ ...x, material: e.target.value, label: thermo.MATERIALS[e.target.value]!.name })}>
        {MATS.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name} (c = {m.c} J/kg·K)
          </option>
        ))}
      </select>
      <Slider label="Mass" value={x.mass} min={0.1} max={5} step={0.1} unit="kg" onChange={(mass) => set({ ...x, mass })} />
      <Slider label="Temp." value={x.temp} min={0} max={100} step={1} unit="°C" onChange={(temp) => set({ ...x, temp })} />
    </>
  );
  return (
    <Layout
      main={
        <>
          <Chart
            sweep={false}
            label="Two bodies in contact"
            chart={{
              x: "time (s)",
              y: "temperature (°C)",
              xMax: 3600,
              yMin: Math.floor(lo / 10) * 10,
              yMax: Math.ceil(hi / 10) * 10 + (hi === lo ? 10 : 0),
              series: [
                { label: `A: ${thermo.MATERIALS[a.material]!.name}`, color: 1, pts: run.ta.filter((_, i) => i % 5 === 0) },
                { label: `B: ${thermo.MATERIALS[b.material]!.name}`, color: 0, pts: run.tb.filter((_, i) => i % 5 === 0) },
              ],
              marks: [{ y: run.final, label: `shared final ${r2(run.final)} °C` }],
            }}
          />
          <Readouts
            rows={[
              ["Final temperature", `${r2(run.final)} °C`],
              ["Heat capacity A", `${r2(a.mass * thermo.MATERIALS[a.material]!.c)} J/K`],
              ["Heat capacity B", `${r2(b.mass * thermo.MATERIALS[b.material]!.c)} J/K`],
              ["Heat moved", `${r3(Math.abs(a.mass * thermo.MATERIALS[a.material]!.c * (a.temp - run.final)) / 1000)} kJ`],
            ]}
          />
          <div className="muted small">Insulated from the room, so the heat one body loses is exactly what the other gains. The body with more heat capacity changes temperature less.</div>
        </>
      }
      side={
        <>
          {body("A", a, setA)}
          {body("B", b, setB)}
          <Slider label="Contact" value={hA} min={2} max={100} step={1} unit="W/K" onChange={setHA} />
        </>
      }
    />
  );
}

// ---------------------------------------------------------------------------
// Heat engines

type Cycle = "carnot" | "otto" | "box";

function Engine() {
  const [kind, setKind] = useState<Cycle>("carnot");
  const [Th, setTh] = useState(600);
  const [Tc, setTc] = useState(300);
  const [reverse, setReverse] = useState(false);
  const [ratio, setRatio] = useState(8);
  const [heat, setHeat] = useState(3);
  const [P, setP] = useState<[number, number]>([100, 300]);
  const [V, setV] = useState<[number, number]>([1, 3]);
  const res = useMemo(() => {
    if (kind === "carnot") return thermo.carnotCycle(Th, Math.min(Tc, Th - 10), reverse);
    if (kind === "otto") {
      const V1 = 4;
      const V2 = V1 / ratio;
      const a = { V: V1, P: 100 };
      const b = { V: V2, P: a.P * ratio ** thermo.GAMMA };
      const c = { V: V2, P: b.P * heat };
      const d = { V: V1, P: c.P / ratio ** thermo.GAMMA };
      return thermo.runCycle([
        { kind: "adiabatic", from: a, to: b },
        { kind: "isochoric", from: b, to: c },
        { kind: "adiabatic", from: c, to: d },
        { kind: "isochoric", from: d, to: a },
      ]);
    }
    const [p1, p2] = [Math.min(...P), Math.max(...P) + (P[0] === P[1] ? 10 : 0)];
    const [v1, v2] = [Math.min(...V), Math.max(...V) + (V[0] === V[1] ? 0.5 : 0)];
    return thermo.runCycle([
      { kind: "isobaric", from: { V: v1, P: p2 }, to: { V: v2, P: p2 } },
      { kind: "isochoric", from: { V: v2, P: p2 }, to: { V: v2, P: p1 } },
      { kind: "isobaric", from: { V: v2, P: p1 }, to: { V: v1, P: p1 } },
      { kind: "isochoric", from: { V: v1, P: p1 }, to: { V: v1, P: p2 } },
    ]);
  }, [kind, Th, Tc, reverse, ratio, heat, P, V]);
  const pts = res.legs.flatMap((l) => l.pts);
  const xMax = Math.max(...pts.map((p) => p[0])) * 1.1;
  const yMax = Math.max(...pts.map((p) => p[1])) * 1.1;
  const mid = (l: (typeof res.legs)[number]) => l.pts[Math.floor(l.pts.length / 2)]!;
  return (
    <Layout
      main={
        <>
          <Chart
            sweep={false}
            label="Pressure-volume diagram of the cycle"
            chart={{
              x: "volume (L)",
              y: "pressure (kPa)",
              xMax: Number(xMax.toPrecision(2)),
              yMin: 0,
              yMax: Number(yMax.toPrecision(2)),
              series: [{ label: "Cycle", color: 0, pts }],
              arrows: res.legs.map((l) => {
                const i = Math.floor(l.pts.length / 2);
                const [p, q] = [l.pts[i - 1]!, l.pts[i + 1]!];
                return { x: mid(l)[0], y: mid(l)[1], dx: q[0] - p[0], dy: q[1] - p[1] };
              }),
            }}
          />
          <table className="runs">
            <thead>
              <tr>
                <th>Step</th>
                <th>Work by gas</th>
                <th>Heat in</th>
              </tr>
            </thead>
            <tbody>
              {res.legs.map((l, i) => (
                <tr key={i}>
                  <th scope="row">
                    {i + 1}. {l.kind}
                  </th>
                  <td>{r2(l.W)} J</td>
                  <td>{r2(l.Q)} J</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Readouts
            rows={[
              ["Net work per cycle", `${r2(res.W)} J`],
              ["Heat taken in", `${r2(res.Qin)} J`],
              [res.W < 0 ? "Coefficient of performance (cooling)" : "Efficiency", res.W < 0 ? r3((res.Qin + res.W) / -res.W) : `${r2(100 * res.efficiency)} %`],
              ...(kind === "carnot" ? ([["Carnot limit 1 − Tc/Th", `${r2(100 * (1 - Math.min(Tc, Th - 10) / Th))} %`]] as [string, string][]) : []),
              ...(kind === "otto" ? ([["Otto formula 1 − 1/r^(γ−1)", `${r2(100 * (1 - 1 / ratio ** (thermo.GAMMA - 1)))} %`]] as [string, string][]) : []),
            ]}
          />
          <div className="muted small">A monatomic ideal gas (γ = 5/3). Work is the area inside the loop; clockwise loops are engines, counterclockwise loops are refrigerators.</div>
        </>
      }
      side={
        <>
          <label className="label" htmlFor="en-kind">
            Cycle
          </label>
          <select id="en-kind" className="pg-select" value={kind} onChange={(e) => setKind(e.target.value as Cycle)}>
            <option value="carnot">Carnot (ideal)</option>
            <option value="otto">Otto (petrol engine)</option>
            <option value="box">Rectangle (two pressures, two volumes)</option>
          </select>
          {kind === "carnot" && (
            <>
              <Slider label="Hot" value={Th} min={300} max={1200} step={10} unit="K" onChange={setTh} />
              <Slider label="Cold" value={Tc} min={100} max={1000} step={10} unit="K" onChange={setTc} />
              <label className="small">
                <input type="checkbox" checked={reverse} onChange={(e) => setReverse(e.target.checked)} /> Run it backward (a refrigerator)
              </label>
            </>
          )}
          {kind === "otto" && (
            <>
              <Slider label="Squeeze" value={ratio} min={2} max={14} step={0.5} unit=": 1" onChange={setRatio} />
              <Slider label="Burn" value={heat} min={1.2} max={6} step={0.1} unit="× P" onChange={setHeat} />
            </>
          )}
          {kind === "box" && (
            <>
              <Slider label="P low" value={P[0]} min={50} max={500} step={10} unit="kPa" onChange={(v) => setP([v, P[1]])} />
              <Slider label="P high" value={P[1]} min={50} max={500} step={10} unit="kPa" onChange={(v) => setP([P[0], v])} />
              <Slider label="V small" value={V[0]} min={0.5} max={5} step={0.1} unit="L" onChange={(v) => setV([v, V[1]])} />
              <Slider label="V large" value={V[1]} min={0.5} max={5} step={0.1} unit="L" onChange={(v) => setV([V[0], v])} />
            </>
          )}
        </>
      }
    />
  );
}

// ---------------------------------------------------------------------------
// AC circuits

function Ac() {
  const [R, setR] = useState(10);
  const [logL, setLogL] = useState(-1); // H
  const [logC, setLogC] = useState(-5); // F
  const [useL, setUseL] = useState(true);
  const [useC, setUseC] = useState(true);
  const L = useL ? 10 ** logL : undefined;
  const C = useC ? 10 ** logC : undefined;
  const f0 = L && C ? 1 / (2 * Math.PI * Math.sqrt(L * C)) : C ? 1 / (2 * Math.PI * R * C) : L ? R / (2 * Math.PI * L) : 50;
  const fMax = Number((3 * f0).toPrecision(2));
  const [fFrac, setFFrac] = useState(1 / 3);
  const f = Math.max(fMax * fFrac, fMax / 200);
  // Impedance gives the sweep; the waveform at the chosen frequency is simulated in time.
  const amp = (ff: number) => {
    const w = 2 * Math.PI * ff;
    const X = (L ? w * L : 0) - (C ? 1 / (w * C) : 0);
    return 1 / Math.hypot(R, X);
  };
  const sweep = Array.from({ length: 200 }, (_, i) => {
    const ff = (fMax * (i + 1)) / 200;
    return [ff, 1000 * amp(ff)] as [number, number];
  });
  const st = useMemo(() => circuits.drive({ R, L, C }, f), [R, L, C, f]);
  const yMax = Math.max(...sweep.map((p) => p[1])) * 1.15;
  const iScale = 1 / Math.max(...st.wave.i.map(Math.abs), 1e-12);
  return (
    <Layout
      main={
        <>
          <Chart
            sweep={false}
            label="Current amplitude against frequency"
            chart={{
              x: "frequency (Hz)",
              y: "current amplitude (mA per volt)",
              xMax: fMax,
              yMin: 0,
              yMax: Number(yMax.toPrecision(2)),
              series: [
                { label: "Current amplitude", color: 0, pts: sweep },
                { label: "Generator now", color: 3, dashed: true, pts: [[f, 0], [f, yMax]] },
              ],
            }}
          />
          <Chart
            sweep={false}
            label="One cycle at the chosen frequency"
            chart={{
              x: "time (cycles)",
              y: "relative size",
              xMax: 1,
              yMin: -1.1,
              yMax: 1.1,
              series: [
                { label: "Source voltage", color: 3, pts: st.wave.t.map((t, i) => [t, st.wave.v[i]!]) },
                { label: "Current (scaled)", color: 0, pts: st.wave.t.map((t, i) => [t, st.wave.i[i]! * iScale]) },
              ],
            }}
          />
          <Readouts
            rows={[
              ["Frequency", `${r3(f)} Hz`],
              [L && C ? "Resonance" : "Corner frequency", `${r3(f0)} Hz`],
              ["Current (per volt)", `${r3(st.I * 1000)} mA`],
              ["Phase of current", `${r2(st.phase)}° ${st.phase > 1 ? "(leads)" : st.phase < -1 ? "(lags)" : "(in step)"}`],
              ...(C ? ([["Voltage across C", `${r3(st.VC)} V`]] as [string, string][]) : []),
            ]}
          />
        </>
      }
      side={
        <>
          <Slider label="Freq." value={fFrac} min={0} max={1} step={0.005} onChange={setFFrac} format={() => `${r3(f)} Hz`} />
          <Slider label="R" value={R} min={1} max={200} step={1} unit="Ω" onChange={setR} />
          <label className="small">
            <input type="checkbox" checked={useL} onChange={(e) => setUseL(e.target.checked)} /> Inductor
          </label>
          {useL && <Slider label="L" value={logL} min={-3} max={0} step={0.05} onChange={setLogL} format={(x) => `${r3(10 ** x * 1000)} mH`} />}
          <label className="small">
            <input type="checkbox" checked={useC} onChange={(e) => setUseC(e.target.checked)} /> Capacitor
          </label>
          {useC && <Slider label="C" value={logC} min={-7} max={-3} step={0.05} onChange={setLogC} format={(x) => `${r3(10 ** x * 1e6)} µF`} />}
          <div className="muted small">A series circuit driven by a 1 V sine wave. With both L and C, the current peaks at resonance; a smaller R makes the peak taller and narrower.</div>
        </>
      }
    />
  );
}

// ---------------------------------------------------------------------------
// Drafting views

const SIZE = 4;

function Blocks() {
  const [part, setPart] = useState<views.Part>([
    [2, 1, 1, 0],
    [2, 1, 0, 0],
    [1, 1, 0, 0],
    [0, 0, 0, 0],
  ]);
  const bump = (x: number, y: number, d: number) => setPart((p) => p.map((col, i) => col.map((h, j) => (i === x && j === y ? (h + d + 4) % 4 : h))));
  const empty = part.every((c) => c.every((h) => h === 0));
  return (
    <Layout
      main={
        <>
          {empty ? (
            <div className="chart-placeholder muted small">Click a square on the right to stack a block.</div>
          ) : (
            <div className="row pg-views">
              <figure>
                <Iso part={part} size={220} label="Your part in 3D" />
                <figcaption className="tiny muted">3D view</figcaption>
              </figure>
              {(["top", "front", "right"] as const).map((v) => (
                <figure key={v}>
                  <ViewDrawing img={views.project(part, v)} label={`${v} view`} />
                  <figcaption className="tiny muted">{v === "right" ? "Right side" : v[0]!.toUpperCase() + v.slice(1)}</figcaption>
                </figure>
              ))}
            </div>
          )}
          <div className="muted small">Each square is a column of cubes, seen from above with the front at the bottom. Stack blocks, then predict each view before you look.</div>
        </>
      }
      side={
        <>
          <div className="label">Heights (click to add, right-click to remove)</div>
          <div className="pg-blocks" role="grid" aria-label="Block heights, front row at the bottom">
            {Array.from({ length: SIZE }, (_, row) => SIZE - 1 - row).map((y) => (
              <div key={y} role="row" className="pg-blocks-row">
                {Array.from({ length: SIZE }, (_, x) => (
                  <button
                    key={x}
                    role="gridcell"
                    className={`pg-block h${part[x]![y]}`}
                    aria-label={`Column ${x + 1}, row ${y + 1}: height ${part[x]![y]}`}
                    onClick={() => bump(x, y, 1)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      bump(x, y, -1);
                    }}
                  >
                    {part[x]![y] || ""}
                  </button>
                ))}
              </div>
            ))}
          </div>
          <div className="tiny muted">Front</div>
          <button className="link" onClick={() => setPart(Array.from({ length: SIZE }, () => Array(SIZE).fill(0)))}>
            Clear
          </button>
        </>
      }
    />
  );
}
