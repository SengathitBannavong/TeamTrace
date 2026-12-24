-- TeamTrace — physical model (PostgreSQL 16+)
-- Source: logical model, 34 tables in 3NF (spec/06-database.md). Run: psql -f db/ddl.sql
-- Conventions: UUID primary keys, TIMESTAMPTZ for instants, VARCHAR/TEXT + CHECK instead of ENUM
-- (adding a value needs no ALTER TYPE).

BEGIN;

-- ============ Users, Projects, Groups ============

CREATE TABLE app_user (                       -- "user" is an SQL keyword
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          VARCHAR(100) NOT NULL,
  email         VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,        -- bcrypt (NFR-04)
  role          VARCHAR(20)  NOT NULL DEFAULT 'STUDENT'
                CHECK (role IN ('STUDENT', 'INSTRUCTOR', 'ADMIN')),
  locked        BOOLEAN      NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
  student_code  VARCHAR(20)  UNIQUE CHECK (student_code ~ '^[A-Z0-9]{5,20}$')  -- MSSV; required at sign-up, NULL for Instructors and older accounts
);

CREATE TABLE project (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                    VARCHAR(200) NOT NULL,
  term                    CHAR(5) NOT NULL CHECK (term ~ '^[0-9]{4}[1-3]$'),            -- YYYYS, e.g. 20261 (FR46)
  course_code             VARCHAR(20) NOT NULL CHECK (course_code ~ '^[A-Z0-9]{2,20}$'),  -- e.g. IT4490
  class_code              VARCHAR(20) NOT NULL CHECK (class_code ~ '^[A-Za-z0-9]{1,20}$'), -- e.g. 157240
  start_date              DATE NOT NULL,
  end_date                DATE NOT NULL,
  min_group_size          SMALLINT NOT NULL DEFAULT 3,
  max_group_size          SMALLINT NOT NULL DEFAULT 5,
  join_code               CHAR(8) NOT NULL UNIQUE,
  grouping_locked         BOOLEAN NOT NULL DEFAULT FALSE,
  status                  VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
                          CHECK (status IN ('ACTIVE', 'CLOSED')),      -- CLOSED = read-only (FR41)
  flag_threshold_k        NUMERIC(3,2) NOT NULL DEFAULT 0.50 CHECK (flag_threshold_k > 0 AND flag_threshold_k < 1),
  warm_up_weeks           SMALLINT NOT NULL DEFAULT 2 CHECK (warm_up_weeks >= 0),
  min_task_done           SMALLINT NOT NULL DEFAULT 5 CHECK (min_task_done >= 0),
  unattributed_warn_ratio NUMERIC(3,2) NOT NULL DEFAULT 0.20 CHECK (unattributed_warn_ratio BETWEEN 0 AND 1),
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (end_date > start_date),
  CHECK (min_group_size >= 1 AND min_group_size <= max_group_size)
);
CREATE INDEX ix_project_term ON project (term);                         -- FR46: list by Term

CREATE TABLE project_instructor (
  project_id UUID NOT NULL REFERENCES project(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES app_user(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, user_id)
);

CREATE TABLE project_member (
  project_id               UUID NOT NULL REFERENCES project(id) ON DELETE CASCADE,
  user_id                  UUID NOT NULL REFERENCES app_user(id) ON DELETE RESTRICT,
  data_notice_confirmed_at TIMESTAMPTZ NOT NULL,                        -- FR40
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, user_id)
);

CREATE TABLE indicator (
  code         VARCHAR(2) PRIMARY KEY CHECK (code IN ('I1','I2','I3','I4','I5','I6')),
  name         VARCHAR(100) NOT NULL,
  source       VARCHAR(20)  NOT NULL CHECK (source IN ('TASK', 'GIT', 'PEER_REVIEW')),
  is_objective BOOLEAN NOT NULL,                                        -- I6 = FALSE (FR34, BR-29)
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE project_indicator_weight (
  project_id     UUID NOT NULL REFERENCES project(id) ON DELETE CASCADE,
  indicator_code VARCHAR(2) NOT NULL REFERENCES indicator(code) ON DELETE RESTRICT,
  weight         SMALLINT NOT NULL CHECK (weight BETWEEN 0 AND 100),     -- sum = 100 is checked in the service
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, indicator_code)
);

