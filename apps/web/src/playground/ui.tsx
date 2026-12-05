import type { ReactNode } from "react";

/** A labelled range slider with its value and unit, for free-play controls. */
export function Slider({ label, value, min, max, step, unit = "", onChange, format }: { label: ReactNode; value: number; min: number; max: number; step: number; unit?: string; onChange: (v: number) => void; format?: (v: number) => string }) {
  return (
    <label className="slider pg-slider">
      <span className="pg-slider-name">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="slider-value">
        {format ? format(value) : value} {unit}
      </span>
    </label>
  );
}

/** A row of segmented buttons that picks one of several modes. */
export function Segments<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented fit pg-tabs" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} aria-pressed={o.id === value} className={o.id === value ? "seg on" : "seg"} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Small key/value readouts under a sandbox. */
export function Readouts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="pg-readouts">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt className="muted small">{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export const r2 = (v: number) => (Number.isFinite(v) ? String(Math.round(v * 100) / 100) : "–");
export const r3 = (v: number) => (Number.isFinite(v) ? Number(v.toPrecision(3)).toString() : "–");
