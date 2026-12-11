-- Career-prep courses (the senior system design course) get their own stage.
ALTER TABLE courses DROP CONSTRAINT courses_stage_check;
ALTER TABLE courses ADD CONSTRAINT courses_stage_check
  CHECK (stage IN ('elementary', 'middle', 'high', 'college-y1', 'test-prep', 'career'));
