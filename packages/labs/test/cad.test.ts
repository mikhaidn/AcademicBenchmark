import Module from "manifold-3d";
import { beforeAll, describe, expect, it } from "vitest";
import { cad } from "../src/index.ts";
import type { CadInstance, CadResponse, Feature, Model, Vec3, Wasm } from "../src/cad/index.ts";

const { build, measure, feat, cadLab, parseSTL, toSTL, to3MF, crc32, toRaw, printStats } = cad;
let w: Wasm;
beforeAll(async () => {
  w = await Module();
  w.setup();
});

const SEEDS = Array.from({ length: 12 }, (_, i) => i * 7919 + 3);
const byId = (id: string) => cadLab.challenges.find((c) => c.id === id)!;

/** Build the student's model and measure it, exactly as the workbench does. */
function respond(inst: CadInstance, model: Model, orient?: Vec3): CadResponse {
  const b = build(w, model, { orient });
  if (!b.solid) return { model, orient };
  const m = measure(w, b.solid, inst.targets);
  b.solid.delete();
  return { model, orient, measure: m };
}

const move = (f: Feature, by: Vec3): Feature => ({ ...f, at: f.at.map((v, k) => v + by[k]!) as Vec3 });

describe("CAD engine", () => {
  it("builds features in order with cuts, patterns and sketch planes", () => {
    const model: Model = {
      features: [
        feat("Plate", "add", { kind: "box", size: [40, 20, 5] }),
        feat("Holes", "cut", { kind: "cylinder", d: 4, h: 7 }, [5, 5, -1], [0, 0, 0], { kind: "grid", nx: 2, ny: 2, dx: 30, dy: 10 }),
      ],
    };
    const b = build(w, model);
    expect(b.errors).toEqual({});
    expect(b.solid!.genus()).toBe(4);
    const holeArea = 96 / 2 * 4 * Math.sin((2 * Math.PI) / 96); // inscribed 96-gon, r = 2
    expect(b.solid!.volume()).toBeCloseTo(40 * 20 * 5 - 4 * holeArea * 5, 3);
    b.solid!.delete();
    const xz = build(w, { features: [feat("L", "add", { kind: "extrude", plane: "XZ", profile: { kind: "rect", w: 10, h: 30 }, h: 5 })] }).solid!;
    expect(xz.boundingBox()).toEqual({ min: [0, 0, 0], max: [10, 5, 30] });
    xz.delete();
    const yz = build(w, { features: [feat("L", "add", { kind: "extrude", plane: "YZ", profile: { kind: "rect", w: 10, h: 30 }, h: 5 })] }).solid!;
    expect(yz.boundingBox().max.map((v) => Math.round(v * 1e6) / 1e6)).toEqual([5, 10, 30]);
    yz.delete();
  });

  it("reports broken features instead of failing the whole part", () => {
    const b = build(w, { features: [feat("Hole", "cut", { kind: "cylinder", d: 4, h: 2 }), feat("Bad", "add", { kind: "box", size: [0, 1, 1] }), feat("Ok", "add", { kind: "sphere", d: 10 })] });
    expect(Object.keys(b.errors)).toEqual(["hole", "bad"]);
    expect(b.solid!.volume()).toBeGreaterThan(400);
    b.solid!.delete();
  });

  it("finds overhangs with the 45° rule and ignores the face on the bed", () => {
    const cube = w.Manifold.cube([10, 10, 10]);
    expect(printStats(toRaw(cube)).overhang).toBe(0);
    expect(printStats(toRaw(cube)).bed).toBeCloseTo(100);
    cube.delete();
    const t = build(w, { features: [feat("Cap", "add", { kind: "box", size: [30, 30, 4] }, [0, 0, 16]), feat("Stem", "add", { kind: "box", size: [10, 10, 16] }, [10, 10, 0])] }).solid!;
    expect(printStats(toRaw(t)).overhang).toBeCloseTo(900 - 100);
    t.delete();
  });
});

describe("CAD file formats", () => {
  it("round-trips binary STL and welds shared vertices", () => {
    const s = w.Manifold.cylinder(10, 5, 5, 32);
    const raw = toRaw(s);
    const back = parseSTL(toSTL(raw));
    expect(back.tri.length).toBe(raw.tri.length);
    expect(back.pos.length).toBe(raw.pos.length);
    const again = new w.Manifold(new w.Mesh({ numProp: 3, vertProperties: back.pos, triVerts: back.tri }));
    expect(again.volume()).toBeCloseTo(s.volume(), 3);
    again.delete();
    s.delete();
  });

  it("reads ASCII STL", () => {
    const txt = `solid t
facet normal 0 0 1
 outer loop
  vertex 0 0 0
  vertex 1 0 0
  vertex 0 1 0
 endloop
endfacet
endsolid t`;
    const m = parseSTL(new TextEncoder().encode(txt));
    expect(m.tri.length).toBe(3);
    expect(() => parseSTL(new TextEncoder().encode("hello"))).toThrow();
  });

  it("writes a 3MF zip with the model part", () => {
    const s = w.Manifold.cube([5, 5, 5]);
    const z = to3MF(toRaw(s));
    s.delete();
    const dv = new DataView(z.buffer);
    expect(dv.getUint32(0, true)).toBe(0x04034b50);
    const text = new TextDecoder().decode(z);
    expect(text).toContain('unit="millimeter"');
    expect(text).toContain("3D/3dmodel.model");
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });
});

