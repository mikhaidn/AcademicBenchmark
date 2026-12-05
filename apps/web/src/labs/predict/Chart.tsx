import type { ChartScene } from "@academic-benchmark/labs";
import { useId } from "react";
import { PALETTE } from "./anim.ts";

type Spec = ChartScene["chart"];

const W = 640;
const H = 340;
const L = 56;
const R = 16;
const T = 16;
const B = 44;

function ticks(lo: number, hi: number, target = 6): number[] {
  const span = hi - lo;
  const raw = span / target;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? 10 * p;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

/** A line chart for simulation traces. `sweep` draws it left to right, like the run playing out. */
export function Chart({ chart, label, sweep = true, revealed = true }: { chart: Spec; label: string; sweep?: boolean; revealed?: boolean }) {
  const clip = useId();
  const x0 = chart.xMin ?? 0;
  const sx = (x: number) => L + ((x - x0) / (chart.xMax - x0)) * (W - L - R);
  const sy = (y: number) => H - B - ((y - chart.yMin) / (chart.yMax - chart.yMin)) * (H - T - B);
  const seen = new Set<string>();
  const shown = chart.series.filter((s) => revealed || !s.afterOnly);
  const legend = shown.filter((s) => !seen.has(s.label) && seen.add(s.label));
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="plot">
        <defs>
          <clipPath id={clip}>
            <rect x={L} y={0} width={W - L - R} height={H} className={sweep ? "sweep" : undefined} />
          </clipPath>
        </defs>
        <rect width={W} height={H} fill="#fff" />
        {ticks(x0, chart.xMax).map((x) => (
          <g key={`x${x}`}>
            <line x1={sx(x)} x2={sx(x)} y1={T} y2={H - B} stroke="#F0F0ED" />
            <text x={sx(x)} y={H - B + 16} className="tick" textAnchor="middle">
              {x}
            </text>
          </g>
        ))}
        {ticks(chart.yMin, chart.yMax).map((y) => (
          <g key={`y${y}`}>
            <line x1={L} x2={W - R} y1={sy(y)} y2={sy(y)} stroke="#F0F0ED" />
            <text x={L - 6} y={sy(y) + 4} className="tick" textAnchor="end">
              {y}
            </text>
          </g>
        ))}
        <line x1={L} x2={W - R} y1={sy(chart.yMin)} y2={sy(chart.yMin)} stroke="#8A8C91" />
        <line x1={L} x2={L} y1={T} y2={H - B} stroke="#8A8C91" />
        <defs>
          <marker id={`${clip}-a`} viewBox="0 0 10 10" refX="5" refY="5" markerWidth="9" markerHeight="9" orient="auto">
            <path d="M0 0L10 5L0 10z" fill="#1C1C1E" />
          </marker>
        </defs>
        <text x={(L + W - R) / 2} y={H - 8} className="tick" textAnchor="middle">
          {chart.x}
        </text>
        <text x={14} y={(T + H - B) / 2} className="tick" textAnchor="middle" transform={`rotate(-90 14 ${(T + H - B) / 2})`}>
          {chart.y}
        </text>
        {chart.marks?.map((m) => (
          <g key={m.label}>
            <line x1={L} x2={W - R} y1={sy(m.y)} y2={sy(m.y)} stroke="#45474C" strokeDasharray="3 5" />
            <text x={W - R - 4} y={sy(m.y) - 6} className="tick" textAnchor="end">
              {m.label}
            </text>
          </g>
        ))}
        <g clipPath={`url(#${clip})`}>
          {shown.map((s, i) => (
            <polyline
              key={i}
              fill="none"
              stroke={PALETTE[s.color]}
              strokeWidth={s.dashed ? 2 : 2.5}
              strokeDasharray={s.dashed ? "6 6" : undefined}
              strokeLinejoin="round"
              points={s.pts
                .filter(([x]) => x <= chart.xMax && x >= x0)
                .map(([x, y]) => `${sx(x).toFixed(1)},${sy(Math.max(chart.yMin, Math.min(chart.yMax, y))).toFixed(1)}`)
                .join(" ")}
            />
          ))}
        </g>
        {chart.arrows?.map((a, i) => {
          const px = sx(a.x);
          const py = sy(a.y);
          const dx = sx(a.x + a.dx) - px;
          const dy = sy(a.y + a.dy) - py;
          const n = Math.hypot(dx, dy) || 1;
          return <line key={`a${i}`} x1={px - (dx / n) * 6} y1={py - (dy / n) * 6} x2={px + (dx / n) * 6} y2={py + (dy / n) * 6} stroke="#1C1C1E" strokeWidth="2" markerEnd={`url(#${clip}-a)`} />;
        })}
        {chart.labels?.map((t) => (
          <text key={t.text} x={sx(t.x)} y={sy(t.y)} className="part-label halo" textAnchor="middle">
            {t.text}
          </text>
        ))}
      </svg>
      <figcaption className="legend small muted">
        {legend.map((s) => (
          <span key={s.label}>
            <i className="sw" style={{ borderColor: PALETTE[s.color], borderTopStyle: s.dashed ? "dashed" : "solid" }} /> {s.label}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
