import type { ReactNode } from "react";

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/**
 * A link that leaves the site. It says where it goes, opens in a new tab with
 * no referrer, and asks before leaving, so younger learners know they are
 * going somewhere this site doesn't control.
 */
export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  const site = host(href);
  return (
    <>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => {
          if (!window.confirm(`You're leaving AcademicBenchmark for ${site}, a site we don't run, with its own privacy rules. Continue?`)) e.preventDefault();
        }}
      >
        {children}
      </a>
      <span className="tiny muted" aria-label={`external site: ${site}`}>
        {" "}
        ↗ {site}
      </span>
    </>
  );
}