describe("CAD lab challenges", { timeout: 60_000 }, () => {
  for (const id of ["mounting-plate", "revolve-spool", "l-bracket"])
    it(`${id}: the reference passes, a moved or resized hole fails`, () => {
      const c = byId(id);
      for (const s of SEEDS) {
        const inst = c.generate(s);
        expect(JSON.stringify(c.generate(s))).toBe(JSON.stringify(inst));
        const ref = inst.targets.reference!;
        expect(c.check(inst, respond(inst, ref)), `${id} seed ${s}`).toMatchObject({ correct: true });
        expect(c.check(inst, { model: { features: [] } }).unreadable).toBe(true);
        // Same envelope, one feature 2 mm off.
        const f = ref.features;
        const spoiled: Model =
          f.length > 1
            ? { features: [f[0]!, move(f[1]!, [2, 0, 0]), ...f.slice(2)] }
            : { features: [{ ...f[0]!, shape: { ...(f[0]!.shape as any), profile: { kind: "polygon", pts: (f[0]!.shape as any).profile.pts.map((p: number[], i: number) => (i === 0 || i === 7 ? [p[0]! + 1, p[1]] : p)) } } }] };
        const bad = c.check(inst, respond(inst, spoiled));
        expect(bad.correct, `${id} seed ${s} spoiled: ${bad.message}`).toBe(false);
        // Shifted as a whole.
        expect(c.check(inst, respond(inst, { features: f.map((x) => move(x, [0, 0, 1])) })).correct).toBe(false);
        expect(c.hints(inst).length).toBe(3);
      }
    });

  it("pin-clearance: accepts a sliding fit, rejects tight and sloppy holes", () => {
    const c = byId("pin-clearance");
    for (const s of SEEDS) {
      const inst = c.generate(s);
      const bbox = (inst.check as { bbox: { max: Vec3 } }).bbox.max;
      const pin = inst.targets.keepOut![0]!.features[0]!;
      const d = (pin.shape as { d: number }).d - 0.28;
      const part = (hole: number): Model => ({ features: [feat("Block", "add", { kind: "box", size: bbox }), feat("Hole", "cut", { kind: "cylinder", d: hole, h: bbox[2] + 2 }, pin.at)] });
      for (const ok of [0.3, 0.4, 0.6]) expect(c.check(inst, respond(inst, part(d + ok))).correct, `+${ok}`).toBe(true);
      for (const no of [0, 0.2, 0.8]) expect(c.check(inst, respond(inst, part(d + no))).correct, `+${no}`).toBe(false);
    }
  });

  it("printable-box: 2 mm walls pass; thin walls, a cramped pocket or the wrong size fail", () => {
    const c = byId("printable-box");
    for (const s of SEEDS) {
      const inst = c.generate(s);
      const [X, Y, Z] = (inst.check as { bbox: { max: Vec3 } }).bbox.max;
      const tray = (t: number, f: number, size: Vec3 = [X, Y, Z]): Model => ({
        features: [feat("Body", "add", { kind: "box", size }), feat("Pocket", "cut", { kind: "box", size: [size[0] - 2 * t, size[1] - 2 * t, size[2]] }, [t, t, f])],
      });
      expect(c.check(inst, respond(inst, tray(2, 2))).correct).toBe(true);
      expect(c.check(inst, respond(inst, tray(1.2, 1.2))).correct).toBe(true);
      expect(c.check(inst, respond(inst, tray(1, 2))).message).toMatch(/wall/);
      expect(c.check(inst, respond(inst, tray(2, 0.8))).message).toMatch(/floor/);
      expect(c.check(inst, respond(inst, tray(3.5, 2))).message).toMatch(/battery/);
      expect(c.check(inst, respond(inst, tray(2, 4))).message).toMatch(/battery/);
      expect(c.check(inst, respond(inst, tray(2, 2, [X + 1, Y, Z]))).correct).toBe(false);
    }
  });

  it("print-orientation: starts with overhangs and has a support-free orientation", () => {
    const c = byId("print-orientation");
    const turns: Vec3[] = [];
    for (const x of [0, 90, 180, 270]) for (const y of [0, 90, 180, 270]) for (const z of [0, 90]) turns.push([x, y, z]);
    for (const s of SEEDS) {
      const inst = c.generate(s);
      const start = respond(inst, inst.start, inst.startOrient);
      expect(c.check(inst, start).correct, `seed ${s} start`).toBe(false);
      expect(turns.some((t) => c.check(inst, respond(inst, inst.start, t)).correct), `seed ${s}`).toBe(true);
    }
  });
});
