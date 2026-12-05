import type { CrossSection, Manifold, ManifoldToplevel } from "manifold-3d";

/**
 * A parametric part, the way CAD tools store one: an ordered feature tree.
 * Each feature makes a solid (a primitive, or a sketch profile that is
 * extruded or revolved), places it, optionally patterns it, and then adds it
 * to, cuts it from, or intersects it with everything above it. Units are mm,
 * Z is up and the print bed is the plane z = 0.
 *
 * The data here is plain JSON so a challenge can carry a reference part and
 * a student's work can be saved. Solid geometry comes from Manifold, which
 * always returns a watertight (manifold) mesh: exactly what a slicer needs.
 */

export type Vec2 = [number, number];
export type Vec3 = [number, number, number];

export type Profile =
  /** Rectangle with a corner at the sketch origin, optional rounded corners. */
  | { kind: "rect"; w: number; h: number; r?: number }
  /** Circle centred on the sketch origin. */
  | { kind: "circle"; d: number }
  /** Closed polygon through the given points, in order. */
  | { kind: "polygon"; pts: Vec2[] };

/** Which plane a sketch is drawn on. XY extrudes up (+Z), XZ toward +Y, YZ toward +X. */
export type Plane = "XY" | "XZ" | "YZ";

export type Shape =
  /** Corner at the origin. */
  | { kind: "box"; size: Vec3 }
  /** Base centred on the origin, rising along +Z. d2 makes a cone. */
  | { kind: "cylinder"; d: number; h: number; d2?: number }
  | { kind: "sphere"; d: number }
  | { kind: "extrude"; plane: Plane; profile: Profile; h: number }
  /** Profile drawn as (radius, height) and spun around the Z axis. */
  | { kind: "revolve"; profile: Profile; deg: number }
  /** An imported mesh, looked up by key. */
  | { kind: "mesh"; ref: string };

export type Op = "add" | "cut" | "intersect";

export type Pattern =
  | { kind: "grid"; nx: number; ny: number; dx: number; dy: number }
  /** n copies spaced evenly around a vertical axis through (cx, cy). */
  | { kind: "circular"; n: number; cx: number; cy: number };

export interface Feature {
  id: string;
  name: string;
  op: Op;
  shape: Shape;
  /** Rotation in degrees about X, then Y, then Z, applied before moving. */
  rot: Vec3;
  /** Where the shape's origin goes. */
  at: Vec3;
  pattern?: Pattern;
  /** Suppressed features are kept in the tree but skipped, as in CAD. */
  off?: boolean;
}

export interface Model {
  features: Feature[];
}

/** A raw triangle mesh: xyz per vertex, three vertex indices per triangle. */
export interface RawMesh {
  pos: Float32Array;
  tri: Uint32Array;
}

/** Segments per full circle. High enough that holes print round and volumes are within 0.1%. */
export const SEGMENTS = 96;

export type Wasm = ManifoldToplevel;

const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const pos = (x: unknown) => isNum(x) && x > 0;

/** Why a shape can't be built, in words a student can act on, or undefined if it's fine. */
export function shapeProblem(s: Shape): string | undefined {
  switch (s.kind) {
    case "box":
      return s.size.every(pos) ? undefined : "every box side must be more than 0";
    case "cylinder":
      if (!pos(s.d) || !pos(s.h)) return "diameter and height must be more than 0";
      return s.d2 === undefined || (isNum(s.d2) && s.d2 >= 0) ? undefined : "top diameter can't be negative";
    case "sphere":
      return pos(s.d) ? undefined : "diameter must be more than 0";
    case "extrude":
      return pos(s.h) ? profileProblem(s.profile) : "extrude distance must be more than 0";
    case "revolve":
      if (!pos(s.deg) || s.deg > 360) return "angle must be between 0 and 360°";
      if (s.profile.kind === "polygon" && s.profile.pts.some((p) => p[0] < -1e-9)) return "a revolve profile can't cross the axis: keep every radius (first number) at 0 or more";
      if (s.profile.kind === "circle") return "a revolve profile must sit to one side of the axis; draw it as a rectangle or polygon";
      return profileProblem(s.profile);
    case "mesh":
      return undefined;
  }
}

