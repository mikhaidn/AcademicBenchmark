import { rng } from "@academic-benchmark/content/browser";
import { pick } from "../sim/predict.ts";
import type { Challenge, Feedback, Lab } from "../types.ts";
import { feat, type Box3, type Measure, type Model, type Targets, type Vec3 } from "./model.ts";
export * from "./model.ts";
export * from "./io.ts";

/**
 * The CAD modeling lab: build real solid parts from a feature tree, check
 * them against a drawing, design them so they print, and export STL or 3MF
 * for a slicer. Geometry is computed in the browser by Manifold; grading
 * compares the student's solid with the challenge's reference or zones,
 * measured by the same code (see `measure`).
 */

export type CadCheck =
  /** Match a drawing: same envelope and holes, and almost no material in the wrong place. */
  | { kind: "match" }
  /** Open design: fit an exact envelope, keep zones clear, keep zones solid. */
  | { kind: "zones"; bbox: Box3; out: string[]; in: string[] }
  /** Turn a finished part so it prints without support. */
  | { kind: "orient" };

export interface CadInstance {
  seed: number;
  goal: string;
  /** The drawing: one line per dimension or requirement. */
  spec: string[];
  /** "orient" locks the feature tree; only the part's orientation can change. */
  mode: "build" | "orient";
  start: Model;
  startOrient?: Vec3;
  targets: Targets;
  check: CadCheck;
  takeaway: string;
}

export interface CadResponse {
  model: Model;
  orient?: Vec3;
  /** Filled in by the workbench from the built solid (see `measure`). */
  measure?: Measure;
}

const EMPTY: Model = { features: [] };
const r1 = (x: number) => Math.round(x * 100) / 100;
const mm = (x: number) => `${r1(x)}`;
const dims = (b: Box3) => [0, 1, 2].map((k) => r1(b.max[k]! - b.min[k]!));
const sameBox = (a: Box3, b: Box3, tol = 0.05) => [0, 1, 2].every((k) => Math.abs(a.min[k]! - b.min[k]!) <= tol && Math.abs(a.max[k]! - b.max[k]!) <= tol);
const boxOf = (size: Vec3): Box3 => ({ min: [0, 0, 0], max: size });

/** Material allowed in the wrong place for a drawing match: faceting differences, not a misplaced hole. */
export const matchTolerance = (refVolume: number) => Math.min(20, Math.max(2, refVolume * 0.001));

function grade(inst: CadInstance, res: CadResponse, refBox?: Box3, refGenus?: number): Feedback {
  const m = res.measure;
  if (inst.mode === "build" && !res.model.features.some((f) => !f.off && f.op === "add")) return { correct: false, unreadable: true, message: "Add a solid feature first: your part is empty." };
  if (!m) return { correct: false, unreadable: true, message: "The part hasn't finished building yet. Try Check again in a moment." };
  const c = inst.check;
  if (c.kind === "orient") {
    if (m.overhang <= 1) return { correct: true, message: `No overhangs: every face is either on the bed or within 45° of vertical, so it prints with no support.` };
    return { correct: false, message: `About ${Math.round(m.overhang)} mm² of overhang (the red faces) would still need support material.` };
  }
  const got = dims(m.bbox);
  if (c.kind === "zones") {
    if (!sameBox(m.bbox, c.bbox)) return { correct: false, message: `Your part spans ${got.join(" × ")} mm from (${m.bbox.min.map(r1).join(", ")}); the spec calls for ${dims(c.bbox).join(" × ")} mm from the origin.` };
    const out = (m.keepOut ?? []).findIndex((v) => v > 1);
    if (out >= 0) return { correct: false, message: `There's material where ${c.out[out]} must go (${Math.round(m.keepOut![out]!)} mm³ in the way).` };
    const inn = (m.keepIn ?? []).findIndex((v) => v > 1);
    if (inn >= 0) return { correct: false, message: `${c.in[inn]![0]!.toUpperCase()}${c.in[inn]!.slice(1)} is too thin or missing (${Math.round(m.keepIn![inn]!)} mm³ short).` };
    return { correct: true, message: "It meets every requirement: right size, room for the parts, and walls thick enough to print strong." };
  }
  if (refBox && !sameBox(m.bbox, refBox)) {
    const off = m.bbox.min.some((v, k) => Math.abs(v - refBox.min[k]!) > 0.05) && dims(m.bbox).every((v, k) => Math.abs(v - dims(refBox)[k]!) <= 0.05);
    return {
      correct: false,
      message: off
        ? `The size is right but it's in the wrong place: it starts at (${m.bbox.min.map(r1).join(", ")}) instead of (${refBox.min.map(r1).join(", ")}).`
        : `Overall your part is ${got.join(" × ")} mm; the drawing calls for ${dims(refBox).join(" × ")} mm.`,
    };
  }
  if (refGenus !== undefined && m.genus !== refGenus) return { correct: false, message: `The drawing has ${refGenus} through-hole${refGenus === 1 ? "" : "s"}; your part has ${m.genus}. A hole only counts if it goes all the way through.` };
  const tol = matchTolerance(m.refVolume ?? m.volume);
  if ((m.refDiff ?? Infinity) > tol) return { correct: false, message: `The envelope matches, but about ${Math.round(m.refDiff!)} mm³ of material is in the wrong place. Check hole sizes and positions against the drawing.` };
  return { correct: true, message: "Your part matches the drawing." };
}

