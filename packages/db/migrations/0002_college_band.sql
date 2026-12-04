-- Allow college-level groups (Calculus 3, GRE).
ALTER TABLE skill_groups DROP CONSTRAINT skill_groups_grade_band_check;
ALTER TABLE skill_groups ADD CONSTRAINT skill_groups_grade_band_check
  CHECK (grade_band IN ('k-2', '3-5', '6-8', 'hs', 'college'));