function profileProblem(p: Profile): string | undefined {
  switch (p.kind) {
    case "rect":
      if (!pos(p.w) || !pos(p.h)) return "rectangle width and height must be more than 0";
      return p.r === undefined || (isNum(p.r) && p.r >= 0 && p.r * 2 < Math.min(p.w, p.h)) ? undefined : "corner radius must be less than half the shorter side";
    case "circle":
      return pos(p.d) ? undefined : "circle diameter must be more than 0";
    case "polygon":
      if (p.pts.length < 3) return "a polygon needs at least 3 points";
      if (!p.pts.every((q) => isNum(q[0]) && isNum(q[1]))) return "every point needs two numbers";
      return Math.abs(polygonArea(p.pts)) > 1e-6 ? undefined : "the polygon has no area: are the points all in a line?";
  }
}

export const polygonArea = (pts: Vec2[]) => pts.reduce((a, p, i) => { const q = pts[(i + 1) % pts.length]!; return a + (p[0] * q[1] - q[0] * p[1]) / 2; }, 0);

/** Tracks WASM objects so every intermediate can be freed. */
class Bag {
  items: { delete(): void }[] = [];
  keep<T extends { delete(): void }>(x: T): T {
    this.items.push(x);
    return x;
  }
  free() {
    for (const x of this.items) x.delete();
    this.items = [];
  }
}

function crossSection(w: Wasm, p: Profile, bag: Bag): CrossSection {
  const { CrossSection } = w;
  if (p.kind === "circle") return bag.keep(CrossSection.circle(p.d / 2, SEGMENTS));
  if (p.kind === "polygon") {
    // Accept either winding: CAD users don't think about it.
    const pts = polygonArea(p.pts) < 0 ? [...p.pts].reverse() : p.pts;
    return bag.keep(CrossSection.ofPolygons([pts], "Positive"));
  }
  const r = p.r ?? 0;
  if (r <= 0) return bag.keep(CrossSection.square([p.w, p.h]));
  const core = bag.keep(bag.keep(CrossSection.square([p.w - 2 * r, p.h - 2 * r])).translate([r, r]));
  return bag.keep(core.offset(r, "Round", 2, SEGMENTS));
}

function rawToManifold(w: Wasm, m: RawMesh, bag: Bag): Manifold {
  const mesh = new w.Mesh({ numProp: 3, vertProperties: m.pos, triVerts: m.tri });
  mesh.merge();
  try {
    return bag.keep(new w.Manifold(mesh));
  } catch {
    throw new Error("this mesh isn't a closed solid (it has gaps or loose faces), so it can't be combined. Repair it first, for example with your slicer's repair tool.");
  }
}

function solid(w: Wasm, s: Shape, bag: Bag, meshes: Record<string, RawMesh>): Manifold {
  const { Manifold } = w;
  switch (s.kind) {
    case "box":
      return bag.keep(Manifold.cube(s.size, false));
    case "cylinder":
      return bag.keep(Manifold.cylinder(s.h, s.d / 2, (s.d2 ?? s.d) / 2, SEGMENTS, false));
    case "sphere":
      return bag.keep(Manifold.sphere(s.d / 2, SEGMENTS));
    case "revolve":
      return bag.keep(crossSection(w, s.profile, bag).revolve(SEGMENTS, s.deg));
    case "extrude": {
      const up = bag.keep(crossSection(w, s.profile, bag).extrude(s.h));
      // Sketch (u, v), extrude w. XZ: (u, w, v). YZ: (w, u, v).
      if (s.plane === "XZ") return bag.keep(bag.keep(up.rotate([90, 0, 0])).mirror([0, 1, 0]));
      if (s.plane === "YZ") return bag.keep(up.rotate([90, 0, 90]));
      return up;
    }
    case "mesh": {
      const m = meshes[s.ref];
      if (!m) throw new Error("the imported file isn't loaded any more; import it again");
      return rawToManifold(w, m, bag);
    }
  }
}

