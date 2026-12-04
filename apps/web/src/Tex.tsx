import katex from "katex";

/** Render LaTeX, or plain text for text-format items. */
export function Tex({ latex, display = false, text = false }: { latex: string; display?: boolean; text?: boolean }) {
  if (text) return <span>{latex}</span>;
  const html = katex.renderToString(latex, { displayMode: display, throwOnError: false });
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}
