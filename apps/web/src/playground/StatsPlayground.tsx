import { stats } from "@academic-benchmark/labs";
import { useMemo, useState } from "react";
import { Plot } from "../labs/Plot.tsx";
import { Readouts, r2, r3, Segments, Slider } from "./ui.tsx";

type Mode = "one" | "two";

const SAMPLE_ONE = "62 71 58 90 77 85 69 73 66 81 94 55 70 78 88 64 72 79 83 68";
const SAMPLE_TWO: [number, number][] = [
  [1, 2.1], [2, 2.9], [3, 4.2], [4, 4.8], [5, 6.1], [6, 6.8], [7, 8.3], [8, 8.7],
];

const parseNums = (s: string) =>
  s
    .split(/[\s,;]+/)
    .filter((t) => t !== "")
    .map(Number)
    .filter(Number.isFinite);

export default function StatsPlayground() {
  const [mode, setMode] = useState<Mode>("one");
  return (
    <div className="bench">
      <Segments label="Data kind" value={mode} onChange={setMode} options={[{ id: "one", label: "One variable" }, { id: "two", label: "Two variables (scatter)" }]} />
      {mode === "one" ? <OneVar /> : <TwoVar />}
    </div>
  );
}

function OneVar() {
  const [text, setText] = useState(SAMPLE_ONE);
  const xs = useMemo(() => parseNums(text), [text]);
  const lo0 = xs.length ? Math.min(...xs) : 0;
  const hi0 = xs.length ? Math.max(...xs) : 10;
  const [width, setWidth] = useState(5);
  const lo = Math.floor(lo0 / width) * width;
  const n = Math.max(1, Math.floor((hi0 - lo) / width) + 1);
  const counts = xs.length ? stats.binCounts(xs, lo, width, n) : [];
  const mean = xs.reduce((s, x) => s + x, 0) / (xs.length || 1);
  const sd = Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, xs.length - 1));
  const five = xs.length ? stats.fiveNumber(xs) : undefined;
  const maxC = Math.max(1, ...counts);
  const W = 640;
  const H = 260;
  const L = 40;
  const B = 70;
  const hi = lo + n * width;
  const sx = (x: number) => L + ((x - lo) / (hi - lo || 1)) * (W - L - 16);
  const sy = (c: number) => H - B - (c / maxC) * (H - B - 16);

  return (
    <div className="practice">
      <section className="col-main">
        <div className="card">
          <svg className="plot" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Histogram and box plot of your data">
            <rect width={W} height={H} fill="#fff" />
            {counts.map((c, i) => (
              <rect key={i} x={sx(lo + i * width) + 1} width={Math.max(0, sx(lo + width) - sx(lo) - 2)} y={sy(c)} height={sy(0) - sy(c)} fill="#2F5FB8" opacity={0.8} />
            ))}
            {counts.map((c, i) =>
              c ? (
                <text key={`t${i}`} x={sx(lo + (i + 0.5) * width)} y={sy(c) - 4} className="tick" textAnchor="middle">
                  {c}
                </text>
              ) : null,
            )}
            <line x1={L} x2={W - 16} y1={sy(0)} y2={sy(0)} stroke="#8A8C91" />
            {Array.from({ length: n + 1 }, (_, i) => lo + i * width)
              .filter((_, i) => n <= 16 || i % 2 === 0)
              .map((x) => (
                <text key={x} x={sx(x)} y={sy(0) + 14} className="tick" textAnchor="middle">
                  {r2(x)}
                </text>
              ))}
            {five && (
              <g>
                <line x1={sx(five[0])} x2={sx(five[1])} y1={H - 26} y2={H - 26} stroke="#45474C" strokeWidth="1.5" />
                <line x1={sx(five[3])} x2={sx(five[4])} y1={H - 26} y2={H - 26} stroke="#45474C" strokeWidth="1.5" />
                <rect x={sx(five[1])} width={sx(five[3]) - sx(five[1])} y={H - 38} height={24} fill="#EEF2FA" stroke="#45474C" strokeWidth="1.5" />
                <line x1={sx(five[2])} x2={sx(five[2])} y1={H - 38} y2={H - 14} stroke="#C77A1A" strokeWidth="2.5" />
                {[0, 4].map((k) => (
                  <line key={k} x1={sx(five[k]!)} x2={sx(five[k]!)} y1={H - 32} y2={H - 20} stroke="#45474C" strokeWidth="1.5" />
                ))}
                <line x1={sx(mean)} x2={sx(mean)} y1={16} y2={sy(0)} stroke="#1E7B45" strokeDasharray="4 4" strokeWidth="1.5" />
                <text x={sx(mean) + 4} y={26} className="tick">
                  mean
                </text>
              </g>
            )}
          </svg>
          <Slider label="Bin width" value={width} min={1} max={20} step={1} onChange={setWidth} />
          <Readouts
            rows={[
              ["Count", String(xs.length)],
              ["Mean", r2(mean)],
              ["Standard deviation", r2(sd)],
              ["Min · Q1 · Median · Q3 · Max", five ? five.map(r2).join(" · ") : "–"],
              ["IQR", five ? r2(five[3] - five[1]) : "–"],
            ]}
          />
        </div>
      </section>
      <aside className="col-side">
        <div className="card">
          <label className="card-title" htmlFor="st-data">
            Your data
          </label>
          <div className="muted small">Numbers separated by spaces, commas or new lines. Paste a column from a spreadsheet.</div>
          <textarea id="st-data" className="py-stdin" rows={8} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="row">
            <button className="link" onClick={() => setText(SAMPLE_ONE)}>
              Sample: test scores
            </button>
            <button className="link" onClick={() => setText(`${text} ${Math.round(hi0 * 2)}`)}>
              Add an outlier
            </button>
          </div>
          <div className="muted small">Watch which numbers move when you add an outlier: the mean and standard deviation jump, the median and IQR barely change.</div>
        </div>
      </aside>
    </div>
  );
}

