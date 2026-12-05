/** Open-source software and data this site is built on, with their licenses. */
const CREDITS: { name: string; what: string; license: string; url: string; by: string }[] = [
  { name: "Natural Earth", what: "World land outlines in the map lab (1:110m land).", license: "Public domain", url: "https://www.naturalearthdata.com/", by: "Natural Earth contributors" },
  { name: "world-atlas 2.0.2", what: "Natural Earth land data packaged as TopoJSON, converted at build time to the map's outline.", license: "ISC", url: "https://github.com/topojson/world-atlas", by: "Michael Bostock" },
  { name: "topojson-client 3", what: "Used once, at build time, to decode the map data (not shipped to the browser).", license: "ISC", url: "https://github.com/topojson/topojson-client", by: "Michael Bostock" },
  { name: "Compute Engine", what: "Checks typed math answers for equivalence and draws typed equations.", license: "MIT", url: "https://cortexjs.io/compute-engine/", by: "Arno Gourdol and CortexJS contributors" },
  { name: "KaTeX", what: "Renders math notation.", license: "MIT", url: "https://katex.org/", by: "Khan Academy and KaTeX contributors" },
  { name: "Manifold 3.5", what: "Solid geometry for the CAD lab: extrude, revolve, boolean cuts, and watertight meshes for 3D printing.", license: "Apache-2.0", url: "https://github.com/elalish/manifold", by: "Emmett Lalish and Manifold contributors" },
  { name: "three.js", what: "3D view of parts in the CAD lab.", license: "MIT", url: "https://threejs.org/", by: "three.js authors" },
  { name: "React", what: "User interface.", license: "MIT", url: "https://react.dev/", by: "Meta Platforms, Inc. and contributors" },
  { name: "Zod and yaml", what: "Validate and load the question bank at build time.", license: "MIT and ISC", url: "https://github.com/colinhacks/zod", by: "Colin McDonnell; Eemeli Aro" },
];

export function Credits() {
  return (
    <div className="card credits">
      <h1>Credits</h1>
      <p className="muted">
        Questions, labs and graphics on this site are original unless listed here. These open-source projects and open data make it work. Thank you to their authors.
      </p>
      <table className="runs credits-table">
        <thead>
          <tr>
            <th>Project</th>
            <th>Used for</th>
            <th>License</th>
          </tr>
        </thead>
        <tbody>
          {CREDITS.map((c) => (
            <tr key={c.name}>
              <td>
                <a href={c.url} target="_blank" rel="noreferrer">
                  {c.name}
                </a>
                <div className="tiny muted">{c.by}</div>
              </td>
              <td>{c.what}</td>
              <td>{c.license}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
