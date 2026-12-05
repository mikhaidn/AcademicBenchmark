import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import { content } from "../content.ts";

export type PlaygroundGroup = "Code" | "Math" | "Science" | "Engineering" | "Geography";

export interface PlaygroundDef {
  id: string;
  name: string;
  group: PlaygroundGroup;
  /** One sentence on what you can do there. */
  blurb: string;
  /** Labs whose free-play mode this is; their courses link here too. */
  labs: string[];
  /** Courses that link here even without one of those labs. */
  courses: string[];
  Component: LazyExoticComponent<ComponentType<{ onClose: () => void }>>;
}

/**
 * Unrated, open-ended sandboxes. Nothing here touches skill ratings: they're for
 * trying things out, the way the CAD lab's free workshop is.
 */
export const PLAYGROUNDS: PlaygroundDef[] = [
  {
    id: "python",
    name: "Python",
    group: "Code",
    blurb: "Write and run real Python in your browser, with starter programs for every Intro programming unit.",
    labs: [],
    courses: ["programming"],
    Component: lazy(() => import("./python/PythonPlayground.tsx")),
  },
  {
    id: "graphing",
    name: "Graphing calculator",
    group: "Math",
    blurb: "Plot several functions at once, add sliders for a, b and c, and read off values.",
    labs: ["graphing", "waves"],
    courses: ["pre-algebra", "algebra-1", "algebra-2", "precalculus", "calculus-1", "calculus-2"],
    Component: lazy(() => import("./GraphingPlayground.tsx")),
  },
  {
    id: "stats",
    name: "Data and statistics",
    group: "Math",
    blurb: "Type or click in data, then see the histogram, five-number summary, best-fit line and correlation.",
    labs: ["stats"],
    courses: ["quant-data", "statistics"],
    Component: lazy(() => import("./StatsPlayground.tsx")),
  },
  {
    id: "motion",
    name: "Motion and projectiles",
    group: "Science",
    blurb: "Launch projectiles with any speed, angle, height and gravity, with or without air drag, and compare runs.",
    labs: ["motion", "motion-graphs"],
    courses: ["ms-science", "physics", "physics-1"],
    Component: lazy(() => import("./MotionPlayground.tsx")),
  },
  {
    id: "chemistry",
    name: "Chemistry bench",
    group: "Science",
    blurb: "Balance equations, mix reagents to find the limiting one, run titrations, and push reactions toward equilibrium.",
    labs: ["kinetics"],
    courses: ["chemistry", "gen-chem-1", "gen-chem-2"],
    Component: lazy(() => import("./chem/ChemPlayground.tsx")),
  },
  {
    id: "circuits",
    name: "Circuit builder",
    group: "Engineering",
    blurb: "Build series and parallel circuits from bulbs and switches and watch the brightness change as you flip switches.",
    labs: ["circuits"],
    courses: ["physics-2", "circuits"],
    Component: lazy(() => import("./CircuitPlayground.tsx")),
  },
  {
    id: "engineering",
    name: "Engineering bench",
    group: "Engineering",
    blurb: "Load trusses and beams, spin gear trains, run heat flow and heat engines, sweep AC circuits, build blocks for drafting views, and constrain CAD sketches.",
    labs: ["mechanics", "thermo", "drafting"],
    courses: ["intro-engineering", "statics", "thermodynamics", "graphics-cad"],
    Component: lazy(() => import("./engineering/EngineeringPlayground.tsx")),
  },
  {
    id: "cad",
    name: "CAD workshop",
    group: "Engineering",
    blurb: "Model your own parts with sketches, extrudes and cuts, then export STL or 3MF for a 3D printer.",
    labs: ["cad"],
    courses: ["graphics-cad"],
    Component: lazy(() => import("./CadPlayground.tsx")),
  },
  {
    id: "map",
    name: "World map",
    group: "Geography",
    blurb: "Click anywhere for its coordinates, drop pins on cities, and measure great-circle distances.",
    labs: ["map"],
    courses: ["geography"],
    Component: lazy(() => import("./MapPlayground.tsx")),
  },
];

export const playgroundById = new Map(PLAYGROUNDS.map((p) => [p.id, p]));

/** The playground that gives a lab free play, if any. */
export const playgroundForLab = (labId: string) => PLAYGROUNDS.find((p) => p.labs.includes(labId));

/** Playgrounds a course links to: named for it, or the free-play side of a lab it uses. */
export function playgroundsForCourse(courseId: string): PlaygroundDef[] {
  const course = content.courses.find((c) => c.id === courseId);
  const labs = new Set(course?.units.flatMap((u) => u.labs ?? []) ?? []);
  return PLAYGROUNDS.filter((p) => p.courses.includes(courseId) || p.labs.some((l) => labs.has(l)));
}