CREATE TABLE student_group (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES project(id) ON DELETE CASCADE,
  name       VARCHAR(100) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  topic        VARCHAR(200),
  description  VARCHAR(1000),
  document_url VARCHAR(2048),
  UNIQUE (project_id, name)
);

CREATE TABLE group_member (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id      UUID NOT NULL REFERENCES student_group(id) ON DELETE CASCADE,
  user_id       UUID NOT NULL REFERENCES app_user(id) ON DELETE RESTRICT,
  is_leader     BOOLEAN NOT NULL DEFAULT FALSE,
  status        VARCHAR(10) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'LEFT')),
  joined_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  left_at       TIMESTAMPTZ,
  is_free_rider BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((status = 'LEFT') = (left_at IS NOT NULL)),
  CHECK (NOT (is_leader AND status = 'LEFT'))
);
CREATE UNIQUE INDEX uq_group_one_leader ON group_member (group_id) WHERE is_leader AND status = 'ACTIVE';
CREATE UNIQUE INDEX uq_group_member_active ON group_member (group_id, user_id) WHERE status = 'ACTIVE';
CREATE INDEX ix_group_member_user ON group_member (user_id);

CREATE TABLE join_request (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id   UUID NOT NULL REFERENCES student_group(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES app_user(id) ON DELETE RESTRICT,
  status     VARCHAR(10) NOT NULL DEFAULT 'PENDING'
             CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED')),
  decided_by UUID REFERENCES app_user(id) ON DELETE RESTRICT,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((status IN ('APPROVED', 'REJECTED')) = (decided_at IS NOT NULL))
);
CREATE UNIQUE INDEX uq_join_request_pending ON join_request (group_id, user_id) WHERE status = 'PENDING';

-- ============ Task ============

CREATE TABLE task (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id           UUID NOT NULL REFERENCES student_group(id) ON DELETE CASCADE,
  assignee_member_id UUID REFERENCES group_member(id) ON DELETE CASCADE,
  title              VARCHAR(200) NOT NULL,
  description        TEXT,
  deadline           TIMESTAMPTZ NOT NULL,
  complexity_points  SMALLINT NOT NULL CHECK (complexity_points IN (1, 2, 3, 5)),   -- BR-28
  status             VARCHAR(12) NOT NULL DEFAULT 'TODO'
                     CHECK (status IN ('TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE')),
  done_at            TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((status = 'DONE') = (done_at IS NOT NULL))
);
CREATE INDEX ix_task_group_status ON task (group_id, status);
CREATE INDEX ix_task_assignee ON task (assignee_member_id);

CREATE TABLE task_status_log (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id     UUID NOT NULL REFERENCES task(id) ON DELETE CASCADE,
  from_status VARCHAR(12) NOT NULL,
  to_status   VARCHAR(12) NOT NULL,
  actor_id    UUID NOT NULL REFERENCES app_user(id) ON DELETE RESTRICT,
  changed_at  TIMESTAMPTZ NOT NULL DEFAULT now(),                       -- FR13
  reason      TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_task_status_log_task ON task_status_log (task_id, changed_at);

CREATE TABLE task_comment (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id    UUID NOT NULL REFERENCES task(id) ON DELETE CASCADE,
  author_id  UUID NOT NULL REFERENCES app_user(id) ON DELETE RESTRICT,
  content    TEXT NOT NULL CHECK (length(content) BETWEEN 1 AND 2000),
  link       VARCHAR(500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_task_comment_task ON task_comment (task_id, created_at);

CREATE TABLE task_comment_link (
  task_comment_id UUID NOT NULL REFERENCES task_comment(id) ON DELETE CASCADE,
  position        SMALLINT NOT NULL CHECK (position >= 0),
  url             VARCHAR(2048) NOT NULL CHECK (length(url) BETWEEN 1 AND 2048),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (task_comment_id, position)
);

-- ============ Git ============

CREATE TABLE linked_github_account (
  user_id        UUID PRIMARY KEY REFERENCES app_user(id) ON DELETE RESTRICT,
  github_user_id BIGINT NOT NULL UNIQUE,
  github_login   VARCHAR(39) NOT NULL UNIQUE,                           -- GitHub limit
  linked_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE git_repository (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id       UUID NOT NULL REFERENCES student_group(id) ON DELETE CASCADE,
  github_repo_id BIGINT NOT NULL,
  full_name      VARCHAR(200) NOT NULL,                                 -- owner/name
  link_status    VARCHAR(12) NOT NULL DEFAULT 'ACTIVE' CHECK (link_status IN ('ACTIVE', 'ACCESS_LOST', 'UNLINKED')),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- One linked Repository per Group; an unlinked one stays so its synced data still counts (spec/05-design.md).
CREATE UNIQUE INDEX uq_git_repository_group_linked ON git_repository (group_id) WHERE link_status <> 'UNLINKED';

CREATE TABLE sync_run (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  git_repository_id UUID NOT NULL REFERENCES git_repository(id) ON DELETE CASCADE,
  trigger           VARCHAR(10) NOT NULL CHECK (trigger IN ('SCHEDULED', 'MANUAL')),
  status            VARCHAR(10) NOT NULL DEFAULT 'RUNNING' CHECK (status IN ('RUNNING', 'SUCCEEDED', 'FAILED')),
  started_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at       TIMESTAMPTZ,
  error             TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((status = 'RUNNING') = (finished_at IS NULL))
);
CREATE UNIQUE INDEX uq_sync_run_running ON sync_run (git_repository_id) WHERE status = 'RUNNING';   -- ADR 0005
CREATE INDEX ix_sync_run_repo_finished ON sync_run (git_repository_id, finished_at DESC);

CREATE TABLE git_commit (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  git_repository_id UUID NOT NULL REFERENCES git_repository(id) ON DELETE CASCADE,
  sha               CHAR(40) NOT NULL,
  author_email      VARCHAR(255) NOT NULL,
  author_login      VARCHAR(39),                                        -- NULL if GitHub matched no account
  authored_at       TIMESTAMPTZ NOT NULL,
  lines_changed     INTEGER NOT NULL CHECK (lines_changed BETWEEN 0 AND 1000),   -- filtered, capped at 1,000 (BR-25)
  is_merge          BOOLEAN NOT NULL DEFAULT FALSE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (git_repository_id, sha)
);
CREATE INDEX ix_git_commit_login ON git_commit (author_login);
CREATE INDEX ix_git_commit_email ON git_commit (git_repository_id, author_email);

CREATE TABLE pull_request (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  git_repository_id UUID NOT NULL REFERENCES git_repository(id) ON DELETE CASCADE,
  number            INTEGER NOT NULL,
  author_login      VARCHAR(39) NOT NULL,
  opened_at         TIMESTAMPTZ NOT NULL,                               -- GitHub's created_at
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (git_repository_id, number)
);

CREATE TABLE pr_review (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pull_request_id  UUID NOT NULL REFERENCES pull_request(id) ON DELETE CASCADE,
  github_review_id BIGINT NOT NULL UNIQUE,
  reviewer_login   VARCHAR(39) NOT NULL,
  submitted_at     TIMESTAMPTZ NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_pr_review_login ON pr_review (reviewer_login);

CREATE TABLE commit_email_claim (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id   UUID NOT NULL REFERENCES student_group(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES app_user(id) ON DELETE RESTRICT,
  email      VARCHAR(255) NOT NULL,
  status     VARCHAR(10) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  decided_by UUID REFERENCES app_user(id) ON DELETE RESTRICT,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((status = 'PENDING') = (decided_at IS NULL))
);
CREATE UNIQUE INDEX uq_email_claim_approved ON commit_email_claim (group_id, email) WHERE status = 'APPROVED';

-- ============ Peer Review ============

CREATE TABLE peer_review_round (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES project(id) ON DELETE CASCADE,
  opened_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  closes_at  TIMESTAMPTZ NOT NULL,
  closed_at  TIMESTAMPTZ,                                               -- NULL = open
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (closes_at > opened_at)
);
CREATE UNIQUE INDEX uq_round_open ON peer_review_round (project_id) WHERE closed_at IS NULL;

CREATE TABLE peer_review_submission (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id           UUID NOT NULL REFERENCES peer_review_round(id) ON DELETE CASCADE,
  reviewer_member_id UUID NOT NULL REFERENCES group_member(id) ON DELETE CASCADE,
  status             VARCHAR(10) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'SUBMITTED')),
  submitted_at       TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (round_id, reviewer_member_id),
  CHECK ((status = 'SUBMITTED') = (submitted_at IS NOT NULL))
);

CREATE TABLE peer_rating (
  submission_id   UUID NOT NULL REFERENCES peer_review_submission(id) ON DELETE CASCADE,
  ratee_member_id UUID NOT NULL REFERENCES group_member(id) ON DELETE CASCADE,
  score           SMALLINT NOT NULL CHECK (score BETWEEN 1 AND 5),
  comment         TEXT NOT NULL CHECK (length(comment) BETWEEN 1 AND 1000),   -- BR-13: comment required
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (submission_id, ratee_member_id)
);

-- ============ Analysis and flags ============

CREATE TABLE analysis_run (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id   UUID NOT NULL REFERENCES project(id) ON DELETE CASCADE,
  trigger      VARCHAR(10) NOT NULL CHECK (trigger IN ('SCHEDULED', 'MANUAL')),
  triggered_by UUID REFERENCES app_user(id) ON DELETE RESTRICT,         -- NULL = system
  mode         VARCHAR(30) CHECK (mode IN ('HYBRID', 'RULES_ONLY_FEW_STUDENTS', 'RULES_ONLY_MODEL_FAILED')),
  status       VARCHAR(10) NOT NULL DEFAULT 'RUNNING' CHECK (status IN ('RUNNING', 'SUCCEEDED', 'FAILED')),
  started_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at  TIMESTAMPTZ,
  error        TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((trigger = 'MANUAL') = (triggered_by IS NOT NULL)),
  CHECK (status <> 'SUCCEEDED' OR mode IS NOT NULL)
);
CREATE UNIQUE INDEX uq_analysis_run_running ON analysis_run (project_id) WHERE status = 'RUNNING';
CREATE INDEX ix_analysis_run_project ON analysis_run (project_id, finished_at DESC);

CREATE TABLE group_result (
  analysis_run_id UUID NOT NULL REFERENCES analysis_run(id) ON DELETE CASCADE,
  group_id        UUID NOT NULL REFERENCES student_group(id) ON DELETE CASCADE,
  label           VARCHAR(20) CHECK (label IN ('INSUFFICIENT_DATA', 'TOO_EARLY', 'WORK_CONCENTRATED')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (analysis_run_id, group_id)
);

CREATE TABLE group_excluded_indicator (
  analysis_run_id UUID NOT NULL,
  group_id        UUID NOT NULL,
  indicator_code  VARCHAR(2) NOT NULL REFERENCES indicator(code) ON DELETE RESTRICT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (analysis_run_id, group_id, indicator_code),
  FOREIGN KEY (analysis_run_id, group_id) REFERENCES group_result(analysis_run_id, group_id) ON DELETE CASCADE
);

CREATE TABLE member_score (
  analysis_run_id    UUID NOT NULL REFERENCES analysis_run(id) ON DELETE CASCADE,
  group_member_id    UUID NOT NULL REFERENCES group_member(id) ON DELETE CASCADE,
  contribution_score NUMERIC(6,3) NOT NULL CHECK (contribution_score >= 0),   -- multiple of Fair Share
  model_anomaly      BOOLEAN,                                           -- NULL = model did not run
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (analysis_run_id, group_member_id)
);

CREATE TABLE indicator_value (
  analysis_run_id UUID NOT NULL,
  group_member_id UUID NOT NULL,
  indicator_code  VARCHAR(2) NOT NULL REFERENCES indicator(code) ON DELETE RESTRICT,
  value           NUMERIC(6,3) NOT NULL CHECK (value >= 0),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (analysis_run_id, group_member_id, indicator_code),
  FOREIGN KEY (analysis_run_id, group_member_id) REFERENCES member_score(analysis_run_id, group_member_id) ON DELETE CASCADE
);

CREATE TABLE contribution_flag (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_member_id UUID NOT NULL REFERENCES group_member(id) ON DELETE CASCADE,
  last_run_id     UUID REFERENCES analysis_run(id) ON DELETE SET NULL,
  status          VARCHAR(22) NOT NULL DEFAULT 'OPEN'
                  CHECK (status IN ('OPEN', 'AWAITING_EXPLANATION', 'CONFIRMED', 'REJECTED', 'AUTO_CLOSED')),
  source          VARCHAR(15) NOT NULL CHECK (source IN ('RULE', 'MODEL', 'RULE_AND_MODEL')),
  explanation     TEXT NOT NULL,                                        -- generated from Indicators (ADR 0001)
  rule_codes      VARCHAR(50) NOT NULL DEFAULT '',                      -- sorted FlagRule codes joined by ','; BR-21 "same reason". ponytail: a child table is the 1NF upgrade if rules grow
  version         INTEGER NOT NULL DEFAULT 0,                           -- optimistic lock
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_flag_undecided ON contribution_flag (group_member_id)
  WHERE status IN ('OPEN', 'AWAITING_EXPLANATION');                     -- FR35

CREATE TABLE flag_event (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  flag_id     UUID NOT NULL REFERENCES contribution_flag(id) ON DELETE CASCADE,
  actor_id    UUID REFERENCES app_user(id) ON DELETE RESTRICT,          -- NULL = system
  from_status VARCHAR(22),                                              -- NULL = flag just created
  to_status   VARCHAR(22) NOT NULL,
  reason      TEXT,
  contribution_score NUMERIC(6,3),                                    -- score at decision time, for the "dropped by 0.2" check (BR-21)
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (actor_id IS NULL OR length(reason) >= 10)                      -- Instructor decisions need a reason of ≥ 10 characters
);
CREATE INDEX ix_flag_event_flag ON flag_event (flag_id, occurred_at);

CREATE TABLE flag_event_indicator (
  flag_event_id  UUID NOT NULL REFERENCES flag_event(id) ON DELETE CASCADE,
  indicator_code VARCHAR(2) NOT NULL REFERENCES indicator(code) ON DELETE RESTRICT,
  value          NUMERIC(6,3) NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (flag_event_id, indicator_code)
);

CREATE TABLE explanation (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  flag_id       UUID NOT NULL REFERENCES contribution_flag(id) ON DELETE CASCADE,
  content       TEXT NOT NULL CHECK (length(content) BETWEEN 1 AND 2000),
  evidence_link VARCHAR(500),
  submitted_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============ Other ============

CREATE TABLE notification (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES app_user(id) ON DELETE RESTRICT,
  type       VARCHAR(30) NOT NULL,
  content    VARCHAR(500) NOT NULL,
  link       VARCHAR(500),
  is_read    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_notification_unread ON notification (user_id, created_at DESC) WHERE NOT is_read;

CREATE TABLE instructor_feedback (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id      UUID NOT NULL REFERENCES student_group(id) ON DELETE CASCADE,
  student_id    UUID REFERENCES app_user(id) ON DELETE RESTRICT,        -- NULL = sent to the whole Group
  instructor_id UUID NOT NULL REFERENCES app_user(id) ON DELETE RESTRICT,
  content       TEXT NOT NULL CHECK (length(content) BETWEEN 1 AND 2000),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============ Views ============

CREATE VIEW v_commit_author AS                -- linked GitHub login first, then approved email (UC12, UC33)
SELECT c.id AS commit_id,
       COALESCE(lga.user_id, cec.user_id) AS author_user_id               -- NULL = Unattributed Commit
FROM git_commit c
JOIN git_repository r ON r.id = c.git_repository_id
LEFT JOIN linked_github_account lga ON lga.github_login = c.author_login
LEFT JOIN commit_email_claim cec
       ON cec.group_id = r.group_id AND cec.email = c.author_email AND cec.status = 'APPROVED';

CREATE VIEW v_repository_last_sync AS
SELECT git_repository_id, MAX(finished_at) AS last_synced_at
FROM sync_run WHERE status = 'SUCCEEDED'
GROUP BY git_repository_id;

-- ============ Reference data ============

INSERT INTO indicator (code, name, source, is_objective) VALUES
  ('I1', 'Complexity Points of Done Tasks',  'TASK',        TRUE),
  ('I2', 'Tasks Done on time ratio',          'TASK',        TRUE),
  ('I3', 'Days with a commit',                  'GIT',         TRUE),
  ('I4', 'Lines changed (filtered)',          'GIT',         TRUE),
  ('I5', 'Reviews of other members'' PRs',    'GIT',         TRUE),
  ('I6', 'Average Peer Review score',        'PEER_REVIEW', FALSE);

COMMIT;
