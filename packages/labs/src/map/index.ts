import { rng } from "@academic-benchmark/content/browser";
import type { Challenge, Feedback, Lab } from "../types.ts";

export { LAND_PATH } from "./land.ts";

/**
 * The map lab: plot and read latitude and longitude on a world map. The map
 * is a plain equirectangular grid (x = longitude, y = latitude), so a point's
 * position on screen is exactly its coordinates and grading is distance in
 * degrees. Nothing is revealed until Check.
 */

export interface City {
  name: string;
  lat: number;
  lon: number;
}

/** Well-known cities, coordinates rounded to the nearest degree. */
export const CITIES: City[] = [
  { name: "Cairo", lat: 30, lon: 31 },
  { name: "London", lat: 52, lon: 0 },
  { name: "Paris", lat: 49, lon: 2 },
  { name: "Madrid", lat: 40, lon: -4 },
  { name: "Istanbul", lat: 41, lon: 29 },
  { name: "Moscow", lat: 56, lon: 38 },
  { name: "Reykjavik", lat: 64, lon: -22 },
  { name: "Lagos", lat: 6, lon: 3 },
  { name: "Nairobi", lat: -1, lon: 37 },
  { name: "Cape Town", lat: -34, lon: 18 },
  { name: "Mumbai", lat: 19, lon: 73 },
  { name: "Delhi", lat: 29, lon: 77 },
  { name: "Bangkok", lat: 14, lon: 100 },
  { name: "Singapore", lat: 1, lon: 104 },
  { name: "Jakarta", lat: -6, lon: 107 },
  { name: "Beijing", lat: 40, lon: 116 },
  { name: "Tokyo", lat: 36, lon: 140 },
  { name: "Sydney", lat: -34, lon: 151 },
  { name: "Auckland", lat: -37, lon: 175 },
  { name: "Honolulu", lat: 21, lon: -158 },
  { name: "Anchorage", lat: 61, lon: -150 },
  { name: "Los Angeles", lat: 34, lon: -118 },
  { name: "Mexico City", lat: 19, lon: -99 },
  { name: "Toronto", lat: 44, lon: -79 },
  { name: "New York", lat: 41, lon: -74 },
  { name: "Bogotá", lat: 5, lon: -74 },
  { name: "Lima", lat: -12, lon: -77 },
  { name: "Santiago", lat: -33, lon: -71 },
  { name: "Buenos Aires", lat: -35, lon: -58 },
  { name: "Rio de Janeiro", lat: -23, lon: -43 },
];

/** "30°N, 31°E" */
export function formatCoords(lat: number, lon: number): string {
  const ns = lat > 0 ? "N" : lat < 0 ? "S" : "";
  const ew = lon > 0 ? "E" : lon < 0 ? "W" : "";
  return `${Math.abs(lat)}°${ns}, ${Math.abs(lon)}°${ew}`;
}

/** Longitude difference, the short way round. */
export const lonGap = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

export type MapInstance = {
  seed: number;
  goal: string;
} & (
  | { mode: "plot"; lat: number; lon: number; tol: number; label?: string }
  | { mode: "read"; lat: number; lon: number; tol: number }
  | { mode: "compare"; cities: [City, City]; ask: "north" | "south" | "east" | "west"; answer: 0 | 1 }
);

export type MapResponse = { point?: [number, number] } | { lat: string; ns: "N" | "S"; lon: string; ew: "E" | "W" } | { choice?: 0 | 1 };

const describeMiss = (dLat: number, dLon: number) => {
  const parts = [];
  if (Math.abs(dLat) > 0) parts.push(`${Math.abs(dLat)}° too far ${dLat > 0 ? "north" : "south"}`);
  if (Math.abs(dLon) > 0) parts.push(`${Math.abs(dLon)}° too far ${dLon > 0 ? "east" : "west"}`);
  return parts.join(" and ");
};

function checkMap(inst: MapInstance, res: MapResponse): Feedback {
  const where = (lat: number, lon: number) => formatCoords(lat, lon);
  if (inst.mode === "plot") {
    if (!("point" in res) || !res.point) return { correct: false, unreadable: true, message: "Click the map to place your point." };
    const [lon, lat] = res.point;
    const dLat = lat - inst.lat;
    const gap = lonGap(lon, inst.lon);
    const dLon = Math.sign(((lon - inst.lon + 540) % 360) - 180) * gap;
    if (Math.abs(dLat) <= inst.tol && gap <= inst.tol) return { correct: true, message: `You placed it at ${where(lat, lon)}; the target is ${where(inst.lat, inst.lon)}.` };
    return { correct: false, message: `You placed it at ${where(lat, lon)}, ${describeMiss(dLat, dLon)}. The target is ${where(inst.lat, inst.lon)}.` };
  }
  if (inst.mode === "read") {
    if (!("ns" in res)) return { correct: false, unreadable: true, message: "Type both coordinates." };
    const la = Number(res.lat);
    const lo = Number(res.lon);
    if (res.lat.trim() === "" || res.lon.trim() === "" || !Number.isFinite(la) || !Number.isFinite(lo))
      return { correct: false, unreadable: true, message: "Type a number of degrees for both latitude and longitude." };
    const lat = (res.ns === "S" ? -1 : 1) * Math.abs(la);
    const lon = (res.ew === "W" ? -1 : 1) * Math.abs(lo);
    const ok = Math.abs(lat - inst.lat) <= inst.tol && lonGap(lon, inst.lon) <= inst.tol;
    if (ok) return { correct: true, message: `It's at ${where(inst.lat, inst.lon)}; you said ${where(lat, lon)}.` };
    const hemi = Math.sign(lat) !== Math.sign(inst.lat) && inst.lat !== 0 ? " Check north versus south." : Math.sign(lon) !== Math.sign(inst.lon) && inst.lon !== 0 ? " Check east versus west." : "";
    return { correct: false, message: `It's at ${where(inst.lat, inst.lon)}; you said ${where(lat, lon)}.${hemi}` };
  }
  if (!("choice" in res) || res.choice === undefined) return { correct: false, unreadable: true, message: "Pick one of the two cities." };
  const [a, b] = inst.cities;
  const facts = `${a.name} is at ${where(a.lat, a.lon)} and ${b.name} at ${where(b.lat, b.lon)}.`;
  return res.choice === inst.answer
    ? { correct: true, message: `${inst.cities[inst.answer].name} is farther ${inst.ask}. ${facts}` }
    : { correct: false, message: `${inst.cities[inst.answer].name} is farther ${inst.ask}. ${facts}` };
}

