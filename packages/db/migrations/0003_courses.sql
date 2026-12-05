-- Course equivalents (Algebra I ... Statics, Circuits): a view over the skill
-- tree. A course is units of skills; a skill can sit in several courses, and
-- ratings stay per skill. Authored in packages/content/courses.

CREATE TABLE courses (
  id          text PRIMARY KEY,
  name        text NOT NULL,
  stage       text NOT NULL CHECK (stage IN ('elementary', 'middle', 'high', 'college-y1', 'test-prep')),
  equivalent  text NOT NULL,
  summary     text NOT NULL,
  threshold   int  NOT NULL CHECK (threshold > 0),
  sort_order  int  NOT NULL
);

-- Course prereq edges. Acyclicity is checked when content is validated.
CREATE TABLE course_prereqs (
  course_id  text NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  prereq_id  text NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  PRIMARY KEY (course_id, prereq_id),
  CHECK (course_id <> prereq_id)
);

CREATE TABLE course_units (
  course_id  text NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  position   int  NOT NULL,
  name       text NOT NULL,
  -- Lab ids and not-yet-built topics; labs live in code, not in the DB.
  labs       text[] NOT NULL DEFAULT '{}',
  planned    text[] NOT NULL DEFAULT '{}',
  PRIMARY KEY (course_id, position)
);

CREATE TABLE course_unit_skills (
  course_id  text NOT NULL,
  position   int  NOT NULL,
  skill_id   text NOT NULL REFERENCES skills(id),
  PRIMARY KEY (course_id, position, skill_id),
  FOREIGN KEY (course_id, position) REFERENCES course_units(course_id, position) ON DELETE CASCADE
);
CREATE INDEX course_unit_skills_skill_idx ON course_unit_skills (skill_id);

-- Per student and course: distinct skills covered, and how many hold the bar.
CREATE VIEW course_progress AS
SELECT s.id AS student_id,
       c.id AS course_id,
       count(DISTINCT cs.skill_id)                                         AS total,
       count(DISTINCT cs.skill_id) FILTER (WHERE r.rating >= c.threshold)  AS met
FROM students s
CROSS JOIN courses c
JOIN course_unit_skills cs ON cs.course_id = c.id
LEFT JOIN skill_ratings r ON r.student_id = s.id AND r.skill_id = cs.skill_id
GROUP BY s.id, c.id;
