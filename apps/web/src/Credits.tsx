import { content } from "./content.ts";
import { ExternalLink } from "./ExternalLink.tsx";

/** Open resources linked from course primers (Section 0), one row per book or course. */
const READING = [...new Map(content.courses.flatMap((c) => (c.primer?.reading ?? []).map((r) => [r.url, { ...r, courses: [] as string[] }] as const))).values()].map((r) => ({
  ...r,
  courses: content.courses.filter((c) => c.primer?.reading.some((x) => x.url === r.url)).map((c) => c.name),
}));

/** Open-source software and data this site is built on, with their licenses. */
const CREDITS: { name: string; what: string; license: string; url: string; by: string }[] = [
  { name: "Natural Earth", what: "World land outlines in the map lab (1:110m land).", license: "Public domain", url: "https://www.naturalearthdata.com/", by: "Natural Earth contributors" },
  { name: "world-atlas 2.0.2", what: "Natural Earth land data packaged as TopoJSON, converted at build time to the map's outline.", license: "ISC", url: "https://github.com/topojson/world-atlas", by: "Michael Bostock" },
  { name: "topojson-client 3", what: "Used once, at build time, to decode the map data (not shipped to the browser).", license: "ISC", url: "https://github.com/topojson/topojson-client", by: "Michael Bostock" },
  { name: "Compute Engine", what: "Checks typed math answers for equivalence and draws typed equations.", license: "MIT", url: "https://cortexjs.io/compute-engine/", by: "Arno Gourdol and CortexJS contributors" },
  { name: "KaTeX", what: "Renders math notation.", license: "MIT", url: "https://katex.org/", by: "Khan Academy and KaTeX contributors" },
  { name: "Manifold 3.5", what: "Solid geometry for the CAD lab: extrude, revolve, boolean cuts, and watertight meshes for 3D printing.", license: "Apache-2.0", url: "https://github.com/elalish/manifold", by: "Emmett Lalish and Manifold contributors" },
  { name: "three.js", what: "3D view of parts in the CAD lab.", license: "MIT", url: "https://threejs.org/", by: "three.js authors" },
  { name: "Pyodide 314", what: "Runs the Python playground: CPython compiled to WebAssembly, served from this site.", license: "MPL-2.0", url: "https://pyodide.org/", by: "Pyodide contributors" },
  { name: "CPython", what: "The Python interpreter and standard library inside Pyodide.", license: "PSF License 2.0", url: "https://www.python.org/", by: "Python Software Foundation" },
  { name: "NumPy and Matplotlib", what: "Loaded from the Pyodide CDN only when a Python playground program imports them.", license: "BSD-3-Clause; Matplotlib License (PSF-based)", url: "https://matplotlib.org/", by: "NumPy and Matplotlib developers" },
  { name: "IUPAC standard atomic weights", what: "Molar masses in the chemistry playground (abridged values).", license: "Public data", url: "https://iupac.qmul.ac.uk/AtWt/", by: "IUPAC Commission on Isotopic Abundances and Atomic Weights" },
  { name: "Inter", what: "The site's typeface, bundled with the site (via Fontsource) so no font requests go to third parties.", license: "SIL OFL 1.1", url: "https://rsms.me/inter/", by: "Rasmus Andersson and the Inter Project Authors" },
  { name: "React", what: "User interface.", license: "MIT", url: "https://react.dev/", by: "Meta Platforms, Inc. and contributors" },
  { name: "Zod and yaml", what: "Validate and load the question bank at build time.", license: "MIT and ISC", url: "https://github.com/colinhacks/zod", by: "Colin McDonnell; Eemeli Aro" },
];

export function Credits() {
  return (
    <div className="card credits">
      <h1>Credits</h1>
      <p className="muted">
        Questions, labs and graphics on this site are original unless listed here. The site's code is MIT-licensed, and its questions, courses and primers are
        shared under CC BY-SA 4.0: reuse them with credit to "AcademicBenchmark contributors" and share adaptations alike. These open-source projects and open data make it work. Thank you to their authors.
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
                <ExternalLink href={c.url}>{c.name}</ExternalLink>
                <div className="tiny muted">{c.by}</div>
              </td>
              <td>{c.what}</td>
              <td>{c.license}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2>Further reading</h2>
      <p className="muted">
        Course primers (Section 0) are written for this site and link to these openly licensed textbooks and courses for deeper reading. Nothing from them is copied here.
      </p>
      <table className="runs credits-table">
        <thead>
          <tr>
            <th>Resource</th>
            <th>Linked from</th>
            <th>License</th>
          </tr>
        </thead>
        <tbody>
          {READING.map((r) => (
            <tr key={r.url}>
              <td>
                <ExternalLink href={r.url}>{r.title}</ExternalLink>
                <div className="tiny muted">{r.source}</div>
              </td>
              <td>{r.courses.join(", ")}</td>
              <td>{r.license}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2>Trademarks</h2>
      <ul className="muted">
        {content.courses
          .filter((c) => c.notice)
          .map((c) => (
            <li key={c.id}>{c.notice}</li>
          ))}
        <li>Other product and test names are trademarks of their owners and are used only to describe what a course prepares for.</li>
      </ul>
    </div>
  );
}
