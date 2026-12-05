import { FRAMEWORKS, frameworkOf, shortCode } from "@academic-benchmark/content/browser";
import { builtin } from "./content.ts";
import { ExternalLink } from "./ExternalLink.tsx";

/** Learning objectives for every skill, and which external standards each one practises. */
export function Standards({ onPractice }: { onPractice: (skillId: string) => void }) {
  const skills = builtin.groups.flatMap((g) => g.skills);
  const nameOf = new Map(skills.map((s) => [s.id, s.name]));
  return (
    <div className="card legal standards">
      <h1>Learning objectives and standards</h1>
      <p>
        Every skill on this site states what you should be able to do once you have it, and how you'd know. Where a skill lines up with a published standard,
        it is tagged with that code. A tag means the skill practises part of the standard; it doesn't mean the standard is fully covered. Calculus and a few other
        college topics have no matching K-12 standard and are left untagged.
      </p>

      <h2>Standards crosswalk</h2>
      {FRAMEWORKS.map((f) => {
        const byCode = new Map<string, string[]>();
        for (const s of skills) for (const c of s.standards) if (frameworkOf(c) === f) byCode.set(c, [...(byCode.get(c) ?? []), s.id]);
        if (!byCode.size) return null;
        const rows = [...byCode].sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }));
        return (
          <details key={f.prefix} className="std-framework">
            <summary>
              <strong>{f.name}</strong> <span className="muted small">({rows.length} codes)</span>
            </summary>
            <p className="muted small">
              {f.scope}. <ExternalLink href={f.url}>About this framework</ExternalLink>
            </p>
            <table className="runs credits-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Skills</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(([code, ids]) => (
                  <tr key={code}>
                    <td>
                      <code>{shortCode(code)}</code>
                    </td>
                    <td>{ids.map((id) => nameOf.get(id)).join(", ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        );
      })}

      <h2>Objectives by topic</h2>
      {builtin.groups.map((g) => (
        <details key={g.group} className="std-framework">
          <summary>
            <strong>{g.name}</strong> <span className="muted small">({g.skills.length} skills)</span>
          </summary>
          {g.skills.map((s) => (
            <div key={s.id} className="std-skill">
              <div className="between baseline">
                <strong>{s.name}</strong>
                <button className="link small" onClick={() => onPractice(s.id)}>
                  Practice
                </button>
              </div>
              {s.objective && <div>{s.objective}</div>}
              {s.success.length > 0 && (
                <ul className="small muted">
                  {s.success.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              )}
              {s.standards.length > 0 && <div className="tiny muted">{s.standards.map(shortCode).join(" · ")}</div>}
            </div>
          ))}
        </details>
      ))}
    </div>
  );
}
