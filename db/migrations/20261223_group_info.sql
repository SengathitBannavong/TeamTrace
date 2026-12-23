-- Topic, short description and one document link on a Group (UC06). Re-runnable; existing Groups stay empty.
ALTER TABLE student_group ADD COLUMN IF NOT EXISTS topic        VARCHAR(200);
ALTER TABLE student_group ADD COLUMN IF NOT EXISTS description  VARCHAR(1000);
ALTER TABLE student_group ADD COLUMN IF NOT EXISTS document_url VARCHAR(2048);
