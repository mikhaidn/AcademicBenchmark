import type { Lab } from "../types.ts";
import { sketchChallenges, type SketchScene } from "./sketch.ts";
export * from "./sketch.ts";
import { gridKey, pick, predictChallenge, shuffle, type PredictChallenge, type PredictInstance, type PredictResponse } from "../sim/predict.ts";

/**
 * The drafting lab, a first step toward CAD: reading and making orthographic
 * views of block parts. A part is a heightmap of unit cubes. Views are real
 * orthographic projections with visible edges (an edge wherever the depth
 * seen through neighbouring cells differs), the way a drawing package
 * generates them from a solid model.
 */

/** h[x][y] = column height. x runs left to right, y runs front to back, z is up. */
export type Part = number[][];

export type ViewName = "front" | "top" | "right";

/** Depth image of a view: null = empty, otherwise the distance to the first solid face. */
export type ViewImage = (number | null)[][];

export const dims = (p: Part) => ({ W: p.length, D: p[0]!.length, H: Math.max(1, ...p.flat()) });
const solid = (p: Part, x: number, y: number, z: number) => x >= 0 && y >= 0 && x < p.length && y < p[0]!.length && z >= 0 && z < p[x]![y]!;

/**
 * Project a part. Returned images are indexed [col][row] with row 0 at the
 * bottom of the drawing: front = (x, z), top = (x, y) with the back at the
 * top, right = (y from front, z) as seen from the right-hand side.
 */
export function project(p: Part, view: ViewName): ViewImage {
  const { W, D, H } = dims(p);
  if (view === "top")
    return Array.from({ length: W }, (_, x) => Array.from({ length: D }, (_, y) => (p[x]![y]! > 0 ? H - p[x]![y]! : null)));
  if (view === "front")
    return Array.from({ length: W }, (_, x) =>
      Array.from({ length: H }, (_, z) => {
        for (let y = 0; y < D; y++) if (solid(p, x, y, z)) return y;
        return null;
      }),
    );
  // Seen from +x: the front of the part (y = 0) is on the viewer's left.
  return Array.from({ length: D }, (_, y) =>
    Array.from({ length: H }, (_, z) => {
      for (let x = W - 1; x >= 0; x--) if (solid(p, x, y, z)) return W - 1 - x;
      return null;
    }),
  );
}

/** What a drawing of the view shows: filled cells and which neighbours share a face. */
export function signature(img: ViewImage): string {
  const cols = img.length;
  const rows = img[0]?.length ?? 0;
  let s = `${cols}x${rows}:`;
  for (let c = 0; c < cols; c++)
    for (let r = 0; r < rows; r++) {
      const v = img[c]![r];
      s += v === null ? "." : "#";
      const right = c + 1 < cols ? img[c + 1]![r] : undefined;
      const up = r + 1 < rows ? img[c]![r + 1] : undefined;
      s += v !== null && right !== undefined && right !== null && right !== v ? "|" : "";
      s += v !== null && up !== undefined && up !== null && up !== v ? "-" : "";
    }
  return s;
}

/** Drawings can differ in size; trim empty rows at the top so equal shapes compare equal. */
const viewSig = (p: Part, v: ViewName) => {
  const img = project(p, v);
  // Trim trailing empty rows (top of the drawing).
  let rows = img[0]?.length ?? 0;
  while (rows > 1 && img.every((col) => col[rows - 1] === null)) rows--;
  return signature(img.map((col) => col.slice(0, rows)));
};

export const partSig = (p: Part) => p.map((col) => col.join("")).join("/");

export const rotateCW = (p: Part): Part => {
  // Seen from above, a quarter turn clockwise: new x = old y, new y = W - 1 - old x.
  const { W, D } = dims(p);
  return Array.from({ length: D }, (_, nx) => Array.from({ length: W }, (_, ny) => p[W - 1 - ny]![nx]!));
};
export const mirrorX = (p: Part): Part => [...p].reverse().map((c) => [...c]);

