/**
 * Privacy notice and terms. Keep these in step with docs/privacy-and-security.md,
 * and update the "Last updated" date and the third-party list whenever the
 * site starts contacting anything new.
 */
import { ExternalLink } from "./ExternalLink.tsx";

const UPDATED = "5 December 2026";
const ISSUES = "https://github.com/mikhaidn/AcademicBenchmark/issues";

export function Privacy() {
  return (
    <div className="card legal">
      <h1>Privacy notice</h1>
      <p className="muted small">Last updated {UPDATED}</p>

      <section className="legal-short">
        <h2>The short version</h2>
        <ul>
          <li>There are no accounts. We never ask for your name, email, age, school or location.</li>
          <li>Your progress is saved only in this browser, on this device. We can't see it.</li>
          <li>No ads, no tracking, no analytics, no cookies.</li>
          <li>You can delete everything any time from the Skills page ("Reset progress"), or by clearing this site's data in your browser.</li>
        </ul>
      </section>

      <h2>What is stored, and where</h2>
      <p>
        When you answer puzzles or work in a lab, the site saves your attempts (which question, whether it was right, how sure you said you were, and when),
        your skill ratings, test-out results and which Section 0 primers you have read. It is kept in your browser's local storage on this device and is never
        sent to us or anyone else. Question packs you import are stored the same way.
      </p>
      <p>
        If you choose to export your progress, the file is saved on your device and contains only that attempt history and test-out results. Where it goes
        after that is up to you.
      </p>

      <h2>Who else is involved</h2>
      <p>The site is a set of static files. These are the only other parties your browser talks to:</p>
      <ul>
        <li>
          <strong>GitHub Pages</strong> hosts the site. Like any web host, GitHub receives your IP address and browser details when it delivers the pages. See{" "}
          <ExternalLink href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement">GitHub's privacy statement</ExternalLink>.
        </li>
        <li>
          <strong>Python playground packages.</strong> The Python playground runs in your browser. Only if a program imports an extra package (such as numpy),
          or you press "Save numpy and matplotlib for offline", that package is downloaded from cdn.jsdelivr.net, which receives your IP address. After that it
          is kept in your browser, so it isn't downloaded again.
        </li>
        <li>
          <strong>Links to other sites.</strong> Readings and credits link to other websites, such as OpenStax. The site asks before you leave, and those sites have
          their own privacy rules.
        </li>
      </ul>
      <p>Fonts, math rendering and all labs are bundled with the site, so they make no outside requests.</p>

      <h2>Working offline</h2>
      <p>
        So the site works without internet, your browser keeps a copy of the site's own files (and Python, once you've used it) in its storage for this site.
        That copy holds only the site's code and content, no personal information. It is checked for a newer version when you're online, and clearing this
        site's data in your browser removes it.
      </p>

      <h2>Children</h2>
      <p>
        The site is meant for learners of all ages, including children under 13. Because it collects no personal information from anyone, there is nothing to
        ask a parent's consent for. If accounts are ever added, children under 13 will need verifiable consent from a parent or guardian first, accounts will
        collect only what is needed, and parents will be able to review and delete their child's data. This notice will be updated before that happens.
      </p>

      <h2>Teachers and schools</h2>
      <p>
        Because no student data leaves the device, using the site in class doesn't share student records with us. If students export progress files to hand
        in, those files are your school's records, handled under your own policies.
      </p>

      <h2>Retention and security</h2>
      <p>
        We hold no learner data, so there is nothing for us to keep, lose or delete. Data in your browser stays until you reset it or clear site data. How we
        keep it that way, and what will change before any accounts, is written up in the project's privacy and security policy.
      </p>

      <h2>Questions or changes</h2>
      <p>
        Questions about this notice can be raised on the project's <ExternalLink href={ISSUES}>issue tracker</ExternalLink>. Please don't post personal
        information there. If this notice changes, the date above changes with it.
      </p>
    </div>
  );
}

export function Terms() {
  return (
    <div className="card legal">
      <h1>Terms of use</h1>
      <p className="muted small">Last updated {UPDATED}</p>
      <ul>
        <li>AcademicBenchmark is a free practice tool, provided as is, without warranties.</li>
        <li>
          Ratings, "built" percentages and Mastered badges are practice signals. They are not grades, credits or certification, and course names describe the
          intended scope, not an accredited equivalent.
        </li>
        <li>Check anything important, such as engineering calculations, against a qualified source.</li>
        <li>Linked readings belong to their authors and are used under the licences shown with them.</li>
        <li>Don't use the site to attack it or others, and don't put personal information in question packs you share.</li>
        <li>
          How your data is handled is set out in the privacy notice. These terms may change; the date above shows the latest version.
        </li>
      </ul>
    </div>
  );
}
