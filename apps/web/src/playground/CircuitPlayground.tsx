import { circuits } from "@academic-benchmark/labs";
import { useMemo, useState } from "react";
import { PAD, Part, U } from "../labs/predict/CircuitView.tsx";
import { Readouts, r2 } from "./ui.tsx";

type Node = { kind: "bulb" } | { kind: "switch" } | { kind: "par"; branches: Node[][] };
type Chain = Node[];

const KEY = "ab.playground.circuit.v1";
const START: Chain = [{ kind: "switch" }, { kind: "bulb" }, { kind: "par", branches: [[{ kind: "bulb" }], [{ kind: "bulb" }, { kind: "switch" }]] }];

/** Turn the editor's chain into the lab's series/parallel tree, naming bulbs A, B, C… and switches S1, S2… in reading order. */
function toTree(chain: Chain): { tree: circuits.Tree; bulbs: string[]; switches: string[] } {
  const bulbs: string[] = [];
  const switches: string[] = [];
  const conv = (c: Chain): circuits.Tree => ({
    s: c.map((n): circuits.Tree => {
      if (n.kind === "bulb") {
        const id = String.fromCharCode(65 + bulbs.length);
        bulbs.push(id);
        return { kind: "bulb", id };
      }
      if (n.kind === "switch") {
        const id = `S${switches.length + 1}`;
        switches.push(id);
        return { kind: "switch", id };
      }
      return { p: n.branches.map(conv) };
    }),
  });
  return { tree: conv(chain), bulbs, switches };
}

/** True when wires and closed switches alone join the battery's two ends. */
function shorted(parts: circuits.Placed[], closed: Set<string>) {
  const parent = new Map<string, string>();
  const k = (p: circuits.Pt) => `${p[0]},${p[1]}`;
  const find = (x: string): string => {
    const p = parent.get(x) ?? x;
    if (p === x) return x;
    const r = find(p);
    parent.set(x, r);
    return r;
  };
  for (const p of parts) if (p.kind === "wire" || (p.kind === "switch" && closed.has(p.id))) parent.set(find(k(p.a)), find(k(p.b)));
  const bat = parts.find((p) => p.kind === "battery")!;
  return find(k(bat.a)) === find(k(bat.b));
}

// Immutable edits addressed by a path of [index, branch, index, branch, …].
type Path = number[];
function edit(chain: Chain, path: Path, fn: (c: Chain) => Chain): Chain {
  if (!path.length) return fn(chain);
  const [i, b, ...rest] = path as [number, number, ...number[]];
  return chain.map((n, j) => (j === i && n.kind === "par" ? { ...n, branches: n.branches.map((br, k) => (k === b ? edit(br, rest, fn) : br)) } : n));
}
/** Drop empty branches, and unwrap a parallel block left with one branch. */
function tidy(chain: Chain): Chain {
  return chain.flatMap((n): Node[] => {
    if (n.kind !== "par") return [n];
    const branches = n.branches.map(tidy).filter((b) => b.length);
    if (!branches.length) return [];
    if (branches.length === 1) return branches[0]!;
    return [{ kind: "par", branches }];
  });
}

function load(): Chain {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (Array.isArray(s)) return s as Chain;
  } catch {
    /* fresh */
  }
  return START;
}