function place(w: Wasm, f: Feature, bag: Bag, meshes: Record<string, RawMesh>): Manifold {
  let m = solid(w, f.shape, bag, meshes);
  if (f.rot.some((a) => a !== 0)) m = bag.keep(m.rotate(f.rot));
  if (f.at.some((a) => a !== 0)) m = bag.keep(m.translate(f.at));
  const p = f.pattern;
  if (!p) return m;
  const copies: Manifold[] = [];
  if (p.kind === "grid") {
    const nx = Math.max(1, Math.min(50, Math.round(p.nx)));
    const ny = Math.max(1, Math.min(50, Math.round(p.ny)));
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) copies.push(i === 0 && j === 0 ? m : bag.keep(m.translate([i * p.dx, j * p.dy, 0])));
  } else {
    const n = Math.max(1, Math.min(72, Math.round(p.n)));
    for (let i = 0; i < n; i++) copies.push(i === 0 ? m : bag.keep(bag.keep(bag.keep(m.translate([-p.cx, -p.cy, 0])).rotate([0, 0, (360 * i) / n])).translate([p.cx, p.cy, 0])));
  }
  return copies.length === 1 ? m : bag.keep(w.Manifold.union(copies));
}

export interface Built {
  /** The finished solid, or undefined when nothing has been added yet. Caller deletes it. */
  solid?: Manifold;
  /** Problems by feature id. A broken feature is skipped, the way CAD greys it out. */
  errors: Record<string, string>;
}

/** Run the feature tree. `orient` turns the finished part (degrees, X then Y then Z) and drops it onto the bed. */
export function build(w: Wasm, model: Model, opts: { meshes?: Record<string, RawMesh>; orient?: Vec3 } = {}): Built {
  const bag = new Bag();
  const errors: Record<string, string> = {};
  let acc: Manifold | undefined;
  try {
    for (const f of model.features) {
      if (f.off) continue;
      const problem = shapeProblem(f.shape) ?? (f.at.concat(f.rot).every(isNum) ? undefined : "position and rotation need numbers");
      if (problem) {
        errors[f.id] = problem;
        continue;
      }
      try {
        const m = place(w, f, bag, opts.meshes ?? {});
        if (f.op === "add") acc = acc ? bag.keep(acc.add(m)) : m;
        else if (!acc) errors[f.id] = f.op === "cut" ? "nothing to cut from yet: add a solid above this feature" : "nothing to intersect with yet";
        else acc = bag.keep(f.op === "cut" ? acc.subtract(m) : acc.intersect(m));
      } catch (e) {
        errors[f.id] = e instanceof Error ? e.message : String(e);
      }
    }
    if (!acc || acc.isEmpty()) return { errors };
    let out = acc;
    if (opts.orient && opts.orient.some((a) => a !== 0)) out = bag.keep(out.rotate(opts.orient));
    if (opts.orient) {
      const z = out.boundingBox().min[2];
      if (Math.abs(z) > 1e-9) out = bag.keep(out.translate([0, 0, -z]));
    }
    // Hand back a copy the caller owns, then free every intermediate.
    return { solid: out.translate([0, 0, 0]), errors };
  } finally {
    bag.free();
  }
}

export function toRaw(m: Manifold): RawMesh {
  const mesh = m.getMesh();
  const n = mesh.vertProperties.length / mesh.numProp;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = mesh.vertProperties[i * mesh.numProp + k]!;
  return { pos, tri: new Uint32Array(mesh.triVerts) };
}

export interface PrintStats {
  /** Area of downward faces steeper than the overhang limit that don't sit on the bed (mm²). */
  overhang: number;
  /** Area touching the bed (mm²). */
  bed: number;
  /** 1 = overhang, 2 = on the bed, 0 = fine, per triangle. For colouring the preview. */
  flags: Uint8Array;
}

/**
 * The 45° rule: a face that points down more steeply than `limit` degrees
 * from vertical has nothing under it to print on, so the slicer needs support.
 * Faces lying on the bed are the exception: the bed is the support.
 */
