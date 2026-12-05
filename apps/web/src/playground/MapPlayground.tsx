import { map } from "@academic-benchmark/labs";
import { useState } from "react";
import { Marker, WorldMap, X, Y } from "../labs/MapBench.tsx";
import { Readouts } from "./ui.tsx";

const { CITIES, formatCoords } = map;
const R_EARTH = 6371;

interface Pin {
  name: string;
  lat: number;
  lon: number;
}

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** Great-circle distance in km (haversine). */
export function distance(a: Pin, b: Pin) {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * R_EARTH * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Points along the shortest route, split where it crosses the date line. */
function route(a: Pin, b: Pin, n = 64): [number, number][][] {
  const v = (p: Pin) => [Math.cos(rad(p.lat)) * Math.cos(rad(p.lon)), Math.cos(rad(p.lat)) * Math.sin(rad(p.lon)), Math.sin(rad(p.lat))];
  const [p, q] = [v(a), v(b)];
  const w = Math.acos(Math.min(1, Math.max(-1, p[0]! * q[0]! + p[1]! * q[1]! + p[2]! * q[2]!)));
  if (w < 1e-9) return [];
  const segs: [number, number][][] = [[]];
  let prevLon: number | undefined;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const s1 = Math.sin((1 - t) * w) / Math.sin(w);
    const s2 = Math.sin(t * w) / Math.sin(w);
    const x = s1 * p[0]! + s2 * q[0]!;
    const y = s1 * p[1]! + s2 * q[1]!;
    const z = s1 * p[2]! + s2 * q[2]!;
    const lat = deg(Math.atan2(z, Math.hypot(x, y)));
    const lon = deg(Math.atan2(y, x));
    if (prevLon !== undefined && Math.abs(lon - prevLon) > 180) segs.push([]);
    segs[segs.length - 1]!.push([lon, lat]);
    prevLon = lon;
  }
  return segs;
}

/** Bearing from a to b, degrees clockwise from north. */
function bearing(a: Pin, b: Pin) {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}
const compass = (b: number) => ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(b / 45) % 8];

export default function MapPlayground() {
  const [pins, setPins] = useState<Pin[]>([
    { name: "London", lat: 52, lon: 0 },
    { name: "Tokyo", lat: 36, lon: 140 },
  ]);
  const [hover, setHover] = useState<[number, number]>();
  const legs = pins.slice(1).map((b, i) => ({ a: pins[i]!, b, km: distance(pins[i]!, b) }));
  const total = legs.reduce((s, l) => s + l.km, 0);

  return (
    <div className="practice">
      <section className="col-main">
        <div className="card">
          <WorldMap
            label="World map. Click to drop a pin; pins are joined by their shortest routes."
            onPick={(lon, lat) => {
              setHover([lon, lat]);
            }}
          >
            {legs.flatMap((l, i) =>
              route(l.a, l.b).map((seg, k) => <polyline key={`${i}-${k}`} fill="none" stroke="#2F5FB8" strokeWidth="0.9" points={seg.map(([lon, lat]) => `${X(lon)},${Y(lat)}`).join(" ")} />),
            )}
            {pins.map((p, i) => (
              <g key={i}>
                <Marker lon={p.lon} lat={p.lat} kind="city" />
                <text x={X(p.lon) + 5} y={Y(p.lat) - 4} className="map-label">
                  {i + 1}. {p.name}
                </text>
              </g>
            ))}
            {hover && <Marker lon={hover[0]} lat={hover[1]} kind="student" />}
          </WorldMap>
          <div className="row">
            <span className="small">{hover ? `Picked ${formatCoords(hover[1], hover[0])}` : "Click or drag on the map to read coordinates."}</span>
            {hover && (
              <button className="secondary" onClick={() => setPins((p) => [...p, { name: formatCoords(hover[1], hover[0]), lat: hover[1], lon: hover[0] }])}>
                Drop a pin here
              </button>
            )}
          </div>
          {legs.length > 0 && (
            <table className="runs">
              <thead>
                <tr>
                  <th>Leg</th>
                  <th>Distance</th>
                  <th>Head off</th>
                </tr>
              </thead>
              <tbody>
                {legs.map((l, i) => (
                  <tr key={i}>
                    <th scope="row">
                      {l.a.name} → {l.b.name}
                    </th>
                    <td>
                      {Math.round(l.km).toLocaleString()} km
                      <div className="tiny muted">{Math.round(l.km * 0.621371).toLocaleString()} mi</div>
                    </td>
                    <td>
                      {Math.round(bearing(l.a, l.b))}° ({compass(bearing(l.a, l.b))})
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <Readouts
            rows={[
              ["Pins", String(pins.length)],
              ["Total trip", `${Math.round(total).toLocaleString()} km`],
              ["Around the equator", `${Math.round(2 * Math.PI * R_EARTH).toLocaleString()} km`],
            ]}
          />
          <div className="muted small">Blue lines are great-circle routes, the shortest path on a globe. On this flat map they bend, which is why flights to Asia from Europe or North America swing far north.</div>
        </div>
      </section>
      <aside className="col-side">
        <div className="card">
          <div className="card-title">Add a city</div>
          <select
            className="pg-select"
            aria-label="Add a city"
            value=""
            onChange={(e) => {
              const c = CITIES.find((x) => x.name === e.target.value);
              if (c) setPins((p) => [...p, { name: c.name, lat: c.lat, lon: c.lon }]);
            }}
          >
            <option value="">Choose a city…</option>
            {[...CITIES].sort((a, b) => a.name.localeCompare(b.name)).map((c) => (
              <option key={c.name} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
          <div className="pg-pins">
            {pins.map((p, i) => (
              <div key={i} className="between small">
                <span>
                  {i + 1}. {p.name} <span className="muted">{formatCoords(p.lat, p.lon)}</span>
                </span>
                <button className="cb-x" aria-label={`Remove ${p.name}`} onClick={() => setPins((ps) => ps.filter((_, j) => j !== i))}>
                  ×
                </button>
              </div>
            ))}
          </div>
          {pins.length > 0 && (
            <button className="link" onClick={() => setPins([])}>
              Clear pins
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