interface CadDef {
  id: string;
  version: number;
  title: string;
  skills: Challenge["skills"];
  rating: number;
  make: (r: () => number, seed: number) => Omit<CadInstance, "seed">;
  /** For "match" challenges: the reference envelope and hole count. */
  ref?: (i: CadInstance) => { box: Box3; genus: number };
  hints: (i: CadInstance) => string[];
}

const cadChallenge = (d: CadDef): Challenge<CadInstance, CadResponse> => ({
  id: d.id,
  version: d.version,
  title: d.title,
  skills: d.skills,
  rating: d.rating,
  generate: (seed) => ({ seed, ...d.make(rng(seed), seed) }),
  check: (i, res) => {
    const ref = d.ref?.(i);
    return grade(i, res, ref?.box, ref?.genus);
  },
  hints: d.hints,
});

const MATCH_TAKEAWAY = "Real CAD parts are built this way: sketch or pick a base shape, then add and cut features in order. The feature tree is the recipe, so changing one number later updates the whole part.";

export const plateChallenge = cadChallenge({
  id: "mounting-plate",
  version: 1,
  title: "Model a mounting plate",
  skills: ["cad.solid-modeling", { id: "cad.sketching", weight: 0.25 }],
  rating: 1400,
  make: (r) => {
    const W = pick(r, [60, 70, 80, 90]);
    const D = pick(r, [40, 50, 60]);
    const T = pick(r, [3, 4, 5]);
    const [hd, screw] = pick(r, [[3.4, "M3"], [4.5, "M4"]] as const);
    const e = pick(r, [5, 6, 8]);
    const bore = pick(r, [0, 12, 16, 20]);
    const features = [
      feat("Plate", "add", { kind: "box", size: [W, D, T] }),
      feat("Screw holes", "cut", { kind: "cylinder", d: hd, h: T + 2 }, [e, e, -1], [0, 0, 0], { kind: "grid", nx: 2, ny: 2, dx: W - 2 * e, dy: D - 2 * e }),
      ...(bore ? [feat("Centre bore", "cut", { kind: "cylinder", d: bore, h: T + 2 }, [W / 2, D / 2, -1])] : []),
    ];
    return {
      goal: "Build this flat mounting plate to the drawing. It lies on the print bed with one corner at the origin.",
      spec: [
        `Plate ${W} × ${D} mm, ${T} mm thick, lying flat with a corner at (0, 0, 0)`,
        `Four Ø${hd} mm through-holes (clearance for ${screw} screws), centres ${e} mm in from each edge`,
        ...(bore ? [`One Ø${bore} mm through-hole in the centre`] : []),
      ],
      mode: "build",
      start: EMPTY,
      targets: { reference: { features } },
      check: { kind: "match" },
      takeaway: MATCH_TAKEAWAY,
    };
  },
  ref: (i) => {
    const s = (i.targets.reference!.features[0]!.shape as { size: Vec3 }).size;
    return { box: boxOf(s), genus: i.targets.reference!.features.length === 3 ? 5 : 4 };
  },
  hints: (i) => {
    const f = i.targets.reference!.features;
    const plate = f[0]!.shape as { size: Vec3 };
    const holes = f[1]!;
    const p = holes.pattern as { dx: number; dy: number };
    return [
      `Start with a Box feature, size ${plate.size.join(" × ")}, at (0, 0, 0).`,
      `Add a Cylinder set to Cut, Ø${(holes.shape as { d: number }).d}. Make it taller than the plate and start it below the bed (z = −1) so it cuts cleanly through: the CAD idea of "through all".`,
      `Don't draw four holes: give the first one at (${holes.at[0]}, ${holes.at[1]}, −1) a grid pattern of 2 × 2 with spacing ${p.dx} by ${p.dy}.`,
    ];
  },
});

