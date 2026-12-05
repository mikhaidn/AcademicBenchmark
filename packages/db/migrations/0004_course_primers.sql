-- Section 0 primers: required reading (ideas, terms, intuition, cited links,
-- concept check) shown before a course's practice unlocks. Stored whole; the
-- content repo is the source of truth.
ALTER TABLE courses ADD COLUMN primer jsonb;

-- Which students have read (and passed the check for) each course's primer.
CREATE TABLE course_primer_reads (
  student_id  uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  course_id   text NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  read_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (student_id, course_id)
);
