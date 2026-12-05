import katex from "katex";

/** Render LaTeX, or plain text for text-format items. */
export function Tex({ latex, display = false, text = false }: { latex: string; display?: boolean; text?: boolean }) {
  if (text) return <span>{latex}</span>;
  const html = katex.renderToString(latex, { displayMode: display, throwOnError: false });
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

/**
 * Prose with `$...$` inline math, for worked solutions and feedback. A `$`
 * followed by a digit is a dollar amount ("$12"), not the start of math.
 */
export function MixedTex({ text }: { text: string }) {
  const parts = text.split(/(\$(?![\d.])[^$]+\$)/g);
  return (
    <span>
      {parts.map((p, i) => (i % 2 ? <Tex key={i} latex={p.slice(1, -1)} /> : <span key={i}>{p}</span>))}
    </span>
  );
}

/** A worked solution, shown after an item is answered. */
export function Solution({ steps, open = false }: { steps?: string[]; open?: boolean }) {
  if (!steps?.length) return null;
  return (
    <details className="solution" open={open}>
      <summary className="small strong">Worked solution</summary>
      <ol className="small">
        {steps.map((s, i) => (
          <li key={i}>
            <MixedTex text={s} />
          </li>
        ))}
      </ol>
    </details>
  );
}
