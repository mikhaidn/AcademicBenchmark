import type { RawMesh } from "./model.ts";

/**
 * File formats a slicer (Cura, PrusaSlicer, Bambu Studio, OrcaSlicer…)
 * reads. STL is the lowest common denominator: a bag of triangles with no
 * units (slicers assume mm). 3MF is the modern replacement: a zip holding an
 * XML mesh with shared vertices and explicit millimetre units.
 */

/** Binary STL: 80-byte header, triangle count, then 50 bytes per triangle. */
export function toSTL(m: RawMesh, name = "part"): Uint8Array {
  const n = m.tri.length / 3;
  const buf = new ArrayBuffer(84 + 50 * n);
  const dv = new DataView(buf);
  const header = `AcademicBenchmark CAD lab: ${name}`.slice(0, 80);
  for (let i = 0; i < header.length; i++) dv.setUint8(i, header.charCodeAt(i) & 0x7f);
  dv.setUint32(80, n, true);
  let o = 84;
  for (let t = 0; t < n; t++) {
    const v = [0, 1, 2].map((k) => m.tri[3 * t + k]! * 3);
    const p = v.map((i) => [m.pos[i]!, m.pos[i + 1]!, m.pos[i + 2]!] as const);
    const u = [p[1]![0] - p[0]![0], p[1]![1] - p[0]![1], p[1]![2] - p[0]![2]];
    const w = [p[2]![0] - p[0]![0], p[2]![1] - p[0]![1], p[2]![2] - p[0]![2]];
    const nx = u[1]! * w[2]! - u[2]! * w[1]!, ny = u[2]! * w[0]! - u[0]! * w[2]!, nz = u[0]! * w[1]! - u[1]! * w[0]!;
    const len = Math.hypot(nx, ny, nz) || 1;
    for (const x of [nx / len, ny / len, nz / len, ...p.flat()]) {
      dv.setFloat32(o, x, true);
      o += 4;
    }
    o += 2; // attribute byte count
  }
  return new Uint8Array(buf);
}

/** Read binary or ASCII STL into an indexed mesh, welding vertices that share a position. */
export function parseSTL(data: Uint8Array): RawMesh {
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const tris: number[] = [];
  const binary = data.byteLength >= 84 && 84 + 50 * dv.getUint32(80, true) === data.byteLength;
  if (binary) {
    const n = dv.getUint32(80, true);
    for (let t = 0; t < n; t++) for (let k = 0; k < 9; k++) tris.push(dv.getFloat32(84 + 50 * t + 12 + 4 * k, true));
  } else {
    const text = new TextDecoder().decode(data);
    if (!/^\s*solid/i.test(text) || !/vertex/i.test(text)) throw new Error("This doesn't look like an STL file.");
    const re = /vertex\s+([-+\d.eE]+)\s+([-+\d.eE]+)\s+([-+\d.eE]+)/g;
    for (let m = re.exec(text); m; m = re.exec(text)) tris.push(Number(m[1]), Number(m[2]), Number(m[3]));
    if (tris.length % 9) throw new Error("The STL file is cut short.");
  }
  if (!tris.length) throw new Error("The STL file has no triangles.");
  if (tris.some((x) => !Number.isFinite(x))) throw new Error("The STL file has broken numbers in it.");
  return weld(new Float32Array(tris));
}

/** Turn a triangle soup (9 floats per triangle) into shared vertices. */
export function weld(soup: Float32Array): RawMesh {
  const key = new Map<string, number>();
  const pos: number[] = [];
  const tri = new Uint32Array(soup.length / 3);
  // Quantise to 1 µm so vertices written with rounding still meet.
  const q = (x: number) => Math.round(x * 1000);
  for (let i = 0; i < soup.length / 3; i++) {
    const x = soup[3 * i]!, y = soup[3 * i + 1]!, z = soup[3 * i + 2]!;
    const k = `${q(x)},${q(y)},${q(z)}`;
    let id = key.get(k);
    if (id === undefined) {
      id = pos.length / 3;
      key.set(k, id);
      pos.push(x, y, z);
    }
    tri[i] = id;
  }
  // Drop triangles that collapsed to a line or point.
  const keep: number[] = [];
  for (let t = 0; t < tri.length / 3; t++) {
    const a = tri[3 * t]!, b = tri[3 * t + 1]!, c = tri[3 * t + 2]!;
    if (a !== b && b !== c && a !== c) keep.push(a, b, c);
  }
  return { pos: new Float32Array(pos), tri: new Uint32Array(keep) };
}

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A zip archive with stored (uncompressed) entries: all 3MF requires. */
export function zip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const crc = crc32(f.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(8, 0, true); // stored
    local.setUint16(10, 0, true);
    local.setUint16(12, 0x21, true); // 1980-01-01
    local.setUint32(14, crc, true);
    local.setUint32(18, f.data.length, true);
    local.setUint32(22, f.data.length, true);
    local.setUint16(26, name.length, true);
    parts.push(new Uint8Array(local.buffer), name, f.data);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    cd.setUint16(6, 20, true);
    cd.setUint16(14, 0x21, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, f.data.length, true);
    cd.setUint32(24, f.data.length, true);
    cd.setUint16(28, name.length, true);
    cd.setUint32(42, offset, true);
    central.push(new Uint8Array(cd.buffer), name);
    offset += 30 + name.length + f.data.length;
  }
  const cdSize = central.reduce((a, b) => a + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
  let o = 0;
  for (const b of all) {
    out.set(b, o);
    o += b.length;
  }
  return out;
}

const esc = (s: string) => s.replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]!);
const num = (x: number) => String(Math.round(x * 1e5) / 1e5);

/** A minimal 3MF package (core spec): one object, millimetres. */
export function to3MF(m: RawMesh, name = "part"): Uint8Array {
  const enc = new TextEncoder();
  const v: string[] = [];
  for (let i = 0; i < m.pos.length; i += 3) v.push(`<vertex x="${num(m.pos[i]!)}" y="${num(m.pos[i + 1]!)}" z="${num(m.pos[i + 2]!)}"/>`);
  const t: string[] = [];
  for (let i = 0; i < m.tri.length; i += 3) t.push(`<triangle v1="${m.tri[i]}" v2="${m.tri[i + 1]}" v3="${m.tri[i + 2]}"/>`);
  const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
<metadata name="Application">AcademicBenchmark CAD lab</metadata>
<resources><object id="1" name="${esc(name)}" type="model"><mesh><vertices>${v.join("")}</vertices><triangles>${t.join("")}</triangles></mesh></object></resources>
<build><item objectid="1"/></build>
</model>`;
  const types = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`;
  return zip([
    { name: "[Content_Types].xml", data: enc.encode(types) },
    { name: "_rels/.rels", data: enc.encode(rels) },
    { name: "3D/3dmodel.model", data: enc.encode(model) },
  ]);
}