function randomPart(r: () => number, W = 3, D = 3): Part {
  for (;;) {
    const p: Part = Array.from({ length: W }, () => Array.from({ length: D }, () => pick(r, [0, 1, 1, 1, 2, 2, 3])));
    const cells = p.flat();
    const filled = cells.filter((h) => h > 0).length;
    if (filled < W * D - 3 || new Set(cells.filter((h) => h > 0)).size < 2) continue;
    // Every row and column of the footprint used, so the views fill their frames.
    if (p.some((col) => col.every((h) => h === 0))) continue;
    if (Array.from({ length: D }, (_, y) => p.every((col) => col[y] === 0)).some(Boolean)) continue;
    // Connected footprint.
    const seen = new Set<string>();
    const start = (() => {
      for (let x = 0; x < W; x++) for (let y = 0; y < D; y++) if (p[x]![y]! > 0) return [x, y] as const;
      return [0, 0] as const;
    })();
    const stack: (readonly [number, number])[] = [start];
    while (stack.length) {
      const [x, y] = stack.pop()!;
      const k = `${x},${y}`;
      if (seen.has(k) || !(p[x]?.[y] ?? 0)) continue;
      seen.add(k);
      stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    if (seen.size !== filled) continue;
    return p;
  }
}

/** Nudge one column up or down. */
function mutate(r: () => number, p: Part): Part {
  const q = p.map((c) => [...c]);
  const x = Math.floor(r() * q.length);
  const y = Math.floor(r() * q[0]!.length);
  const h = q[x]![y]!;
  q[x]![y] = h === 0 ? 1 : h === 3 ? 2 : h + (r() < 0.5 ? -1 : 1);
  return q;
}

export type ViewsScene =
  | { kind: "views"; mode: "pick-view"; part: Part; asked: ViewName; options: { id: string; view: ViewImage }[]; answer: string }
  | { kind: "views"; mode: "pick-part"; views: Record<ViewName, ViewImage>; part: Part; options: { id: string; part: Part }[]; answer: string }
  | { kind: "views"; mode: "rotate"; part: Part; options: { id: string; part: Part }[]; answer: string }
  | { kind: "views"; mode: "sketch"; part: Part; asked: ViewName; view: ViewImage };

export type ViewsInstance = PredictInstance<ViewsScene>;
type C = PredictChallenge<ViewsScene>;

const LETTERS = ["A", "B", "C", "D"];
const NAMES: Record<ViewName, string> = { front: "front view", top: "top view", right: "right side view" };
const letterOptions = LETTERS.map((id) => ({ id, label: id }));

export const viewsChallenges: C[] = [
  predictChallenge<ViewsScene>({
    id: "pick-view",
    version: 1,
    title: "Which drawing is the view?",
    skills: ["cad.ortho-views"],
    rating: 1250,
    make: (r, seed) => {
      for (;;) {
        const part = randomPart(r);
        const asked = pick(r, ["front", "top", "right"] as const);
        const right = viewSig(part, asked);
        const pool: ViewImage[] = [];
        const sigs = new Set([right]);
        const add = (img: ViewImage, s: string) => {
          if (!sigs.has(s)) {
            sigs.add(s);
            pool.push(img);
          }
        };
        // Classic mistakes first: the view from the other side, and the wrong view.
        add(project(mirrorX(part), asked), viewSig(mirrorX(part), asked));
        for (const v of ["front", "top", "right"] as const) if (v !== asked) add(project(part, v), viewSig(part, v));
        for (let i = 0; i < 30 && pool.length < 6; i++) {
          const m = mutate(r, part);
          add(project(m, asked), viewSig(m, asked));
        }
        if (pool.length < 3) continue;
        const distract = shuffle(r, pool).slice(0, 3);
        const correct = project(part, asked);
        const order = shuffle(r, [correct, ...distract]);
        const answer = LETTERS[order.indexOf(correct)]!;
        const options = order.map((view, i) => ({ id: LETTERS[i]!, view }));
        return {
          seed,
          goal: `Here is a block part (the arrow marks its front). Which drawing is its ${NAMES[asked]}? Lines inside a view are edges where the surface steps nearer or farther.`,
          scene: { kind: "views", mode: "pick-view", part, asked, options, answer },
          questions: [{ id: "pick", kind: "choice", label: NAMES[asked][0]!.toUpperCase() + NAMES[asked].slice(1), prompt: `The ${NAMES[asked]} is…`, options: letterOptions, answer }],
          takeaway: "An orthographic view looks straight along one axis: depth vanishes, so a step toward or away from you shows up only as a line. Check outline first, then where the internal edges fall.",
        };
      }
    },
    hints: (i) => [
      i.scene.mode === "pick-view" && i.scene.asked === "top" ? "From above you see every column's top face. A line appears between neighbouring columns of different heights." : "Start with the outline: how wide and how tall is the silhouette from that side?",
      "Then check internal lines: each one is a place where a face nearer to you meets one farther away.",
      i.scene.mode === "pick-view" && i.scene.asked === "right" && "In the right side view the front of the part is on the left.",
    ],
  }),
  predictChallenge<ViewsScene>({
    id: "pick-part",
    version: 1,
    title: "Build it from three views",
    skills: ["cad.ortho-views", { id: "cad.mental-rotation", weight: 0.25 }],
    rating: 1450,
    make: (r, seed) => {
      for (;;) {
        const part = randomPart(r);
        const sig = (p: Part) => (["front", "top", "right"] as const).map((v) => viewSig(p, v)).join(" ");
        const want = sig(part);
        const pool: Part[] = [];
        const sigs = new Set([want]);
        for (const cand of [mirrorX(part), ...Array.from({ length: 40 }, () => mutate(r, part))]) {
          const s = sig(cand);
          if (!sigs.has(s)) {
            sigs.add(s);
            pool.push(cand);
          }
          if (pool.length >= 3) break;
        }
        if (pool.length < 3) continue;
        const order = shuffle(r, [part, ...pool]);
        const answer = LETTERS[order.indexOf(part)]!;
        return {
          seed,
          goal: "These are the front, top and right side views of a block part. Which part is it?",
          scene: {
            kind: "views",
            mode: "pick-part",
            part,
            views: { front: project(part, "front"), top: project(part, "top"), right: project(part, "right") },
            options: order.map((p, i) => ({ id: LETTERS[i]!, part: p })),
            answer,
          },
          questions: [{ id: "pick", kind: "choice", label: "Matching part", prompt: "The part is…", options: letterOptions, answer }],
          takeaway: "No single view pins down a solid; the three together usually do. Read the top view for the footprint and steps, then the front and side views for heights.",
        };
      }
    },
    hints: () => [
      "Use the top view to find where each column stands and where heights change.",
      "The front view gives the tallest column in each left-to-right position; the side view does the same front to back.",
    ],
  }),
  predictChallenge<ViewsScene>({
    id: "rotate",
    version: 1,
    title: "Turn it a quarter turn",
    skills: ["cad.mental-rotation"],
    rating: 1400,
    make: (r, seed) => {
      for (;;) {
        const part = randomPart(r);
        const cw = rotateCW(part);
        const ccw = rotateCW(rotateCW(cw));
        const half = rotateCW(cw);
        const mirror = mirrorX(cw);
        const all = [cw, ccw, half, mirror, part];
        if (new Set(all.map(partSig)).size < all.length) continue; // needs a part with no symmetry
        const order = shuffle(r, [cw, ccw, half, mirror]);
        const answer = LETTERS[order.indexOf(cw)]!;
        return {
          seed,
          goal: "Turn this part a quarter turn clockwise, as seen from above. Which picture shows the result? (One choice is a mirror image, which no turn can make.)",
          scene: { kind: "views", mode: "rotate", part, options: order.map((p, i) => ({ id: LETTERS[i]!, part: p })), answer },
          questions: [{ id: "pick", kind: "choice", label: "Turned part", prompt: "After a quarter turn clockwise…", options: letterOptions, answer }],
          takeaway: "Pick one distinctive feature, like the tallest column, and follow it around the turn: a quarter turn clockwise moves the front-left corner to the back-left. A mirror image keeps every feature but swaps their handedness.",
        };
      }
    },
    hints: () => [
      "Track one feature, like the tallest column. Where does the front-right corner go after a quarter turn clockwise seen from above?",
      "Front-right goes to front-left, front-left to back-left. Check a second feature to rule out the mirror image.",
    ],
  }),
  predictChallenge<ViewsScene>({
    id: "sketch-view",
    version: 1,
    title: "Sketch the view",
    skills: ["cad.ortho-views", { id: "cad.sketching", weight: 0.5 }],
    rating: 1350,
    make: (r, seed) => {
      for (;;) {
        const part = randomPart(r, pick(r, [3, 4]), 3);
        const asked = pick(r, ["front", "right"] as const);
        const view = project(part, asked);
        const cols = view.length;
        const rows = 3;
        const answer = gridKey(cols, rows, (c, rr) => (view[c]![rr] ?? null) !== null);
        // Skip views that are just a full rectangle: nothing to sketch.
        if (!answer.includes("0")) continue;
        return {
          seed,
          goal: `Sketch the ${NAMES[asked]} of this part: shade every square where you'd see material looking straight at it from the ${asked === "front" ? "front (the arrow)" : "right-hand side"}.`,
          scene: { kind: "views", mode: "sketch", part, asked, view },
          questions: [{ id: "grid", kind: "grid", label: "Your sketch", prompt: `${NAMES[asked][0]!.toUpperCase() + NAMES[asked].slice(1)}, ${cols} squares wide and 3 tall`, cols, rows, answer }],
          takeaway: "A view's outline is the tallest material in each line of sight, wherever it sits along the depth. Short columns hidden behind tall ones vanish from the outline.",
        };
      }
    },
    hints: (i) => [
      i.scene.mode === "sketch" && i.scene.asked === "right" ? "From the right, the front of the part is on your left. Each column of the sketch is one front-to-back row of the part." : "Each column of the sketch is one left-to-right position on the part. How tall is the tallest stack anywhere along it?",
      "Depth doesn't show in the outline: a tall stack at the back still fills its column to the top.",
    ],
  }),
];

export const viewsLab: Lab<PredictInstance<ViewsScene | SketchScene>, PredictResponse> = {
  id: "drafting",
  name: "Drafting lab",
  subject: "engineering",
  reasoning: "experimental",
  bench: "predict",
  summary: "A first step toward CAD: read, match and sketch orthographic views, turn parts in your head, and fully define a constrained sketch.",
  challenges: [...viewsChallenges, ...sketchChallenges] as PredictChallenge<ViewsScene | SketchScene>[],
};
