CREATE TABLE IF NOT EXISTS task_comment_link (
  task_comment_id UUID NOT NULL REFERENCES task_comment(id) ON DELETE CASCADE,
  position        SMALLINT NOT NULL CHECK (position >= 0),
  url             VARCHAR(2048) NOT NULL CHECK (length(url) BETWEEN 1 AND 2048),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (task_comment_id, position)
);
