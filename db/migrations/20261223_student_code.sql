-- Student Code (MSSV) on an account: optional, unique (UC02, UC21). Re-runnable; existing accounts stay empty.
ALTER TABLE app_user ADD COLUMN IF NOT EXISTS student_code VARCHAR(20) UNIQUE
  CHECK (student_code ~ '^[A-Z0-9]{5,20}$');
