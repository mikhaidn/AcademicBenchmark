import type { graphing } from "@academic-benchmark/labs";
import { useId, useRef, type KeyboardEvent, type PointerEvent } from "react";

type Viewport = graphing.Viewport;

export interface Curve {
  fn: (x: number) => number;
  kind: "target" | "student" | "base" | "answer";
}

interface Props {
  view: Viewport;
  curves: Curve[];
  points?: [number, number][];
  /** Data points: smaller filled dots, for measurements. */
  dots?: [number, number][];
  /** Axis captions, e.g. "Force (N)". */
  axes?: { x: string; y: string };
  /** A draggable point; onMove gets the raw coordinates, the caller snaps them. */
  handle?: { x: number; y: number; label: string; onMove: (x: number, y: number) => void; stepX: number; stepY: number };
  label: string;
}

const W = 640;
const H = 440;
const STYLE: Record<Curve["kind"], { stroke: string; width: number; dash?: string }> = {
  target: { stroke: "#8A8C91", width: 3, dash: "8 7" },
  base: { stroke: "#45474C", width: 2.5 },
  answer: { stroke: "#1E7B45", width: 3, dash: "8 7" },
  student: { stroke: "#2F5FB8", width: 3 },
};

/** SVG function plot with a unit grid, axes, marked points and an optional drag handle. */
export function Plot({ view, curves, points = [], dots = [], axes, handle, label }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const clip = useId();
  const sx = (x: number) => ((x - view.xMin) / (view.xMax - view.xMin)) * W;
  const sy = (y: number) => H - ((y - view.yMin) / (view.yMax - view.yMin)) * H;
  const step = view.step ?? 1;
  const labelStep = step === 1 && view.xMax - view.xMin > 15 ? 2 : step;

  const path = (fn: (x: number) => number) => {
    const n = 480;
    const span = view.yMax - view.yMin;
    let d = "";
    let pen = false;
    for (let i = 0; i <= n; i++) {
      const x = view.xMin + ((view.xMax - view.xMin) * i) / n;
      const y = fn(x);
      if (!Number.isFinite(y) || y > view.yMax + 3 * span || y < view.yMin - 3 * span) {
        pen = false;
        continue;
      }
      d += `${pen ? "L" : "M"}${sx(x).toFixed(1)},${sy(y).toFixed(1)}`;
      pen = true;
    }
    return d;
  };

  const toWorld = (e: PointerEvent) => {
    const m = svg.current?.getScreenCTM();
    if (!m) return undefined;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [view.xMin + (p.x / W) * (view.xMax - view.xMin), view.yMin + ((H - p.y) / H) * (view.yMax - view.yMin)] as const;
  };
  const drag = (e: PointerEvent<SVGSVGElement>) => {
    if (!handle || !(e.buttons & 1)) return;
    const w = toWorld(e);
    if (w) handle.onMove(w[0], w[1]);
  };
  const key = (e: KeyboardEvent) => {
    if (!handle) return;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-handle.stepX, 0], ArrowRight: [handle.stepX, 0], ArrowUp: [0, handle.stepY], ArrowDown: [0, -handle.stepY] };
    const mv = moves[e.key];
    if (!mv) return;
    e.preventDefault();
    handle.onMove(handle.x + mv[0], handle.y + mv[1]);
  };

  const xs = [];
  for (let x = Math.ceil(view.xMin / step) * step; x <= view.xMax; x += step) xs.push(x);
  const ys = [];
  for (let y = Math.ceil(view.yMin / step) * step; y <= view.yMax; y += step) ys.push(y);
  const major = (v: number) => (v / step) % 5 === 0;

  return (
    <svg
      ref={svg}
      className={handle ? "plot draggable" : "plot"}
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={label}
      onPointerDown={(e) => {
        if (!handle) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag(e);
      }}
      onPointerMove={drag}
    >
      <defs>
        <clipPath id={clip}>
          <rect width={W} height={H} />
        </clipPath>
      </defs>
      <rect width={W} height={H} fill="#fff" />
      {xs.map((x) => (
        <line key={`gx${x}`} x1={sx(x)} x2={sx(x)} y1={0} y2={H} stroke={major(x) ? "#E2E2DE" : "#F0F0ED"} />
      ))}
      {ys.map((y) => (
        <line key={`gy${y}`} y1={sy(y)} y2={sy(y)} x1={0} x2={W} stroke={major(y) ? "#E2E2DE" : "#F0F0ED"} />
      ))}
      <line x1={sx(0)} x2={sx(0)} y1={0} y2={H} stroke="#8A8C91" strokeWidth="1.5" />
      <line y1={sy(0)} y2={sy(0)} x1={0} x2={W} stroke="#8A8C91" strokeWidth="1.5" />
      {xs
        .filter((x) => x !== 0 && Math.round(x / labelStep) * labelStep === x && x > view.xMin && x < view.xMax)
        .map((x) => (
          <text key={`lx${x}`} x={sx(x)} y={sy(0) + 16} className="tick" textAnchor="middle">
            {x}
          </text>
        ))}
      {ys
        .filter((y) => y !== 0 && Math.round(y / labelStep) * labelStep === y && y > view.yMin && y < view.yMax)
        .map((y) => (
          <text key={`ly${y}`} x={sx(0) - 6} y={sy(y) + 4} className="tick" textAnchor="end">
            {y}
          </text>
        ))}
      {axes && (
        <>
          <text x={W - 8} y={sy(0) - 8} className="tick" textAnchor="end">
            {axes.x}
          </text>
          <text x={sx(0) + 8} y={16} className="tick">
            {axes.y}
          </text>
        </>
      )}
      <g clipPath={`url(#${clip})`}>
        {curves.map((c, i) => {
          const s = STYLE[c.kind];
          return <path key={i} d={path(c.fn)} fill="none" stroke={s.stroke} strokeWidth={s.width} strokeDasharray={s.dash} strokeLinecap="round" strokeLinejoin="round" />;
        })}
        {dots.map(([x, y], i) => (
          <circle key={`d${i}`} cx={sx(x)} cy={sy(y)} r={5} fill="#C77A1A" />
        ))}
        {points.map(([x, y], i) => (
          <circle key={i} cx={sx(x)} cy={sy(y)} r={7} fill="#fff" stroke="#C77A1A" strokeWidth="3" />
        ))}
        {handle && (
          <circle
            cx={sx(handle.x)}
            cy={sy(handle.y)}
            r={10}
            className="handle"
            tabIndex={0}
            role="slider"
            aria-label={handle.label}
            aria-valuetext={`(${handle.x}, ${handle.y})`}
            onKeyDown={key}
          />
        )}
      </g>
    </svg>
  );
}