export const spoolChallenge = cadChallenge({
  id: "revolve-spool",
  version: 1,
  title: "Revolve a spool",
  skills: ["cad.solid-modeling", { id: "cad.sketching", weight: 0.5 }],
  rating: 1500,
  make: (r) => {
    const F = pick(r, [30, 36, 40]);
    const ft = pick(r, [3, 4]);
    const C = pick(r, [14, 16, 20]);
    const L = pick(r, [12, 16, 20]);
    const B = pick(r, [5, 8]);
    const pts: [number, number][] = [[B / 2, 0], [F / 2, 0], [F / 2, ft], [C / 2, ft], [C / 2, ft + L], [F / 2, ft + L], [F / 2, 2 * ft + L], [B / 2, 2 * ft + L]];
    return {
      goal: "Model this thread spool. Round parts like this are made by revolving a half cross-section around an axis, the way a lathe turns them.",
      spec: [
        `Two flanges, Ø${F} mm and ${ft} mm thick, one at each end`,
        `A core Ø${C} mm, ${L} mm long between the flanges`,
        `A Ø${B} mm bore all the way through`,
        `The axis is the Z axis and the bottom flange sits on the bed (z = 0)`,
      ],
      mode: "build",
      start: EMPTY,
      targets: { reference: { features: [feat("Spool", "add", { kind: "revolve", profile: { kind: "polygon", pts }, deg: 360 })] } },
      check: { kind: "match" },
      takeaway: "Revolve turns a 2D profile into a round part: the profile's x is the radius and y is the height. Starting the profile away from the axis leaves a bore with no extra cut.",
    };
  },
  ref: (i) => {
    const pts = ((i.targets.reference!.features[0]!.shape as { profile: { pts: [number, number][] } }).profile.pts);
    const R = Math.max(...pts.map((p) => p[0]));
    const H = Math.max(...pts.map((p) => p[1]));
    return { box: { min: [-R, -R, 0], max: [R, R, H] }, genus: 1 };
  },
  hints: (i) => {
    const pts = (i.targets.reference!.features[0]!.shape as { profile: { pts: [number, number][] } }).profile.pts;
    return [
      "Add a Revolve feature. Its sketch is half the spool cut down the middle: x is the distance from the axis (the radius), y is the height.",
      `Radii are half the diameters. Walk around the outline starting at the bore: (${pts[0]!.join(", ")}), then (${pts[1]!.join(", ")}), up the flange to (${pts[2]!.join(", ")}), and in to the core.`,
      `All eight points: ${pts.map((p) => `(${p.join(", ")})`).join(" ")}. Revolve 360°.`,
    ];
  },
});

