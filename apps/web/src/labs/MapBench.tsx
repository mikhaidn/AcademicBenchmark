import { map, type MapInstance, type MapResponse } from "@academic-benchmark/labs";
import { useRef, type PointerEvent } from "react";
import type { BenchProps, Workbench } from "./workbench.ts";

const { LAND_PATH, initialMapResponse, formatCoords } = map;

// Equirectangular: x = lon + 180, y = 90 - lat, in a 360 x 180 box, plus a margin for labels.
const M = 14;
const ML = 26; // left margin, room for latitude labels
export const X = (lon: number) => lon + 180 + ML;
export const Y = (lat: number) => 90 - lat + M;
const LATS = [-60, -30, 0, 30, 60];
const LONS = [-150, -120, -90, -60, -30, 0, 30, 60, 90, 120, 150];
const hemi = (v: number, pos: string, neg: string) => (v === 0 ? "0°" : `${Math.abs(v)}°${v > 0 ? pos : neg}`);

export function WorldMap({ children, onPick, label }: { children?: React.ReactNode; onPick?: (lon: number, lat: number) => void; label: string }) {
  const svg = useRef<SVGSVGElement>(null);
  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const m = svg.current?.getScreenCTM();
    if (!m || !onPick) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    const lon = Math.round(p.x - ML - 180);
    const lat = Math.round(90 - (p.y - M));
    if (Math.abs(lon) <= 180 && Math.abs(lat) <= 90) onPick(lon, lat);
  };
  return (
    <svg ref={svg} viewBox={`0 0 ${360 + ML + M} ${180 + 2 * M}`} className={onPick ? "world-map pickable" : "world-map"} role="img"
      aria-label={label}
      onPointerDown={(e) => {
        if (!onPick) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        pick(e);
      }}
      onPointerMove={(e) => e.buttons & 1 && pick(e)}
    >
      <defs>
        <clipPath id="map-box">
          <rect x={ML} y={M} width="360" height="180" />
        </clipPath>
      </defs>
      <rect x={ML} y={M} width="360" height="180" fill="#EEF3FA" />
      <path d={LAND_PATH} clipPath="url(#map-box)" transform={`translate(${ML} ${M})`} fill="#DCD9CF" stroke="#B9B5A8" strokeWidth="0.3" />
      {LATS.map((l) => (
        <line key={`la${l}`} x1={ML} x2={360 + ML} y1={Y(l)} y2={Y(l)} stroke={l === 0 ? "#6E7177" : "#9AA3B2"} strokeWidth={l === 0 ? 0.6 : 0.3} strokeDasharray={l === 0 ? undefined : "2 2"} />
      ))}
      {LONS.map((l) => (
        <line key={`lo${l}`} y1={M} y2={180 + M} x1={X(l)} x2={X(l)} stroke={l === 0 ? "#6E7177" : "#9AA3B2"} strokeWidth={l === 0 ? 0.6 : 0.3} strokeDasharray={l === 0 ? undefined : "2 2"} />
      ))}
      <rect x={ML} y={M} width="360" height="180" fill="none" stroke="#9AA3B2" strokeWidth="0.5" />
      {LATS.map((l) => (
        <text key={`tla${l}`} x={ML - 2} y={Y(l) + 2} className="map-tick" textAnchor="end">
          {hemi(l, "N", "S")}
        </text>
      ))}
      {LONS.filter((l) => l % 60 === 0).map((l) => (
        <text key={`tlo${l}`} x={X(l)} y={180 + M + 9} className="map-tick" textAnchor="middle">
          {hemi(l, "E", "W")}
        </text>
      ))}
      {children}
    </svg>
  );
}

export const Marker = ({ lon, lat, kind }: { lon: number; lat: number; kind: "student" | "answer" | "city" }) =>
  kind === "answer" ? (
    <circle cx={X(lon)} cy={Y(lat)} r="5" fill="none" stroke="#1E7B45" strokeWidth="1.6" />
  ) : (
    <circle cx={X(lon)} cy={Y(lat)} r="3.2" fill={kind === "student" ? "#2F5FB8" : "#C77A1A"} stroke="#fff" strokeWidth="1.2" />
  );

function MapView({ instance, response, onChange, feedback }: BenchProps<MapInstance, MapResponse>) {
  const done = !!feedback;
  if (instance.mode === "plot") {
    const point = "point" in response ? response.point : undefined;
    return (
      <div className="bench">
        <WorldMap label={`World map with latitude and longitude lines. ${instance.goal}`} onPick={done ? undefined : (lon, lat) => onChange({ point: [lon, lat] })}>
          {point && <Marker lon={point[0]} lat={point[1]} kind="student" />}
          {done && <Marker lon={instance.lon} lat={instance.lat} kind="answer" />}
        </WorldMap>
        <div className="legend small muted">
          <span>{point ? `Your point: ${formatCoords(point[1], point[0])}` : "Click the map to place your point, then drag to adjust it."}</span>
          {done && <span>Green ring: {instance.label ?? "target"} at {formatCoords(instance.lat, instance.lon)}</span>}
        </div>
      </div>
    );
  }
  if (instance.mode === "read") {
    const r = "ns" in response ? response : { lat: "", ns: "N" as const, lon: "", ew: "E" as const };
    return (
      <div className="bench">
        <WorldMap label="World map with one marked city">
          <Marker lon={instance.lon} lat={instance.lat} kind="city" />
        </WorldMap>
        <div className="coord-inputs">
          <label className="label" htmlFor="lat">Latitude</label>
          <input id="lat" className="text-input" inputMode="numeric" value={r.lat} disabled={done} onChange={(e) => onChange({ ...r, lat: e.target.value })} placeholder="degrees" />
          <select aria-label="North or south" value={r.ns} disabled={done} onChange={(e) => onChange({ ...r, ns: e.target.value as "N" | "S" })}>
            <option value="N">°N</option>
            <option value="S">°S</option>
          </select>
          <label className="label" htmlFor="lon">Longitude</label>
          <input id="lon" className="text-input" inputMode="numeric" value={r.lon} disabled={done} onChange={(e) => onChange({ ...r, lon: e.target.value })} placeholder="degrees" />
          <select aria-label="East or west" value={r.ew} disabled={done} onChange={(e) => onChange({ ...r, ew: e.target.value as "E" | "W" })}>
            <option value="E">°E</option>
            <option value="W">°W</option>
          </select>
        </div>
      </div>
    );
  }
  const choice = "choice" in response ? response.choice : undefined;
  return (
    <div className="bench">
      <WorldMap label="World map">
        {instance.cities.map((c) => (
          <g key={c.name}>
            <Marker lon={c.lon} lat={c.lat} kind="city" />
            <text x={X(c.lon) + 5} y={Y(c.lat) - 4} className="map-label">
              {c.name}
            </text>
          </g>
        ))}
      </WorldMap>
      <fieldset className="choices" disabled={done}>
        <legend className="sr-only">Cities</legend>
        {instance.cities.map((c, i) => {
          const state = done ? (i === instance.answer ? "right" : i === choice ? "wrong" : "") : choice === i ? "picked" : "";
          return (
            <label key={c.name} className={`choice ${state}`}>
              <input type="radio" name="city" checked={choice === i} onChange={() => onChange({ choice: i as 0 | 1 })} />
              <span className="letter">{String.fromCharCode(65 + i)}</span>
              <span>{c.name}</span>
            </label>
          );
        })}
      </fieldset>
    </div>
  );
}

export const mapBench: Workbench<MapInstance, MapResponse> = {
  initial: initialMapResponse,
  View: MapView,
};