function TwoVar() {
  const [pts, setPts] = useState<[number, number][]>(SAMPLE_TWO);
  const view = { xMin: 0, xMax: 10, yMin: 0, yMax: 10 };
  const fit = pts.length >= 2 ? stats.leastSquares(pts) : undefined;
  const r = pts.length >= 3 ? stats.correlation(pts) : NaN;
  const pick = (x: number, y: number) => {
    const p: [number, number] = [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
    // Clicking near an existing point removes it; anywhere else adds one.
    const near = pts.findIndex(([a, b]) => Math.hypot(a - p[0], b - p[1]) < 0.3);
    setPts(near >= 0 ? pts.filter((_, i) => i !== near) : [...pts, p]);
  };
  return (
    <div className="practice">
      <section className="col-main">
        <div className="card">
          <Plot view={view} curves={fit ? [{ kind: "answer", fn: (x) => fit.m * x + fit.b }] : []} dots={pts} onPick={pick} label="Scatter plot: click to add a point, click a point to remove it" />
          <div className="legend small muted">
            <span><i className="sw dot" /> Your points (click to add, click one to remove)</span>
            <span><i className="sw answer" /> Least-squares line</span>
          </div>
          <Readouts
            rows={[
              ["Points", String(pts.length)],
              ["Best-fit line", fit ? `y = ${r3(fit.m)}x ${fit.b < 0 ? "−" : "+"} ${r3(Math.abs(fit.b))}` : "needs 2 points"],
              ["Correlation r", r3(r)],
              ["Reads as", Number.isFinite(r) ? stats.labelFor(r) : "–"],
              ["r²", r3(r * r)],
            ]}
          />
        </div>
      </section>
      <aside className="col-side">
        <div className="card">
          <div className="card-title">Try this</div>
          <div className="muted small">Add one point far from the line and watch r drop. Then make a perfect line, and a cloud with no pattern.</div>
          <div className="row">
            <button className="link" onClick={() => setPts(SAMPLE_TWO)}>
              Sample data
            </button>
            <button className="link" onClick={() => setPts([])}>
              Clear
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
