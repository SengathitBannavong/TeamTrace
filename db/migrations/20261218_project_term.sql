-- #130: Term, Course Code and Class Code on project (FR46, BR-33). Re-runnable on a database created before them.
-- Existing rows get a Term derived from the start date (term 1 from August, term 2 from January, term 3 from June)
-- and placeholder codes the Instructor can correct with PATCH /projects/:projectId.
ALTER TABLE project ADD COLUMN IF NOT EXISTS term        CHAR(5);
ALTER TABLE project ADD COLUMN IF NOT EXISTS course_code VARCHAR(20);
ALTER TABLE project ADD COLUMN IF NOT EXISTS class_code  VARCHAR(20);

UPDATE project SET term = CASE
    WHEN EXTRACT(MONTH FROM start_date) >= 8 THEN to_char(start_date, 'YYYY') || '1'
    WHEN EXTRACT(MONTH FROM start_date) >= 6 THEN (EXTRACT(YEAR FROM start_date)::int - 1)::text || '3'
    ELSE (EXTRACT(YEAR FROM start_date)::int - 1)::text || '2'
  END
WHERE term IS NULL;
UPDATE project SET course_code = 'UNKNOWN' WHERE course_code IS NULL;
UPDATE project SET class_code = '0' WHERE class_code IS NULL;

ALTER TABLE project ALTER COLUMN term SET NOT NULL;
ALTER TABLE project ALTER COLUMN course_code SET NOT NULL;
ALTER TABLE project ALTER COLUMN class_code SET NOT NULL;

ALTER TABLE project DROP CONSTRAINT IF EXISTS project_term_check;
ALTER TABLE project ADD CONSTRAINT project_term_check CHECK (term ~ '^[0-9]{4}[1-3]$');
ALTER TABLE project DROP CONSTRAINT IF EXISTS project_course_code_check;
ALTER TABLE project ADD CONSTRAINT project_course_code_check CHECK (course_code ~ '^[A-Z0-9]{2,20}$');
ALTER TABLE project DROP CONSTRAINT IF EXISTS project_class_code_check;
ALTER TABLE project ADD CONSTRAINT project_class_code_check CHECK (class_code ~ '^[A-Za-z0-9]{1,20}$');

CREATE INDEX IF NOT EXISTS ix_project_term ON project (term);
