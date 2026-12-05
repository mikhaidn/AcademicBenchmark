import { cad, type Feature, type Model, type Op, type Pattern, type Plane, type Profile, type Shape, type Vec3 } from "@academic-benchmark/labs";
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { snapMm } from "./handles.ts";

/**
 * A number box that lets you type freely ("-", "3.") and only commits real numbers.
 * Drag its label left or right to scrub the value, like the fields in most CAD tools.
 */
export function Num({ value, onChange, label, disabled, step = 1, min }: { value: number; onChange: (v: number) => void; label: string; disabled?: boolean; step?: number; min?: number }) {
  const [text, setText] = useState(String(value));
  const scrub = useRef<{ x: number; v: number; moved: boolean }>(undefined);
  const onDown = (e: RPointerEvent<HTMLSpanElement>) => {
    if (disabled || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    scrub.current = { x: e.clientX, v: value, moved: false };
  };
  const onMove = (e: RPointerEvent<HTMLSpanElement>) => {
    const s = scrub.current;
    if (!s) return;
    const dx = e.clientX - s.x;
    if (!s.moved && Math.abs(dx) < 3) return;
    s.moved = true;
    // 4 px per step; Shift for tenths of a step.
    const st = e.shiftKey ? step / 10 : step;
    let v = Math.round((s.v + Math.round(dx / 4) * st) / st) * st;
    v = Number(v.toFixed(4));
    if (min !== undefined) v = Math.max(min, v);
    if (v !== value) {
      setText(String(v));
      onChange(v);
    }
  };
  const onUp = (e: RPointerEvent<HTMLSpanElement>) => {
    if (scrub.current?.moved) e.preventDefault();
    scrub.current = undefined;
  };
  useEffect(() => {
    if (Number(text) !== value) setText(String(value));
    // Only resync when the value changes from outside.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <label className="cad-num">
      <span className={disabled ? undefined : "scrub"} title={disabled ? undefined : "Drag left or right to change (Shift for finer steps)"} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onClick={(e) => e.preventDefault()}>
        {label}
      </span>
      <input
        type="number"
        inputMode="decimal"
        step={step}
        min={min}
        value={text}
        disabled={disabled}
        onChange={(e) => {
          setText(e.target.value);
          const v = Number(e.target.value);
          if (e.target.value.trim() !== "" && Number.isFinite(v)) onChange(v);
        }}
      />
    </label>
  );
}

function Vec({ v, onChange, labels, disabled, title }: { v: Vec3; onChange: (v: Vec3) => void; labels: [string, string, string]; disabled?: boolean; title: string }) {
  return (
    <div className="cad-field">
      <div className="cad-field-label">{title}</div>
      <div className="cad-nums">
        {v.map((x, k) => (
          <Num key={k} label={labels[k]!} value={x} disabled={disabled} onChange={(n) => onChange(v.map((y, j) => (j === k ? n : y)) as Vec3)} />
        ))}
      </div>
    </div>
  );
}

const KIND_NAMES: Record<Shape["kind"], string> = { box: "Box", cylinder: "Cylinder", sphere: "Sphere", extrude: "Extrude", revolve: "Revolve", mesh: "Imported mesh" };

/** New features start at sensible sizes so something appears straight away. */
export function newFeature(kind: Exclude<Shape["kind"], "mesh">, n: number, op: Op = "add"): Feature {
  const shapes: Record<typeof kind, Shape> = {
    box: { kind: "box", size: [20, 20, 10] },
    cylinder: { kind: "cylinder", d: 10, h: 10 },
    sphere: { kind: "sphere", d: 20 },
    extrude: { kind: "extrude", plane: "XY", profile: { kind: "rect", w: 30, h: 20 }, h: 10 },
    revolve: { kind: "revolve", profile: { kind: "polygon", pts: [[0, 0], [10, 0], [10, 4], [4, 8], [4, 20], [0, 20]] }, deg: 360 },
  };
  return { id: cad.featureId(), name: `${KIND_NAMES[kind]} ${n}`, op, shape: shapes[kind], at: [0, 0, 0], rot: [0, 0, 0] };
}

/** Points as text, one "x, y" per line: quick to type and to paste. */
const ptsText = (pts: [number, number][]) => pts.map((p) => `${p[0]}, ${p[1]}`).join("\n");
function parsePts(s: string): [number, number][] | undefined {
  const lines = s.split(/\n|;/).map((l) => l.trim()).filter(Boolean);
  const pts = lines.map((l) => l.split(/[,\s]+/).filter(Boolean).map(Number));
  if (pts.some((p) => p.length !== 2 || p.some((x) => !Number.isFinite(x)))) return undefined;
  return pts as [number, number][];
}

type Pt = [number, number];

/**
 * A drawing of the sketch. Drag the dots to reshape it: polygon corners, the
 * rectangle's far corner or the circle's edge. Drag a small midpoint dot to add a
 * corner there; double-click a corner to remove it.
 */
function ProfileSketch({ profile, axis, onChange, disabled }: { profile: Profile; axis?: boolean; onChange?: (p: Profile) => void; disabled?: boolean }) {
  const svg = useRef<SVGSVGElement>(null);
  // The view box stays put while dragging, so the drawing doesn't slide under the pointer.
  const [frozen, setFrozen] = useState<string>();
  const drag = useRef<(p: Pt, fine: boolean) => void>(undefined);
  let pts: Pt[] = [];
  if (profile.kind === "polygon") pts = profile.pts;
  else if (profile.kind === "rect") pts = [[0, 0], [profile.w, 0], [profile.w, profile.h], [0, profile.h]];
  else pts = Array.from({ length: 48 }, (_, i) => [(profile.d / 2) * Math.cos((i / 48) * 2 * Math.PI), (profile.d / 2) * Math.sin((i / 48) * 2 * Math.PI)]);
  if (pts.length < 2 || pts.some((p) => !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) return null;
  const xs = [0, ...pts.map((p) => p[0])];
  const ys = [0, ...pts.map((p) => p[1])];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const span = Math.max(x1 - x0, y1 - y0, 1);
  const pad = span * 0.12;
  const vb = frozen ?? `${x0 - pad} ${-(y1 + pad)} ${x1 - x0 + 2 * pad} ${y1 - y0 + 2 * pad}`;
  const unit = Number(vb.split(" ")[2]) / 1.24;
  const editable = !!onChange && !disabled;
  const r = unit / 26;

  const toSketch = (e: RPointerEvent): Pt | undefined => {
    const m = svg.current?.getScreenCTM();
    if (!m) return undefined;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [p.x, -p.y];
  };
  const begin = (e: RPointerEvent<SVGElement>, set: (p: Pt, fine: boolean) => void) => {
    if (!editable || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    svg.current?.setPointerCapture(e.pointerId);
    setFrozen(vb);
    drag.current = set;
  };
  const snap = (p: Pt, fine: boolean): Pt => [axis ? Math.max(0, snapMm(p[0], fine)) : snapMm(p[0], fine), snapMm(p[1], fine)];
  const grips: { key: string; at: Pt; mid?: boolean; down: (e: RPointerEvent<SVGElement>) => void; dbl?: () => void }[] = [];
  if (profile.kind === "polygon") {
    const P = profile.pts;
    P.forEach((p, i) => {
      grips.push({
        key: `v${i}`,
        at: p,
        down: (e) => begin(e, (q, fine) => onChange!({ kind: "polygon", pts: P.map((o, j) => (j === i ? snap(q, fine) : o)) })),
        dbl: P.length > 3 ? () => onChange!({ kind: "polygon", pts: P.filter((_, j) => j !== i) }) : undefined,
      });
      const n = P[(i + 1) % P.length]!;
      grips.push({
        key: `m${i}`,
        at: [(p[0] + n[0]) / 2, (p[1] + n[1]) / 2],
        mid: true,
        down: (e) => begin(e, (q, fine) => onChange!({ kind: "polygon", pts: [...P.slice(0, i + 1), snap(q, fine), ...P.slice(i + 1)] })),
      });
    });
  } else if (profile.kind === "rect") {
    grips.push({ key: "c", at: [profile.w, profile.h], down: (e) => begin(e, (q, fine) => onChange!({ ...profile, w: Math.max(0.5, snapMm(q[0], fine)), h: Math.max(0.5, snapMm(q[1], fine)) })) });
  } else {
    grips.push({ key: "d", at: [profile.d / 2, 0], down: (e) => begin(e, (q, fine) => onChange!({ ...profile, d: Math.max(0.5, snapMm(2 * Math.hypot(q[0], q[1]), fine)) })) });
  }

  return (
    <svg
      ref={svg}
      className={editable ? "cad-sketch editable" : "cad-sketch"}
      viewBox={vb}
      role="img"
      aria-label={editable ? "Sketch: drag the dots to reshape it" : "Sketch preview"}
      onPointerMove={(e) => {
        const p = drag.current && toSketch(e);
        if (p) drag.current!(p, e.shiftKey);
      }}
      onPointerUp={() => {
        drag.current = undefined;
        setFrozen(undefined);
      }}
    >
      <line x1={x0 - pad} x2={x1 + pad} y1={0} y2={0} stroke="#d33" strokeWidth={span / 150} />
      <line y1={-(y0 - pad)} y2={-(y1 + pad)} x1={0} x2={0} stroke={axis ? "#33d" : "#2a2"} strokeWidth={span / (axis ? 80 : 150)} strokeDasharray={axis ? `${span / 30} ${span / 50}` : undefined} />
      <polygon points={pts.map((p) => `${p[0]},${-p[1]}`).join(" ")} fill="#8aa6d633" stroke="#2f5fb8" strokeWidth={unit / 100} />
      {editable
        ? grips.map((g) =>
            g.mid ? (
              <circle key={g.key} className="mid" cx={g.at[0]} cy={-g.at[1]} r={r * 0.6} fill="#fff" stroke="#2f5fb8" strokeWidth={unit / 160} onPointerDown={g.down} />
            ) : (
              <circle key={g.key} className="vtx" cx={g.at[0]} cy={-g.at[1]} r={r} fill="#e08a1e" stroke="#fff" strokeWidth={unit / 160} onPointerDown={g.down} onDoubleClick={g.dbl}>
                <title>{`${g.at[0]}, ${g.at[1]}`}</title>
              </circle>
            ),
          )
        : profile.kind === "polygon" && pts.map((p, i) => <circle key={i} cx={p[0]} cy={-p[1]} r={span / 70} fill="#2f5fb8" />)}
    </svg>
  );
}

function ProfileEditor({ profile, onChange, disabled, revolve }: { profile: Profile; onChange: (p: Profile) => void; disabled?: boolean; revolve?: boolean }) {
  const [text, setText] = useState(profile.kind === "polygon" ? ptsText(profile.pts) : "");
  const [bad, setBad] = useState(false);
  useEffect(() => {
    if (profile.kind === "polygon" && JSON.stringify(parsePts(text)) !== JSON.stringify(profile.pts)) setText(ptsText(profile.pts));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);
  const kinds: Profile["kind"][] = revolve ? ["rect", "polygon"] : ["rect", "circle", "polygon"];
  return (
    <div className="cad-field">
      <div className="cad-field-label">
        Sketch {revolve ? "(x = radius from the Z axis, y = height)" : ""}
      </div>
      <div className="cad-profile">
        <div className="cad-profile-form">
          <select
            aria-label="Sketch shape"
            disabled={disabled}
            value={profile.kind}
            onChange={(e) => {
              const k = e.target.value as Profile["kind"];
              const next: Profile = k === "rect" ? { kind: "rect", w: 20, h: 10 } : k === "circle" ? { kind: "circle", d: 20 } : { kind: "polygon", pts: profile.kind === "rect" ? [[0, 0], [profile.w, 0], [profile.w, profile.h], [0, profile.h]] : [[0, 0], [20, 0], [0, 15]] };
              if (next.kind === "polygon") setText(ptsText(next.pts));
              onChange(next);
            }}
          >
            {kinds.map((k) => (
              <option key={k} value={k}>
                {k === "rect" ? "Rectangle (corner at origin)" : k === "circle" ? "Circle (centred on origin)" : "Polygon (points)"}
              </option>
            ))}
          </select>
          {profile.kind === "rect" && (
            <div className="cad-nums">
              <Num label="Width" value={profile.w} disabled={disabled} onChange={(w) => onChange({ ...profile, w })} />
              <Num label="Height" value={profile.h} disabled={disabled} onChange={(h) => onChange({ ...profile, h })} />
              {!revolve && <Num label="Corner r" value={profile.r ?? 0} min={0} disabled={disabled} onChange={(r) => onChange({ ...profile, r: r || undefined })} />}
            </div>
          )}
          {profile.kind === "circle" && (
            <div className="cad-nums">
              <Num label="Diameter" value={profile.d} disabled={disabled} onChange={(d) => onChange({ ...profile, d })} />
            </div>
          )}
          {profile.kind === "polygon" && (
            <label className="cad-points">
              <span className="tiny muted">One point per line: x, y. Or drag the corners in the drawing.</span>
              <textarea
                rows={Math.min(10, Math.max(4, profile.pts.length + 1))}
                value={text}
                disabled={disabled}
                spellCheck={false}
                onChange={(e) => {
                  setText(e.target.value);
                  const p = parsePts(e.target.value);
                  setBad(!p);
                  if (p) onChange({ kind: "polygon", pts: p });
                }}
              />
              {bad && <span className="warn tiny">Each line needs two numbers, like 10, 5</span>}
            </label>
          )}
        </div>
        <ProfileSketch profile={profile} axis={revolve} disabled={disabled} onChange={(p) => {
          if (p.kind === "polygon") setText(ptsText(p.pts));
          setBad(false);
          onChange(p);
        }} />
      </div>
    </div>
  );
}

function ShapeEditor({ shape, onChange, disabled }: { shape: Shape; onChange: (s: Shape) => void; disabled?: boolean }) {
  switch (shape.kind) {
    case "box":
      return <Vec title="Size (from the corner)" labels={["X", "Y", "Z"]} v={shape.size} disabled={disabled} onChange={(size) => onChange({ ...shape, size })} />;
    case "cylinder":
      return (
        <div className="cad-field">
          <div className="cad-field-label">Size (base centred on the position, rising along Z)</div>
          <div className="cad-nums">
            <Num label="Diameter" value={shape.d} disabled={disabled} onChange={(d) => onChange({ ...shape, d })} />
            <Num label="Height" value={shape.h} disabled={disabled} onChange={(h) => onChange({ ...shape, h })} />
            <Num label="Top Ø (cone)" value={shape.d2 ?? shape.d} min={0} disabled={disabled} onChange={(d2) => onChange({ ...shape, d2: d2 === shape.d ? undefined : d2 })} />
          </div>
        </div>
      );
    case "sphere":
      return (
        <div className="cad-nums">
          <Num label="Diameter" value={shape.d} disabled={disabled} onChange={(d) => onChange({ ...shape, d })} />
        </div>
      );
    case "extrude":
      return (
        <>
          <div className="cad-nums">
            <label className="cad-num">
              <span>Sketch plane</span>
              <select disabled={disabled} value={shape.plane} onChange={(e) => onChange({ ...shape, plane: e.target.value as Plane })}>
                <option value="XY">XY (top), extrude up +Z</option>
                <option value="XZ">XZ (front), extrude back +Y</option>
                <option value="YZ">YZ (side), extrude +X</option>
              </select>
            </label>
            <Num label="Distance" value={shape.h} disabled={disabled} onChange={(h) => onChange({ ...shape, h })} />
          </div>
          <ProfileEditor profile={shape.profile} disabled={disabled} onChange={(profile) => onChange({ ...shape, profile })} />
        </>
      );
    case "revolve":
      return (
        <>
          <div className="cad-nums">
            <Num label="Angle °" value={shape.deg} disabled={disabled} onChange={(deg) => onChange({ ...shape, deg })} />
          </div>
          <ProfileEditor profile={shape.profile} revolve disabled={disabled} onChange={(profile) => onChange({ ...shape, profile })} />
        </>
      );
    case "mesh":
      return <div className="tiny muted">Imported from a file. Move, turn, pattern or combine it like any other feature.</div>;
  }
}

function PatternEditor({ p, onChange, disabled }: { p?: Pattern; onChange: (p?: Pattern) => void; disabled?: boolean }) {
  return (
    <div className="cad-field">
      <div className="cad-nums">
        <label className="cad-num">
          <span>Pattern</span>
          <select
            disabled={disabled}
            value={p?.kind ?? "none"}
            onChange={(e) => onChange(e.target.value === "grid" ? { kind: "grid", nx: 2, ny: 2, dx: 20, dy: 20 } : e.target.value === "circular" ? { kind: "circular", n: 6, cx: 0, cy: 0 } : undefined)}
          >
            <option value="none">None (one copy)</option>
            <option value="grid">Grid (rows and columns)</option>
            <option value="circular">Circular (around an axis)</option>
          </select>
        </label>
        {p?.kind === "grid" && (
          <>
            <Num label="Copies in X" value={p.nx} min={1} disabled={disabled} onChange={(nx) => onChange({ ...p, nx })} />
            <Num label="Copies in Y" value={p.ny} min={1} disabled={disabled} onChange={(ny) => onChange({ ...p, ny })} />
            <Num label="X spacing" value={p.dx} disabled={disabled} onChange={(dx) => onChange({ ...p, dx })} />
            <Num label="Y spacing" value={p.dy} disabled={disabled} onChange={(dy) => onChange({ ...p, dy })} />
          </>
        )}
        {p?.kind === "circular" && (
          <>
            <Num label="Copies" value={p.n} min={1} disabled={disabled} onChange={(n) => onChange({ ...p, n })} />
            <Num label="Axis X" value={p.cx} disabled={disabled} onChange={(cx) => onChange({ ...p, cx })} />
            <Num label="Axis Y" value={p.cy} disabled={disabled} onChange={(cy) => onChange({ ...p, cy })} />
          </>
        )}
      </div>
    </div>
  );
}

const OPS: { op: Op; label: string }[] = [
  { op: "add", label: "Add" },
  { op: "cut", label: "Cut" },
  { op: "intersect", label: "Intersect" },
];

function FeatureCard({ f, i, n, error, open, setOpen, update, move, remove, disabled }: {
  f: Feature; i: number; n: number; error?: string; open: boolean; setOpen: (o: boolean) => void;
  update: (f: Feature) => void; move: (d: -1 | 1) => void; remove: () => void; disabled?: boolean;
}) {
  return (
    <li className={`cad-feature${f.off ? " off" : ""}${error ? " err" : ""}`}>
      <div className="cad-feature-head">
        <button className="cad-twisty" aria-expanded={open} aria-label={open ? "Collapse" : "Expand"} onClick={() => setOpen(!open)}>
          {open ? "▾" : "▸"}
        </button>
        <span className={`cad-op ${f.op}`}>{f.op === "add" ? "+" : f.op === "cut" ? "−" : "∩"}</span>
        <input className="cad-name" aria-label="Feature name" value={f.name} disabled={disabled} onChange={(e) => update({ ...f, name: e.target.value })} />
        <span className="tiny muted">{KIND_NAMES[f.shape.kind]}</span>
        {!disabled && (
          <span className="cad-feature-tools">
            <button title="Move up" aria-label="Move up" disabled={i === 0} onClick={() => move(-1)}>↑</button>
            <button title="Move down" aria-label="Move down" disabled={i === n - 1} onClick={() => move(1)}>↓</button>
            <button title={f.off ? "Turn back on" : "Suppress (skip without deleting)"} aria-label={f.off ? "Unsuppress" : "Suppress"} aria-pressed={!!f.off} onClick={() => update({ ...f, off: !f.off || undefined })}>
              {f.off ? "◌" : "●"}
            </button>
            <button title="Delete" aria-label="Delete" onClick={remove}>✕</button>
          </span>
        )}
      </div>
      {error && <div className="warn tiny">{error}</div>}
      {open && (
        <div className="cad-feature-body">
          <div className="segmented cad-ops" role="group" aria-label="Boolean operation">
            {OPS.map((o) => (
              <button key={o.op} className={f.op === o.op ? "seg on" : "seg"} aria-pressed={f.op === o.op} disabled={disabled} onClick={() => update({ ...f, op: o.op })}>
                {o.label}
              </button>
            ))}
          </div>
          <ShapeEditor shape={f.shape} disabled={disabled} onChange={(shape) => update({ ...f, shape })} />
          <Vec title="Position (mm)" labels={["X", "Y", "Z"]} v={f.at} disabled={disabled} onChange={(at) => update({ ...f, at })} />
          <Vec title="Rotate (degrees about X, then Y, then Z)" labels={["X°", "Y°", "Z°"]} v={f.rot} disabled={disabled} onChange={(rot) => update({ ...f, rot })} />
          <PatternEditor p={f.pattern} disabled={disabled} onChange={(pattern) => update({ ...f, pattern })} />
        </div>
      )}
    </li>
  );
}

/** The feature tree: the part's recipe, top to bottom, like the history panel in any CAD tool. */
export function FeatureEditor({ model, onChange, errors, disabled, extra, open: openProp, onOpen }: {
  model: Model; onChange: (m: Model) => void; errors: Record<string, string>; disabled?: boolean; extra?: ReactNode;
  /** The expanded feature, when the caller wants to know (it gets the 3D drag grips). */
  open?: string; onOpen?: (id: string | undefined) => void;
}) {
  const [openLocal, setOpenLocal] = useState<string | undefined>(model.features.at(-1)?.id);
  const open = onOpen ? openProp : openLocal;
  const setOpen = onOpen ?? setOpenLocal;
  const set = (features: Feature[]) => onChange({ ...model, features });
  const add = (kind: Exclude<Shape["kind"], "mesh">) => {
    const anySolid = model.features.some((f) => f.op === "add");
    // Holes are the commonest second feature, so cylinders default to Cut once there's a solid.
    const f = newFeature(kind, model.features.length + 1, kind === "cylinder" && anySolid ? "cut" : "add");
    set([...model.features, f]);
    setOpen(f.id);
  };
  return (
    <div className="cad-tree">
      <div className="cad-tree-head">
        <div className="card-title">Feature tree</div>
        <span className="tiny muted">Built top to bottom. Each feature adds to, cuts from or intersects everything above it.</span>
      </div>
      {!disabled && (
        <div className="cad-add" role="group" aria-label="Add feature">
          {(["box", "cylinder", "sphere", "extrude", "revolve"] as const).map((k) => (
            <button key={k} className="cad-chip" onClick={() => add(k)}>
              + {KIND_NAMES[k]}
            </button>
          ))}
          {extra}
        </div>
      )}
      {model.features.length === 0 ? (
        <div className="muted small cad-empty">No features yet. Most parts start with a Box or an Extrude.</div>
      ) : (
        <ol className="cad-features">
          {model.features.map((f, i) => (
            <FeatureCard
              key={f.id}
              f={f}
              i={i}
              n={model.features.length}
              error={errors[f.id]}
              open={open === f.id}
              setOpen={(o) => setOpen(o ? f.id : undefined)}
              disabled={disabled}
              update={(nf) => set(model.features.map((x) => (x.id === f.id ? nf : x)))}
              move={(d) => {
                const fs = [...model.features];
                [fs[i], fs[i + d]] = [fs[i + d]!, fs[i]!];
                set(fs);
              }}
              remove={() => set(model.features.filter((x) => x.id !== f.id))}
            />
          ))}
        </ol>
      )}
    </div>
  );
}
