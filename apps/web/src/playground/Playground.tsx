import { Component, Suspense, type ReactNode } from "react";
import "./playground.css";
import { PLAYGROUNDS, playgroundById, type PlaygroundGroup } from "./registry.ts";

const GROUPS: PlaygroundGroup[] = ["Code", "Math", "Science", "Engineering", "Geography"];

/** Keeps one broken sandbox from blanking the whole page. */
class Boundary extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {};
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error)
      return (
        <div className="card">
          <h2>This playground hit a problem</h2>
          <div className="muted small">{this.state.error.message}</div>
        </div>
      );
    return this.props.children;
  }
}

/** The Playground: open-ended, unrated sandboxes. Nothing here changes your ratings. */
export function Playground({ id, setId }: { id?: string; setId: (id?: string) => void }) {
  const open = id ? playgroundById.get(id) : undefined;
  if (open) {
    const View = open.Component;
    return (
      <div className="pg">
        <div className="pg-head">
          <button className="link" onClick={() => setId(undefined)}>
            ← All playgrounds
          </button>
          <h1>{open.name}</h1>
          <div className="muted small">Free play: nothing here is graded or changes your ratings.</div>
        </div>
        <Boundary key={open.id}>
          <Suspense fallback={<div className="muted small">Loading…</div>}>
            <View onClose={() => setId(undefined)} />
          </Suspense>
        </Boundary>
      </div>
    );
  }
  return (
    <div className="skills">
      <div>
        <h1>Playground</h1>
        <div className="muted">Open-ended sandboxes for trying things out. No ratings, no right answers: change anything and see what happens.</div>
      </div>
      {GROUPS.map((g) => {
        const items = PLAYGROUNDS.filter((p) => p.group === g);
        return (
          <section key={g} className="pg-group">
            <h2>{g}</h2>
            <div className="pg-grid">
              {items.map((p) => (
                <button key={p.id} className="card pg-card" onClick={() => setId(p.id)}>
                  <span className="card-title">{p.name}</span>
                  <span className="muted small">{p.blurb}</span>
                </button>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** Buttons that open playgrounds, for course pages and labs. */
export function PlaygroundLinks({ ids, onOpen, label = "Playground" }: { ids: string[]; onOpen: (id: string) => void; label?: string }) {
  if (!ids.length) return null;
  return (
    <div className="row pg-links">
      <span className="muted small">{label}</span>
      {ids.map((id) => (
        <button key={id} className="link strong" onClick={() => onOpen(id)}>
          {playgroundById.get(id)?.name ?? id}
        </button>
      ))}
    </div>
  );
}