export const bracketChallenge = cadChallenge({
  id: "l-bracket",
  version: 1,
  title: "Sketch and extrude an L-bracket",
  skills: ["cad.solid-modeling", { id: "cad.sketching", weight: 0.5 }, { id: "cad.ortho-views", weight: 0.25 }],
  rating: 1600,
  make: (r) => {
    const a = pick(r, [40, 50, 60]);
    const b = pick(r, [30, 40]);
    const t = pick(r, [4, 5, 6]);
    const w = pick(r, [20, 25, 30]);
    const hd = pick(r, [4.5, 5.5]);
    const pts: [number, number][] = [[0, 0], [a, 0], [a, t], [t, t], [t, b], [0, b]];
    const features = [
      feat("L profile", "add", { kind: "extrude", plane: "XZ", profile: { kind: "polygon", pts }, h: w }),
      feat("Base hole", "cut", { kind: "cylinder", d: hd, h: t + 2 }, [(a + t) / 2, w / 2, -1]),
      feat("Upright hole", "cut", { kind: "cylinder", d: hd, h: t + 2 }, [-1, w / 2, (b + t) / 2], [0, 90, 0]),
    ];
    return {
      goal: "Model this angle bracket. Seen from the front it's an L, so sketch the L on the front (XZ) plane and extrude it back.",
      spec: [
        `Front view: an L with a ${a} mm base along X and a ${b} mm upright along Z, both ${t} mm thick, outer corner at the origin`,
        `${w} mm deep, extruded toward +Y`,
        `A Ø${hd} mm hole straight down through the base, centred on the flat part of the base (x = ${mm((a + t) / 2)}) and on the depth`,
        `A Ø${hd} mm hole through the upright along X, centred on its flat part (z = ${mm((b + t) / 2)}) and on the depth`,
      ],
      mode: "build",
      start: EMPTY,
      targets: { reference: { features } },
      check: { kind: "match" },
      takeaway: "Choosing the sketch plane is the first decision in CAD: draw the view that shows the part's true shape, then extrude. Rotating a feature 90° turns a vertical hole into a horizontal one.",
    };
  },
  ref: (i) => {
    const s = i.targets.reference!.features[0]!.shape as { profile: { pts: [number, number][] }; h: number };
    const a = s.profile.pts[1]![0];
    const b = s.profile.pts[4]![1];
    return { box: boxOf([a, s.h, b]), genus: 2 };
  },
  hints: (i) => {
    const s = i.targets.reference!.features[0]!.shape as { profile: { pts: [number, number][] }; h: number };
    const up = i.targets.reference!.features[2]!;
    return [
      `Add an Extrude feature on the XZ plane. Its sketch x is X and y is Z. Trace the L: ${s.profile.pts.map((p) => `(${p.join(", ")})`).join(" ")}. Extrude ${s.h} mm.`,
      "For the base hole, cut a cylinder that starts below the bed (z = −1) and is 2 mm taller than the base is thick.",
      `A cylinder points up Z. Rotate it 90° about Y to point it along +X, then place it at (${up.at.map(mm).join(", ")}).`,
    ];
  },
});

const PIN_TAKEAWAY = "FDM printers squash plastic outward, so holes print a little small and pegs a little big. Designers add clearance: about 0.1 mm per side for a press fit, 0.2–0.3 mm for a sliding fit, more for a loose one. Then they print a test piece and adjust.";

