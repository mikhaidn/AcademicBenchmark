import type { Feature, Plane, Shape, Vec3 } from "@academic-benchmark/labs";
import { Euler, Matrix4, Vector3 } from "three";

/**
 * A grip drawn in the 3D view for the feature being edited. Dragging it changes
 * one dimension (sliding along `dir`) or moves the feature across the bed (no `dir`).
 * The number boxes in the feature tree stay the exact way in; these are the quick way.
 */
export interface Handle3D {
  id: string;
  label: string;
  /** Current value, for the readout while hovering or dragging. */
  value: string;
  /** World position of the grip. */
  at: Vec3;
  /** World direction it slides along (unit length). Without one it moves in the XY plane. */
  dir?: Vec3;
  color: string;
  /** Called when a drag starts. The returned function gets the drag distance in mm: along `dir`, or [dx, dy] across the bed. */
  start: () => (d: [number, number], fine: boolean) => void;
}

/** Whole millimetres, or tenths with Shift held. */
export const snapMm = (v: number, fine: boolean) => (fine ? Math.round(v * 10) / 10 : Math.round(v));
const fmt = (v: number) => `${Math.round(v * 10) / 10} mm`;
const MIN = 0.5;

/** Sketch (u, v) and extrude distance w to the feature's own X, Y, Z (matches cad.build). */
function planeMap(p: Plane): (u: number, v: number, w: number) => Vec3 {
  if (p === "XZ") return (u, v, w) => [u, w, v];
  if (p === "YZ") return (u, v, w) => [w, u, v];
  return (u, v, w) => [u, v, w];
}

interface Grip {
  key: string;
  label: string;
  pos: Vec3;
  dir: Vec3;
  value: number;
  /** How much the value grows per mm of drag (2 for a diameter dragged at its edge). */
  rate?: number;
  set: (s: Shape, v: number) => Shape;
}

function grips(s: Shape): Grip[] {
  switch (s.kind) {
    case "box": {
      const [x, y, z] = s.size;
      const at = (k: 0 | 1 | 2) => (sh: Shape, v: number) => (sh.kind === "box" ? { ...sh, size: sh.size.map((a, j) => (j === k ? v : a)) as Vec3 } : sh);
      return [
        { key: "sx", label: "Size X", pos: [x, y / 2, z / 2], dir: [1, 0, 0], value: x, set: at(0) },
        { key: "sy", label: "Size Y", pos: [x / 2, y, z / 2], dir: [0, 1, 0], value: y, set: at(1) },
        { key: "sz", label: "Size Z", pos: [x / 2, y / 2, z], dir: [0, 0, 1], value: z, set: at(2) },
      ];
    }
    case "cylinder":
      return [
        { key: "d", label: "Diameter", pos: [s.d / 2, 0, s.h / 2], dir: [1, 0, 0], value: s.d, rate: 2, set: (sh, d) => (sh.kind === "cylinder" ? { ...sh, d } : sh) },
        { key: "h", label: "Height", pos: [0, 0, s.h], dir: [0, 0, 1], value: s.h, set: (sh, h) => (sh.kind === "cylinder" ? { ...sh, h } : sh) },
      ];
    case "sphere":
      return [{ key: "d", label: "Diameter", pos: [s.d / 2, 0, 0], dir: [1, 0, 0], value: s.d, rate: 2, set: (sh, d) => (sh.kind === "sphere" ? { ...sh, d } : sh) }];
    case "extrude": {
      const P = planeMap(s.plane);
      const H = s.h;
      const pr = s.profile;
      const c: [number, number] =
        pr.kind === "rect" ? [pr.w / 2, pr.h / 2] : pr.kind === "circle" ? [0, 0] : [pr.pts.reduce((a, p) => a + p[0], 0) / pr.pts.length, pr.pts.reduce((a, p) => a + p[1], 0) / pr.pts.length];
      const out: Grip[] = [{ key: "h", label: "Distance", pos: P(c[0], c[1], H), dir: P(0, 0, 1), value: H, set: (sh, h) => (sh.kind === "extrude" ? { ...sh, h } : sh) }];
      if (pr.kind === "rect") {
        out.push(
          { key: "w", label: "Sketch width", pos: P(pr.w, pr.h / 2, H / 2), dir: P(1, 0, 0), value: pr.w, set: (sh, w) => (sh.kind === "extrude" && sh.profile.kind === "rect" ? { ...sh, profile: { ...sh.profile, w } } : sh) },
          { key: "ph", label: "Sketch height", pos: P(pr.w / 2, pr.h, H / 2), dir: P(0, 1, 0), value: pr.h, set: (sh, h) => (sh.kind === "extrude" && sh.profile.kind === "rect" ? { ...sh, profile: { ...sh.profile, h } } : sh) },
        );
      } else if (pr.kind === "circle") {
        out.push({ key: "d", label: "Sketch diameter", pos: P(pr.d / 2, 0, H / 2), dir: P(1, 0, 0), value: pr.d, rate: 2, set: (sh, d) => (sh.kind === "extrude" && sh.profile.kind === "circle" ? { ...sh, profile: { ...sh.profile, d } } : sh) });
      }
      return out;
    }
    case "revolve": {
      const pr = s.profile;
      if (pr.kind !== "rect") return [];
      // Sketch x is the radius (along X at angle 0), sketch y is height (Z).
      return [
        { key: "w", label: "Radius", pos: [pr.w, 0, pr.h / 2], dir: [1, 0, 0], value: pr.w, set: (sh, w) => (sh.kind === "revolve" && sh.profile.kind === "rect" ? { ...sh, profile: { ...sh.profile, w } } : sh) },
        { key: "ph", label: "Height", pos: [pr.w / 2, 0, pr.h], dir: [0, 0, 1], value: pr.h, set: (sh, h) => (sh.kind === "revolve" && sh.profile.kind === "rect" ? { ...sh, profile: { ...sh.profile, h } } : sh) },
      ];
    }
    case "mesh":
      return [];
  }
}

/** Grips for one feature, placed where cad.build puts its first copy (rotate about X, Y, Z, then move). */
export function featureHandles(f: Feature, update: (f: Feature) => void): Handle3D[] {
  if (f.off) return [];
  const d = Math.PI / 180;
  const R = new Matrix4().makeRotationFromEuler(new Euler(f.rot[0] * d, f.rot[1] * d, f.rot[2] * d, "ZYX"));
  const T = new Vector3(...f.at);
  const world = (p: Vec3): Vec3 => new Vector3(...p).applyMatrix4(R).add(T).toArray() as Vec3;
  const turn = (v: Vec3): Vec3 => new Vector3(...v).applyMatrix4(R).normalize().toArray() as Vec3;

  const out: Handle3D[] = grips(f.shape).map((g) => ({
    id: `${f.id}:${g.key}`,
    label: g.label,
    value: fmt(g.value),
    at: world(g.pos),
    dir: turn(g.dir),
    color: "#e08a1e",
    start: () => {
      const v0 = g.value;
      return ([dist], fine) => update({ ...f, shape: g.set(f.shape, Math.max(MIN, snapMm(v0 + (g.rate ?? 1) * dist, fine))) });
    },
  }));
  out.push({
    id: `${f.id}:move`,
    label: "Position",
    value: `${f.at[0]}, ${f.at[1]} mm`,
    at: [...f.at],
    color: "#2f5fb8",
    start: () => {
      const [x0, y0] = f.at;
      return ([dx, dy], fine) => update({ ...f, at: [snapMm(x0 + dx, fine), snapMm(y0 + dy, fine), f.at[2]] });
    },
  });
  return out;
}