const pick = <T>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;

type MapChallenge = Challenge<MapInstance, MapResponse>;

function challenge(c: Omit<MapChallenge, "check" | "generate"> & { make: (r: () => number, seed: number) => MapInstance }): MapChallenge {
  const { make, ...rest } = c;
  return { ...rest, generate: (seed) => make(rng(seed), seed), check: checkMap };
}

export const mapChallenges: MapChallenge[] = [
  challenge({
    id: "plot-coords",
    version: 1,
    title: "Plot the coordinates",
    skills: ["geo.map-skills"],
    rating: 1150,
    make: (r, seed) => {
      const lat = pick(r, [-60, -45, -30, -20, -10, 10, 20, 30, 45, 60]);
      const lon = pick(r, [-150, -120, -90, -60, -45, -30, 30, 45, 60, 90, 120, 150]);
      return { mode: "plot", seed, goal: `Click the map at ${formatCoords(lat, lon)}.`, lat, lon, tol: 3 };
    },
    hints: () => [
      "Latitude is how far north (N) or south (S) of the equator. Longitude is how far east (E) or west (W) of the prime meridian.",
      "Lines are drawn every 30°. Find the latitude line first, then slide along it to the longitude.",
    ],
  }),
  challenge({
    id: "plot-city",
    version: 1,
    title: "Plot the city",
    skills: ["geo.map-skills", { id: "geo.world-capitals", weight: 0.25 }],
    rating: 1300,
    make: (r, seed) => {
      const c = pick(r, CITIES);
      return { mode: "plot", seed, goal: `${c.name} is at about ${formatCoords(c.lat, c.lon)}. Click where it sits on the map.`, lat: c.lat, lon: c.lon, tol: 3, label: c.name };
    },
    hints: (i) => (i.mode === "plot" ? [`${i.lat >= 0 ? "North" : "South"} of the equator and ${i.lon >= 0 ? "east" : "west"} of the prime meridian.`, "Each grid square is 30° by 30°."] : []),
  }),
  challenge({
    id: "read-coords",
    version: 1,
    title: "Read the coordinates",
    skills: ["geo.map-skills"],
    rating: 1350,
    make: (r, seed) => {
      const c = pick(r, CITIES);
      return { mode: "read", seed, goal: "Give the latitude and longitude of the marked city, to the nearest few degrees.", lat: c.lat, lon: c.lon, tol: 3 };
    },
    hints: (i) => (i.mode === "read" ? ["Latitude first (N or S), then longitude (E or W).", `It's ${i.lat >= 0 ? "north" : "south"} of the equator and ${i.lon >= 0 ? "east" : "west"} of the prime meridian.`] : []),
  }),
  challenge({
    id: "compare-cities",
    version: 1,
    title: "Which is farther?",
    skills: ["geo.map-skills", { id: "geo.continents-oceans", weight: 0.25 }],
    rating: 1250,
    make: (r, seed) => {
      for (;;) {
        const a = pick(r, CITIES);
        const b = pick(r, CITIES);
        const ask = pick(r, ["north", "south", "east", "west"] as const);
        const ns = ask === "north" || ask === "south";
        const gap = ns ? Math.abs(a.lat - b.lat) : Math.abs(a.lon - b.lon);
        if (a === b || gap < 8) continue;
        const aWins = ask === "north" ? a.lat > b.lat : ask === "south" ? a.lat < b.lat : ask === "east" ? a.lon > b.lon : a.lon < b.lon;
        return { mode: "compare", seed, goal: `Which city is farther ${ask}? Answer from the map, then check.`, cities: [a, b], ask, answer: aWins ? 0 : 1 };
      }
    },
    hints: (i) =>
      i.mode === "compare"
        ? [i.ask === "north" || i.ask === "south" ? "Compare latitudes: north is positive (N), south is negative (S)." : "Compare longitudes: east is positive (E), west is negative (W), measured from the prime meridian."]
        : [],
  }),
];

export function initialMapResponse(inst: MapInstance): MapResponse {
  if (inst.mode === "plot") return {};
  if (inst.mode === "read") return { lat: "", ns: "N", lon: "", ew: "E" };
  return {};
}

export const mapLab: Lab<MapInstance, MapResponse> = {
  id: "map",
  name: "Map lab",
  subject: "social",
  reasoning: "graphical",
  bench: "map",
  summary: "Plot and read latitude and longitude on a world map.",
  challenges: mapChallenges,
};
