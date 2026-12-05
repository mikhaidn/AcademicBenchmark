import type { RawMesh } from "@academic-benchmark/labs";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

export interface Ghost {
  mesh: RawMesh;
  color: string;
  label: string;
}

interface Props {
  mesh?: RawMesh;
  /** Per-triangle print flags: 1 = overhang (red), 2 = on the bed (blue). */
  flags?: Uint8Array;
  ghosts?: Ghost[];
  /** Bump to re-frame the camera on the part. */
  fitKey?: string;
}

export type ViewName = "iso" | "front" | "top" | "right";

const PART = new THREE.Color("#8aa6d6");
const OVER = new THREE.Color("#d9483b");
const BED = new THREE.Color("#3f6fd1");

function geometry(m: RawMesh, flags?: Uint8Array): THREE.BufferGeometry {
  const n = m.tri.length;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const v = m.tri[i]! * 3;
    pos.set([m.pos[v]!, m.pos[v + 1]!, m.pos[v + 2]!], i * 3);
    const f = flags?.[Math.floor(i / 3)] ?? 0;
    const c = f === 1 ? OVER : f === 2 ? BED : PART;
    col.set([c.r, c.g, c.b], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** A Z-up 3D view of the part on a 1 cm grid print bed, with orbit, pan and zoom. */
export function Viewport({ mesh, flags, ghosts = [], fitKey }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ setPart: (m?: RawMesh, f?: Uint8Array) => void; setGhosts: (g: Ghost[]) => void; view: (v: ViewName) => void; fit: () => void; refit: () => void }>(undefined);

  useEffect(() => {
    const el = host.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.setClearColor("#f4f5f7");
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 5000);
    camera.up.set(0, 0, 1);
    camera.position.set(120, -160, 110);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = false;
    scene.add(new THREE.HemisphereLight("#ffffff", "#8090a0", 1.6));
    const sun = new THREE.DirectionalLight("#ffffff", 1.6);
    sun.position.set(80, -120, 200);
    scene.add(sun);
    const fill = new THREE.DirectionalLight("#ffffff", 0.5);
    fill.position.set(-100, 80, 40);
    scene.add(fill);

    // Bed: 200 mm grid in the XY plane, 10 mm squares, axes from the origin.
    const grid = new THREE.GridHelper(200, 20, "#b9bec7", "#dde0e5");
    grid.rotation.x = Math.PI / 2;
    scene.add(grid);
    const axis = (to: [number, number, number], color: string) => {
      const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(...to)]);
      scene.add(new THREE.Line(g, new THREE.LineBasicMaterial({ color })));
    };
    axis([30, 0, 0], "#d33");
    axis([0, 30, 0], "#2a2");
    axis([0, 0, 30], "#33d");

    const part = new THREE.Group();
    const ghostGroup = new THREE.Group();
    scene.add(part, ghostGroup);
    const clear = (g: THREE.Group) => {
      for (const c of [...g.children]) {
        g.remove(c);
        (c as THREE.Mesh).geometry?.dispose();
        const mat = (c as THREE.Mesh).material as THREE.Material | undefined;
        mat?.dispose();
      }
    };

    const render = () => renderer.render(scene, camera);
    controls.addEventListener("change", render);
    const resize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      render();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    const bounds = () => {
      const b = new THREE.Box3().setFromObject(part).union(new THREE.Box3().setFromObject(ghostGroup));
      if (b.isEmpty()) b.set(new THREE.Vector3(-20, -20, 0), new THREE.Vector3(20, 20, 20));
      return b;
    };
    let dir = new THREE.Vector3(0.55, -0.75, 0.5);
    // Re-frame once the next part arrives (it builds a moment after the challenge opens).
    let pendingFit = true;
    const frame = () => {
      const b = bounds();
      const c = b.getCenter(new THREE.Vector3());
      const r = Math.max(15, b.getSize(new THREE.Vector3()).length() / 2);
      const dist = (r / Math.sin((camera.fov * Math.PI) / 360)) * 1.3;
      controls.target.copy(c);
      camera.position.copy(c).addScaledVector(dir.clone().normalize(), dist);
      camera.updateProjectionMatrix();
      controls.update();
      render();
    };
    api.current = {
      setPart: (m, f) => {
        clear(part);
        if (m && m.tri.length) {
          const g = geometry(m, f);
          part.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })));
          part.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 25), new THREE.LineBasicMaterial({ color: "#2b3445" })));
          if (pendingFit) {
            pendingFit = false;
            frame();
          }
        }
        render();
      },
      setGhosts: (gs) => {
        clear(ghostGroup);
        for (const gh of gs) {
          const g = geometry(gh.mesh);
          ghostGroup.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: gh.color, transparent: true, opacity: 0.16, depthWrite: false })));
          ghostGroup.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 25), new THREE.LineBasicMaterial({ color: gh.color, transparent: true, opacity: 0.7 })));
        }
        render();
      },
      view: (v) => {
        dir = v === "front" ? new THREE.Vector3(0, -1, 0.0001) : v === "top" ? new THREE.Vector3(0, -0.0001, 1) : v === "right" ? new THREE.Vector3(1, 0, 0.0001) : new THREE.Vector3(0.55, -0.75, 0.5);
        frame();
      },
      fit: frame,
      refit: () => {
        pendingFit = true;
        frame();
      },
    };
    resize();
    return () => {
      ro.disconnect();
      controls.dispose();
      clear(part);
      clear(ghostGroup);
      renderer.dispose();
      el.removeChild(renderer.domElement);
    };
  }, []);

  useEffect(() => api.current?.setPart(mesh, flags), [mesh, flags]);
  useEffect(() => api.current?.setGhosts(ghosts), [ghosts]);
  useEffect(() => api.current?.refit(), [fitKey]);

  return (
    <div className="cad-viewport">
      <div ref={host} className="cad-canvas" />
      <div className="cad-views" role="group" aria-label="Camera">
        {(["iso", "front", "top", "right"] as const).map((v) => (
          <button key={v} className="cad-chip" onClick={() => api.current?.view(v)}>
            {v === "iso" ? "3D" : v[0]!.toUpperCase() + v.slice(1)}
          </button>
        ))}
        <button className="cad-chip" onClick={() => api.current?.fit()}>
          Fit
        </button>
      </div>
      {ghosts.length > 0 && (
        <div className="cad-legend tiny">
          {ghosts.map((g) => (
            <span key={g.label}>
              <i style={{ background: g.color }} /> {g.label}
            </span>
          ))}
        </div>
      )}
      <div className="cad-help tiny muted">Drag to orbit · right-drag to pan · scroll to zoom · grid squares are 10 mm</div>
    </div>
  );
}
