-- Skill tree, versioned puzzle templates, attempts and per-skill ratings.
--
-- Content (skills, checkpoints, templates) is authored in packages/content and
-- loaded by `pnpm db:seed`. Rows here mirror it; git is the source of truth.
-- Runtime state (students, attempts, ratings) lives only here.

-- ---------------------------------------------------------------- content ---

CREATE TABLE skill_groups (
  id          text PRIMARY KEY,
  name        text NOT NULL,
  subject     text NOT NULL,
  grade_band  text NOT NULL CHECK (grade_band IN ('k-2', '3-5', '6-8', 'hs')),
  sort_order  int  NOT NULL
);

CREATE TABLE skills (
  id          text PRIMARY KEY,
  group_id    text NOT NULL REFERENCES skill_groups(id),
  name        text NOT NULL,
  description text,
  standards   text[] NOT NULL DEFAULT '{}',
  sort_order  int  NOT NULL
);
CREATE INDEX skills_group_idx ON skills (group_id);

-- Prereq edges. The tree is really a DAG: a skill can need several others.
-- Acyclicity is enforced when content is validated, before it reaches here.
CREATE TABLE skill_prereqs (
  skill_id   text NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
  prereq_id  text NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
  PRIMARY KEY (skill_id, prereq_id),
  CHECK (skill_id <> prereq_id)
);
CREATE INDEX skill_prereqs_prereq_idx ON skill_prereqs (prereq_id);

CREATE TABLE checkpoints (
  id          text PRIMARY KEY,
  name        text NOT NULL,
  description text,
  threshold   int  NOT NULL CHECK (threshold > 0)
);

CREATE TABLE checkpoint_skills (
  checkpoint_id text NOT NULL REFERENCES checkpoints(id) ON DELETE CASCADE,
  skill_id      text NOT NULL REFERENCES skills(id),
  PRIMARY KEY (checkpoint_id, skill_id)
);

-- Every published version of every template, forever. A version is immutable:
-- content_hash matches content.lock.json, and attempts point at (id, version).
CREATE TABLE template_versions (
  template_id   text NOT NULL,
  version       int  NOT NULL CHECK (version > 0),
  content_hash  text NOT NULL,
  body          jsonb NOT NULL,
  published_at  timestamptz NOT NULL DEFAULT now(),
  retired_at    timestamptz,
  PRIMARY KEY (template_id, version)
);

-- Which skills a template version exercises. The first (sort 0) is primary.
CREATE TABLE template_skills (
  template_id  text NOT NULL,
  version      int  NOT NULL,
  skill_id     text NOT NULL REFERENCES skills(id),
  weight       real NOT NULL DEFAULT 1 CHECK (weight > 0 AND weight <= 1),
  sort_order   int  NOT NULL,
  PRIMARY KEY (template_id, version, skill_id),
  FOREIGN KEY (template_id, version) REFERENCES template_versions(template_id, version)
);
CREATE INDEX template_skills_skill_idx ON template_skills (skill_id);

-- The "puzzle rating". One per template (not per version) so a typo fix
-- doesn't reset difficulty; bump the template id instead if a change makes it
-- a genuinely different puzzle.
CREATE TABLE template_ratings (
  template_id  text PRIMARY KEY,
  rating       real NOT NULL,
  deviation    real NOT NULL DEFAULT 350,
  attempts     int  NOT NULL DEFAULT 0,
  updated_at   timestamptz NOT NULL DEFAULT now()
);

-- Convenience: the newest live version of each template.
CREATE VIEW current_templates AS
SELECT DISTINCT ON (template_id) *
FROM template_versions
WHERE retired_at IS NULL
ORDER BY template_id, version DESC;

-- ---------------------------------------------------------------- runtime ---

CREATE TABLE students (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name  text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- One row per puzzle served. template@version + seed regenerates the exact
-- puzzle, so history stays auditable and ratings can be replayed.
CREATE TABLE attempts (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  student_id        uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  template_id       text NOT NULL,
  template_version  int  NOT NULL,
  seed              bigint NOT NULL CHECK (seed >= 0 AND seed < 4294967296),
  mode              text NOT NULL DEFAULT 'adaptive' CHECK (mode IN ('adaptive', 'focus', 'weakest')),
  served_at         timestamptz NOT NULL DEFAULT now(),
  submitted_at      timestamptz,
  answer_latex      text,
  correct           boolean,
  hints_used        int NOT NULL DEFAULT 0 CHECK (hints_used >= 0),
  skipped           boolean NOT NULL DEFAULT false,
  puzzle_rating     real,  -- puzzle rating at serve time, for replay
  FOREIGN KEY (template_id, template_version) REFERENCES template_versions(template_id, version),
  CHECK (submitted_at IS NULL OR correct IS NOT NULL OR skipped)
);
CREATE INDEX attempts_student_time_idx ON attempts (student_id, served_at DESC);
CREATE INDEX attempts_template_idx ON attempts (template_id);

-- Current rating per student per skill. Absent row = not started.
CREATE TABLE skill_ratings (
  student_id   uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  skill_id     text NOT NULL REFERENCES skills(id),
  rating       real NOT NULL,
  deviation    real NOT NULL DEFAULT 350,
  solved       int  NOT NULL DEFAULT 0,
  attempted    int  NOT NULL DEFAULT 0,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (student_id, skill_id)
);

-- Every rating change, for trend charts ("last 30 days") and replays.
CREATE TABLE rating_events (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  attempt_id  bigint NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
  student_id  uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  skill_id    text NOT NULL REFERENCES skills(id),
  before      real NOT NULL,
  after       real NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX rating_events_trend_idx ON rating_events (student_id, skill_id, created_at);

-- Checkpoint progress, e.g. "2 of 5 topics at 1,500+". Not-started skills count as unmet.
CREATE VIEW checkpoint_progress AS
SELECT s.id AS student_id,
       c.id AS checkpoint_id,
       count(*)                                    AS total,
       count(*) FILTER (WHERE r.rating >= c.threshold) AS met
FROM students s
CROSS JOIN checkpoints c
JOIN checkpoint_skills cs ON cs.checkpoint_id = c.id
LEFT JOIN skill_ratings r ON r.student_id = s.id AND r.skill_id = cs.skill_id
GROUP BY s.id, c.id;