export const pinFitChallenge = cadChallenge({
  id: "pin-clearance",
  version: 1,
  title: "Design a hole a pin slides into",
  skills: ["cad.print-design", { id: "cad.solid-modeling", weight: 0.5 }],
  rating: 1550,
  make: (r) => {
    const W = pick(r, [20, 24, 30]);
    const D = pick(r, [20, 24, 30]);
    const H = pick(r, [10, 12, 15]);
    const d = pick(r, [5, 6, 8, 10]);
    const c: Vec3 = [W / 2, D / 2, -1];
    return {
      goal: "A steel pin has to slide into a printed block by hand. Holes modelled at exactly the pin's size print too tight, so you choose the clearance.",
      spec: [
        `Block ${W} × ${D} × ${H} mm, corner at the origin`,
        `A vertical through-hole, centred on the block, for a Ø${d} mm pin`,
        "Sliding fit: 0.15 to 0.3 mm of clearance on each side of the pin",
      ],
      mode: "build",
      start: EMPTY,
      targets: {
        keepOut: [{ features: [feat("Pin and min clearance", "add", { kind: "cylinder", d: d + 0.28, h: H + 2 }, c)] }],
        keepIn: [{ features: [feat("Block", "add", { kind: "box", size: [W, D, H] }), feat("Max hole", "cut", { kind: "cylinder", d: d + 0.62, h: H + 2 }, c)] }],
      },
      check: { kind: "zones", bbox: boxOf([W, D, H]), out: ["the pin plus 0.15 mm clearance on each side"], in: [`the block beyond a 0.3 mm gap (a hole wider than Ø${r1(d + 0.6)})`] },
      takeaway: PIN_TAKEAWAY,
    };
  },
  hints: (i) => {
    const pin = i.targets.keepOut![0]!.features[0]!;
    const d = r1((pin.shape as { d: number }).d - 0.28);
    return [
      "Clearance per side adds twice to the diameter: 0.2 mm on each side makes the hole 0.4 mm wider than the pin.",
      `The hole diameter must be between Ø${r1(d + 0.3)} and Ø${r1(d + 0.6)} mm.`,
      `Box, then a cut cylinder Ø${r1(d + 0.4)} at (${pin.at.map(mm).join(", ")}), tall enough to go right through.`,
    ];
  },
});

export const enclosureChallenge = cadChallenge({
  id: "printable-box",
  version: 1,
  title: "Design a box with printable walls",
  skills: ["cad.print-design", { id: "cad.solid-modeling", weight: 0.5 }],
  rating: 1650,
  make: (r) => {
    const L = pick(r, [40, 50, 60]);
    const Wd = pick(r, [25, 30, 35]);
    const H = pick(r, [15, 20]);
    const X = L + 7, Y = Wd + 7, Z = H + 3;
    const wall = 1.2;
    const slab = (name: string, at: Vec3, size: Vec3) => feat(name, "add", { kind: "box", size }, at);
    return {
      goal: "Design an open-top tray that holds a battery pack. You pick the wall and floor thickness; the outside size is fixed.",
      spec: [
        `Outside exactly ${X} × ${Y} × ${Z} mm, corner at the origin, open at the top`,
        `It must hold a ${L} × ${Wd} × ${H} mm battery pack with at least 0.5 mm of clearance on every side, and the pack can't stick out of the top`,
        `Walls and floor at least ${wall} mm thick: 3 lines from a 0.4 mm nozzle, the usual minimum for a sturdy print`,
      ],
      mode: "build",
      start: EMPTY,
      targets: {
        keepOut: [{ features: [slab("Pack and clearance", [(X - L - 1) / 2, (Y - Wd - 1) / 2, Z - H], [L + 1, Wd + 1, H + 1])] }],
        keepIn: [
          { features: [slab("Left", [0, 0, 0], [wall, Y, Z]), slab("Right", [X - wall, 0, 0], [wall, Y, Z]), slab("Front", [0, 0, 0], [X, wall, Z]), slab("Back", [0, Y - wall, 0], [X, wall, Z])] },
          { features: [slab("Floor", [0, 0, 0], [X, Y, wall])] },
        ],
      },
      check: { kind: "zones", bbox: boxOf([X, Y, Z]), out: ["the battery pack and its clearance"], in: [`a wall (each must be at least ${wall} mm)`, `the floor (at least ${wall} mm)`] },
      takeaway: "Thin walls print weak or not at all. Pick wall thickness as a whole number of nozzle widths (0.4 mm each), floors as a whole number of layers, and always leave clearance for whatever goes inside.",
    };
  },
  hints: (i) => {
    const b = (i.check as { bbox: Box3 }).bbox.max;
    return [
      "Make the outside as a box, then cut a smaller box out of it, starting at the wall thickness in from each side and the floor thickness up.",
      "The outside is 7 mm bigger than the pack each way and the pack needs 1 mm of that, so walls can be 1.2 to 3 mm thick. The outside is 3 mm taller than the pack, so the floor can be 1.2 to 3 mm.",
      `Try 2 mm walls and a 2 mm floor: cut a box ${b[0] - 4} × ${b[1] - 4} × ${b[2]} at (2, 2, 2).`,
    ];
  },
});

