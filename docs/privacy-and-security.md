# Privacy and security policy

Last reviewed: 5 December 2026. The public, plain-language version is the
Privacy page in the app (`apps/web/src/Legal.tsx`); keep the two in step.

This is the written baseline the amended COPPA Rule (16 CFR Part 312, as
amended 22 April 2025, compliance date 22 April 2026) expects: what we
collect, who receives it, how long it is kept, and the security programme
around it. Today the site collects no personal information, so most duties
are met by design. The second half says what must be true before accounts
(the `students` table) go live.

## 1. Today: a static site with no accounts

| Data | Where it lives | Who can see it | Retention |
| --- | --- | --- | --- |
| Attempts, ratings, test-out records, primer reads | Browser local storage on the learner's device | Only that browser | Until the learner resets progress or clears site data |
| Imported question packs | Browser local storage | Only that browser | Until removed |
| Exported progress files | Wherever the learner saves them | Whoever the learner gives them to | The learner's (or school's) choice |
| IP address and browser details | Request logs at the host | GitHub (GitHub Pages) | GitHub's policy |
| Offline copy of the site's files (Cache Storage, via the service worker) | Browser on the learner's device | Only that browser | Replaced on each deploy; until the learner clears site data |

We operate no server, database, analytics, advertising, cookies or error
reporting. Fonts (Inter), math rendering (KaTeX) and lab engines are bundled
into the build.

### Third parties contacted

- **GitHub Pages** (host): every page load.
- **cdn.jsdelivr.net**: only when a Python playground program imports a
  non-standard-library package, or the learner presses "Save numpy and
  matplotlib for offline". Pyodide itself is self-hosted. The service worker
  caches each package after its first download (the URLs are pinned to the
  Pyodide version), so it is not requested again and works offline.
- **Linked sites** (readings, credits): only when the learner clicks and
  confirms the leaving-the-site prompt (`ExternalLink`). Links open with
  `rel="noopener noreferrer"`, and the page sets `referrer: no-referrer`.

CI enforces this list: `scripts/check-third-parties.mjs` fails the build if
HTML or CSS reference any external URL, or if the JS references a known
tracking, font or CDN host that isn't on the allowlist. Adding a third party
means updating the allowlist, the Privacy page and this document in the same
pull request.

## 2. Security programme (for the current site)

- **Owner.** The repository owner is responsible for this policy and reviews
  it at least once a year and whenever a third party or data flow changes.
- **Change control.** All changes go through pull requests with CI (schema,
  DAG, content lockfile, tests, build, third-party check). Published question
  versions are immutable.
- **Supply chain.** Dependencies are pinned by `pnpm-lock.yaml` and installed
  with `--frozen-lockfile` in CI and deploys. Prefer bundling over runtime
  CDNs.
- **Imports are untrusted.** Question packs and progress files are validated
  before use; packs must pass the same generation and answer checks as
  built-in content.
- **No secrets** live in the repository or the static build.
- **Incidents.** If the site is found to send data anywhere not listed above,
  fix or roll back the deploy first, then update the Privacy page with what
  happened.

## 3. Before accounts go live

None of this is built yet; it is the gate for shipping the `students` table
(`packages/db/migrations/0001_init.sql`).

1. **Age screen first.** A neutral age question (no default, no hint that a
   younger age blocks use) before any data entry.
2. **Verifiable parental consent** for under-13s by a method the FTC
   accepts, recorded with method, time and the consent version. Separate
   consent for any disclosure to third parties, which should be none.
3. **Data minimisation.** Child accounts get a generated pseudonym, not a
   free-text display name; no email, school or location unless a school
   contract requires it. Proposed columns: `birth_year` or `age_band`,
   `guardian_id`, `consent_method`, `consent_at`, `consent_version`,
   `deleted_at`.
4. **Parent rights.** Review, export and delete a child's data from a
   guardian view; deletion cascades through `attempts`, `skill_ratings` and
   `rating_events`.
5. **Retention.** Delete an account's data after 12 months of inactivity or
   on request, whichever comes first, and say so on the Privacy page.
6. **Security programme update.** Named owner, a written risk assessment,
   encryption in transit and at rest, least-privilege database roles, access
   logging, backups with the same retention limits, and an annual review.
7. **Schools.** A data processing agreement template that covers FERPA's
   "school official" exception, and a list of sub-processors.
8. **Notice.** Update the Privacy page before launch with the operator's
   contact details, what is collected and why, the retention period and
   parents' rights.