export function printStats(m: RawMesh, limit = 45): PrintStats {
  const { pos, tri } = m;
  let minZ = Infinity;
  for (let i = 2; i < pos.length; i += 3) minZ = Math.min(minZ, pos[i]!);
  const cut = -Math.cos((limit * Math.PI) / 180);
  const flags = new Uint8Array(tri.length / 3);
  let overhang = 0;
  let bed = 0;
  for (let t = 0; t < tri.length / 3; t++) {
    const a = tri[3 * t]! * 3, b = tri[3 * t + 1]! * 3, c = tri[3 * t + 2]! * 3;
    const ux = pos[b]! - pos[a]!, uy = pos[b + 1]! - pos[a + 1]!, uz = pos[b + 2]! - pos[a + 2]!;
    const vx = pos[c]! - pos[a]!, vy = pos[c + 1]! - pos[a + 1]!, vz = pos[c + 2]! - pos[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len === 0) continue;
    const area = len / 2;
    if (nz / len >= cut) continue;
    const onBed = Math.max(pos[a + 2]!, pos[b + 2]!, pos[c + 2]!) - minZ < 1e-3;
    if (onBed) {
      bed += area;
      flags[t] = 2;
    } else {
      overhang += area;
      flags[t] = 1;
    }
  }
  return { overhang, bed, flags };
}

export interface Box3 {
  min: Vec3;
  max: Vec3;
}

export interface Measure {
  volume: number;
  area: number;
  /** Through-holes, topologically: a plate with four holes has genus 4. */
  genus: number;
  bbox: Box3;
  triangles: number;
  overhang: number;
  bed: number;
  /** Volume of (yours XOR reference): material in the wrong place. */
  refDiff?: number;
  refVolume?: number;
  /** Material found inside each keep-out zone (mm³). */
  keepOut?: number[];
  /** Material missing from each must-be-solid zone (mm³). */
  keepIn?: number[];
}

const box = (m: Manifold): Box3 => {
  const b = m.boundingBox();
  return { min: [b.min[0], b.min[1], b.min[2]], max: [b.max[0], b.max[1], b.max[2]] };
};

/** What a challenge wants measured about a student's part. */
export interface Targets {
  reference?: Model;
  keepOut?: Model[];
  keepIn?: Model[];
}

/** Measure a built solid and compare it with a challenge's zones. Frees nothing it didn't make. */
export function measure(w: Wasm, part: Manifold, targets: Targets = {}): Measure {
  const raw = toRaw(part);
  const ps = printStats(raw);
  const out: Measure = {
    volume: part.volume(),
    area: part.surfaceArea(),
    genus: part.genus(),
    bbox: box(part),
    triangles: raw.tri.length / 3,
    overhang: ps.overhang,
    bed: ps.bed,
  };
  const overlap = (zone: Model) => {
    const z = build(w, zone).solid;
    if (!z) return { both: 0, zone: 0 };
    const i = part.intersect(z);
    const r = { both: i.volume(), zone: z.volume() };
    i.delete();
    z.delete();
    return r;
  };
  if (targets.reference) {
    const ref = build(w, targets.reference).solid;
    if (ref) {
      const i = part.intersect(ref);
      out.refVolume = ref.volume();
      out.refDiff = out.volume + out.refVolume - 2 * i.volume();
      i.delete();
      ref.delete();
    }
  }
  if (targets.keepOut) out.keepOut = targets.keepOut.map((z) => overlap(z).both);
  if (targets.keepIn) out.keepIn = targets.keepIn.map((z) => { const o = overlap(z); return o.zone - o.both; });
  return out;
}

let nextId = 0;
export const featureId = () => `f${Date.now().toString(36)}${(nextId++).toString(36)}`;

/** Shorthand for writing reference parts. */
export const feat = (name: string, op: Op, shape: Shape, at: Vec3 = [0, 0, 0], rot: Vec3 = [0, 0, 0], pattern?: Pattern): Feature => ({
  id: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
  name,
  op,
  shape,
  at,
  rot,
  ...(pattern ? { pattern } : {}),
});