export default function CircuitPlayground() {
  const [chain, setChainRaw] = useState<Chain>(load);
  const [closed, setClosed] = useState<Set<string>>(new Set(["S1"]));
  const setChain = (c: Chain) => {
    const t = tidy(c);
    setChainRaw(t);
    localStorage.setItem(KEY, JSON.stringify(t));
  };
  const { tree, bulbs, switches } = useMemo(() => toTree(chain), [chain]);
  const empty = !chain.length;
  const laid = useMemo(() => (empty ? undefined : circuits.layout(tree)), [tree, empty]);
  const short = laid ? shorted(laid.parts, closed) : false;
  const sol = laid && !short ? circuits.solveCircuit(laid.parts, { closed }) : undefined;
  const toggle = (id: string) => setClosed((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });

  // Number parts in the editor the same way toTree does.
  let bulbN = 0;
  let switchN = 0;
  const renderChain = (c: Chain, path: Path, depth: number) => (
    <div className={depth ? "cb-chain nested" : "cb-chain"}>
      {c.map((n, i) => {
        const here = [...path];
        const remove = () => setChain(edit(chain, here, (cc) => cc.filter((_, j) => j !== i)));
        if (n.kind === "bulb") {
          const id = String.fromCharCode(65 + bulbN++);
          return (
            <span key={i} className="cb-part">
              Bulb {id}
              <button className="cb-x" aria-label={`Remove bulb ${id}`} onClick={remove}>
                ×
              </button>
            </span>
          );
        }
        if (n.kind === "switch") {
          const id = `S${++switchN}`;
          return (
            <span key={i} className="cb-part">
              <button className="link cb-switch" onClick={() => toggle(id)} aria-pressed={closed.has(id)}>
                Switch {id} ({closed.has(id) ? "closed" : "open"})
              </button>
              <button className="cb-x" aria-label={`Remove switch ${id}`} onClick={remove}>
                ×
              </button>
            </span>
          );
        }
        return (
          <div key={i} className="cb-par">
            <div className="tiny muted strong">Parallel ({n.branches.length} branches)</div>
            {n.branches.map((br, b) => (
              <div key={b} className="cb-branch">
                {renderChain(br, [...here, i, b], depth + 1)}
              </div>
            ))}
            <div className="row">
              <button className="link tiny" onClick={() => setChain(edit(chain, here, (cc) => cc.map((x, j) => (j === i && x.kind === "par" ? { ...x, branches: [...x.branches, [{ kind: "bulb" }]] } : x))))}>
                + branch
              </button>
              <button className="link tiny" onClick={remove}>
                Remove block
              </button>
            </div>
          </div>
        );
      })}
      <span className="cb-add">
        <button className="link tiny" onClick={() => setChain(edit(chain, path, (cc) => [...cc, { kind: "bulb" }]))}>
          + bulb
        </button>
        <button className="link tiny" onClick={() => setChain(edit(chain, path, (cc) => [...cc, { kind: "switch" }]))}>
          + switch
        </button>
        {depth < 2 && (
          <button className="link tiny" onClick={() => setChain(edit(chain, path, (cc) => [...cc, { kind: "par", branches: [[{ kind: "bulb" }], [{ kind: "bulb" }]] }]))}>
            + parallel
          </button>
        )}
      </span>
    </div>
  );

  return (
    <div className="practice">
      <section className="col-main">
        <div className="card">
          {laid ? (
            <svg className="plot scene" viewBox={`0 0 ${laid.width * U + 2 * PAD} ${laid.height * U + 2 * PAD}`} role="img" aria-label="Your circuit. Click a switch to flip it.">
              <defs>
                <radialGradient id="glow">
                  <stop offset="0%" stopColor="#FFD54A" stopOpacity="0.95" />
                  <stop offset="100%" stopColor="#FFD54A" stopOpacity="0" />
                </radialGradient>
              </defs>
              <rect width="100%" height="100%" fill="#fff" />
              {laid.parts.map((p, i) =>
                p.kind === "switch" ? (
                  <g key={i} className="cb-hit" onClick={() => toggle(p.id)} role="button" aria-label={`Switch ${p.id}`}>
                    <rect x={PAD + p.a[0] * U} y={PAD + p.a[1] * U - 26} width={U} height={40} fill="transparent" />
                    <Part p={p} closed={closed.has(p.id)} />
                    <text x={PAD + (p.a[0] + 0.5) * U} y={PAD + p.a[1] * U + 30} textAnchor="middle" className="part-label">
                      {p.id}
                    </text>
                  </g>
                ) : (
                  <Part key={i} p={p} closed power={p.kind === "bulb" ? (sol?.power[p.id] ?? 0) : undefined} />
                ),
              )}
            </svg>
          ) : (
            <div className="chart-placeholder muted small">Add a bulb to start.</div>
          )}
          {short && <div className="warn">Short circuit: closed switches connect the battery's ends with bare wire, so no bulb lights and the battery would drain fast. Open a switch.</div>}
          <div className="muted small">Click a switch to flip it. Percentages are brightness compared with one bulb alone on this {circuits.VOLTS} V battery; every bulb is {circuits.BULB_OHMS} Ω.</div>
          {sol && (
            <Readouts
              rows={[
                ["Battery current", `${r2(sol.batteryCurrent)} A`],
                ["Total power", `${r2(sol.batteryCurrent * circuits.VOLTS)} W`],
                ["Total resistance", sol.batteryCurrent > 1e-6 ? `${r2(circuits.VOLTS / sol.batteryCurrent)} Ω` : "open circuit"],
                ...bulbs.map((b) => [`Bulb ${b}`, `${r2(sol.power[b] ?? 0)} W, ${r2(Math.sqrt((sol.power[b] ?? 0) * circuits.BULB_OHMS))} V`] as [string, string]),
              ]}
            />
          )}
        </div>
      </section>
      <aside className="col-side">
        <div className="card">
          <div className="card-title">Build it</div>
          <div className="muted small">The battery is on the left. Parts in a row are in series; a parallel block splits the current into branches.</div>
          {renderChain(chain, [], 0)}
          <div className="row">
            <button className="link" onClick={() => setChain(START)}>
              Reset
            </button>
            {switches.length > 0 && (
              <button className="link" onClick={() => setClosed(new Set(switches))}>
                Close all switches
              </button>
            )}
          </div>
        </div>
        <div className="card">
          <div className="card-title">Things to try</div>
          <ul className="notes small">
            <li>Put two bulbs in series, then in parallel. Which pair is brighter?</li>
            <li>Add a third bulb to a parallel block. Do the others dim?</li>
            <li>Put a switch in one branch. What happens to the other branch when you open it?</li>
          </ul>
        </div>
      </aside>
    </div>
  );
}