type OrientPart = { name: string; model: Model; bad: Vec3[] };

function orientPart(r: () => number): OrientPart {
  const kind = pick(r, ["mushroom", "cup", "bracket"] as const);
  if (kind === "mushroom") {
    const c = pick(r, [24, 30]);
    const s = pick(r, [8, 10]);
    return {
      name: "a knob: a wide cap on a narrow stem",
      model: { features: [feat("Cap", "add", { kind: "cylinder", d: c, h: 4 }), feat("Stem", "add", { kind: "cylinder", d: s, h: 16 }, [0, 0, 4])] },
      bad: [[180, 0, 0], [90, 0, 0], [0, 90, 0]],
    };
  }
  if (kind === "cup") {
    const w = pick(r, [30, 40]);
    return {
      name: "an open-top cup",
      model: { features: [feat("Body", "add", { kind: "box", size: [w, w, 20] }), feat("Pocket", "cut", { kind: "box", size: [w - 4, w - 4, 20] }, [2, 2, 2])] },
      bad: [[180, 0, 0], [90, 0, 0], [0, 270, 0]],
    };
  }
  const a = 40, b = 30, t = 5, w = 20;
  return {
    name: "an L-bracket with a hole through its upright",
    model: {
      features: [
        feat("L profile", "add", { kind: "extrude", plane: "XZ", profile: { kind: "polygon", pts: [[0, 0], [a, 0], [a, t], [t, t], [t, b], [0, b]] }, h: w }),
        feat("Upright hole", "cut", { kind: "cylinder", d: 6, h: t + 2 }, [-1, w / 2, (b + t) / 2], [0, 90, 0]),
      ],
    },
    bad: [[0, 0, 0], [180, 0, 0], [0, 90, 0]],
  };
}

export const orientChallenge = cadChallenge({
  id: "print-orientation",
  version: 1,
  title: "Orient a part to print without supports",
  skills: ["cad.print-design", { id: "cad.mental-rotation", weight: 0.25 }],
  rating: 1450,
  make: (r) => {
    const p = orientPart(r);
    return {
      goal: `This is ${p.name}. As placed, the slicer would need support material under the red faces. Turn it so it prints with none.`,
      spec: [
        "A printer builds up layer by layer, so every layer needs something under it",
        "Faces tilted more than 45° from vertical and facing down are overhangs (red); the bed supports the bottom face (blue)",
        "Turn the part in 90° steps; it drops onto the bed automatically",
      ],
      mode: "orient",
      start: p.model,
      startOrient: pick(r, p.bad),
      targets: {},
      check: { kind: "orient" },
      takeaway: "Orientation is a design decision. Put the largest flat face on the bed, point holes up and down, and avoid ceilings. If no orientation works, add 45° chamfers or split the part.",
    };
  },
  hints: () => [
    "Look for the largest flat face. Can it go down on the bed?",
    "A horizontal round hole always has an overhanging top. Turn the part so the hole points straight up.",
    "A wide part on a narrow stem prints best with the wide part on the bed.",
  ],
});

export const cadLab: Lab<CadInstance, CadResponse> = {
  id: "cad",
  name: "CAD modeling lab",
  subject: "engineering",
  reasoning: "experimental",
  bench: "cad",
  summary: "Build real 3D parts from features (extrude, revolve, cut, pattern), match drawings, design for 3D printing, and export STL or 3MF for your slicer. Open the workshop to model freely.",
  challenges: [plateChallenge, spoolChallenge, bracketChallenge, orientChallenge, pinFitChallenge, enclosureChallenge],
};
