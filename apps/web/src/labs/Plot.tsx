import type { graphing } from "@academic-benchmark/labs";
import { useId, useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

type Viewport = graphing.Viewport;

export interface Curve {
  fn: (x: number) => number;
  kind: "target" | "student" | "base" | "answer";
  /** Overrides the stroke colour of the kind (e.g. the playground's several curves). */
  color?: string;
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
  handle?: Handle;
  /** Several draggable points; a drag moves the one nearest the pointer. */
  handles?: Handle[];
  /** Click anywhere to report a point (raw world coordinates). */
  onPick?: (x: number, y: number) => void;
  /** Extra SVG drawn in world coordinates via the given scale functions. */
  overlay?: (sx: (x: number) => number, sy: (y: number) => number) => ReactNode;
  /** Format axis labels (default: the number). */
  xLabel?: (x: number) => string;
  yLabel?: (y: number) => string;
  label: string;
}

export interface Handle {
  x: number;
  y: number;
  label: string;
  onMove: (x: number, y: number) => void;
  stepX: number;
  stepY: number;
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
export function Plot({ view, curves, points = [], dots = [], axes, handle, handles: many, onPick, overlay, xLabel = String, yLabel = String, label }: Props) {
  const handles = many ?? (handle ? [handle] : []);
  const active = useRef(0);
  const svg = useRef<SVGSVGElement>(null);
  const clip = useId();
  const sx = (x: number) => ((x - view.xMin) / (view.xMax - view.xMin)) * W;
  const sy = (y: number) => H - ((y - view.yMin) / (view.yMax - view.yMin)) * H;
  const step = view.step ?? 1;
  const stepY = view.stepY ?? step;
  const labelStep = step === 1 && view.xMax - view.xMin > 15 ? 2 : step;
  const labelStepY = view.stepY ?? labelStep;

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
    const h = handles[active.current];
    if (!h || !(e.buttons & 1)) return;
    const w = toWorld(e);
    if (w) h.onMove(w[0], w[1]);
  };
  const key = (handle: Handle) => (e: KeyboardEvent) => {
    const moves: Record<string, [number, number]> = { ArrowLeft: [-handle.stepX, 0], ArrowRight: [handle.stepX, 0], ArrowUp: [0, handle.stepY], ArrowDown: [0, -handle.stepY] };
    const mv = moves[e.key];
    if (!mv) return;
    e.preventDefault();
    handle.onMove(handle.x + mv[0], handle.y + mv[1]);
  };

  const xs = [];
  for (let x = Math.ceil(view.xMin / step) * step; x <= view.xMax; x += step) xs.push(x);
  const ys = [];
  for (let y = Math.ceil(view.yMin / stepY - 1e-9) * stepY; y <= view.yMax + 1e-9; y += stepY) ys.push(Math.round(y * 1e6) / 1e6);
  const major = (v: number) => (v / step) % 5 === 0;
  // Axes sit at 0 when it's in view, else along the left or bottom edge.
  const ax = view.xMin <= 0 && view.xMax >= 0 ? 0 : view.xMin;
  const ay = view.yMin <= 0 && view.yMax >= 0 ? 0 : view.yMin;
  const majorY = (v: number) => Math.abs(v / stepY) % 5 < 1e-6;

  return (
    <svg
      ref={svg}
      className={handles.length || onPick ? "plot draggable" : "plot"}
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={label}
      onPointerDown={(e) => {
        const w = toWorld(e);
        if (onPick && w) onPick(w[0], w[1]);
        if (!handles.length || !w) return;
        // Grab the nearest handle (in screen distance).
        let best = 0;
        let bestD = Infinity;
        handles.forEach((h, i) => {
          const d = (sx(h.x) - sx(w[0])) ** 2 + (sy(h.y) - sy(w[1])) ** 2;
          if (d < bestD) [best, bestD] = [i, d];
        });
        active.current = best;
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
        <line key={`gy${y}`} y1={sy(y)} y2={sy(y)} x1={0} x2={W} stroke={majorY(y) ? "#E2E2DE" : "#F0F0ED"} />
      ))}
      <line x1={sx(ax)} x2={sx(ax)} y1={0} y2={H} stroke="#8A8C91" strokeWidth="1.5" />
      <line y1={sy(ay)} y2={sy(ay)} x1={0} x2={W} stroke="#8A8C91" strokeWidth="1.5" />
      {xs
        .filter((x) => x !== ax && Math.round(x / labelStep) * labelStep === x && x > view.xMin && x < view.xMax)
        .map((x) => (
          <text key={`lx${x}`} x={sx(x)} y={sy(ay) + 16} className="tick" textAnchor="middle">
            {xLabel(x)}
          </text>
        ))}
      {ys
        .filter((y) => y !== ay && Math.abs(Math.round(y / labelStepY) * labelStepY - y) < 1e-6 && y > view.yMin && y < view.yMax)
        .map((y) => (
          <text key={`ly${y}`} x={ax === 0 ? sx(ax) - 6 : sx(ax) + 6} y={sy(y) + 4} className="tick" textAnchor={ax === 0 ? "end" : "start"}>
            {yLabel(y)}
          </text>
        ))}
      {axes && (
        <>
          <text x={W - 8} y={sy(ay) - 8} className="tick" textAnchor="end">
            {axes.x}
          </text>
          <text x={sx(ax) + 8} y={16} className="tick">
            {axes.y}
          </text>
        </>
      )}
      <g clipPath={`url(#${clip})`}>
        {curves.map((c, i) => {
          const s = STYLE[c.kind];
          return <path key={i} d={path(c.fn)} fill="none" stroke={c.color ?? s.stroke} strokeWidth={s.width} strokeDasharray={s.dash} strokeLinecap="round" strokeLinejoin="round" />;
        })}
        {dots.map(([x, y], i) => (
          <circle key={`d${i}`} cx={sx(x)} cy={sy(y)} r={5} fill="#C77A1A" />
        ))}
        {points.map(([x, y], i) => (
          <circle key={i} cx={sx(x)} cy={sy(y)} r={7} fill="#fff" stroke="#C77A1A" strokeWidth="3" />
        ))}
        {overlay?.(sx, sy)}
        {handles.map((h, i) => (
          <circle
            key={i}
            cx={sx(h.x)}
            cy={sy(h.y)}
            r={10}
            className="handle"
            tabIndex={0}
            role="slider"
            aria-label={h.label}
            aria-valuetext={`(${h.x}, ${h.y})`}
            onKeyDown={key(h)}
          />
        ))}
      </g>
    </svg>
  );
}
