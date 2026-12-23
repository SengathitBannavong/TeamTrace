# 06 · Database

PostgreSQL 16+ (Neon in production, `postgres:17` locally). The schema is `db/ddl.sql`: 34 tables and 2 views, in 3NF. `db/ddl-check.sql` checks the business constraints and prints `ddl-check: OK`. Prisma reads the schema from the database (`prisma db pull`); we do not hand-write `schema.prisma`, because Prisma cannot express the partial unique indexes and CHECK constraints below.

```sh
docker run -d --name teamtrace-db -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:17
psql postgresql://postgres:postgres@localhost:5432/postgres -f db/ddl.sql -f db/ddl-check.sql
```

## Conventions

| Kind | Type | Why |
|---|---|---|
| Primary key | `UUID DEFAULT gen_random_uuid()` | Not guessable in URLs; built into PostgreSQL 13+ |
| Instant | `TIMESTAMPTZ` | Stored in UTC, shown in the viewer's zone (I3 days use Asia/Ho_Chi_Minh, BR-25) |
| Status, role | `VARCHAR` + `CHECK (… IN …)` | New values need no `ALTER TYPE` |
| Scores, ratios | `NUMERIC(6,3)`, `NUMERIC(3,2)` | Multiples of Fair Share without float error at thresholds |
| Complexity Points, Peer Review score | `SMALLINT` + `CHECK` | {1, 2, 3, 5} and 1–5 |
| GitHub ids / login / SHA | `BIGINT` / `VARCHAR(39)` / `CHAR(40)` | GitHub limits |
| Free text | `TEXT` + length `CHECK` | Comments, explanations, feedback |

Names: snake_case English. `user` → `app_user`, `group` → `student_group` (SQL keywords). Every table has `created_at`. Link tables use composite keys.

## Tables

| Area | Tables |
|---|---|
| Users, Projects, Groups | `app_user` (Student Code, optional and unique), `project` (term, course code, class code; config merged in: k, warm-up, min Done Tasks, unattributed ratio), `project_instructor`, `project_member` (data notice accepted at), `indicator` (I1–I6 reference rows), `project_indicator_weight`, `student_group` (topic, description, document link), `group_member` (leader, ACTIVE / LEFT, free-rider), `join_request` |
| Tasks | `task`, `task_status_log`, `task_comment`, `task_comment_link` |
| Git | `linked_github_account`, `git_repository`, `sync_run`, `git_commit`, `pull_request`, `pr_review`, `commit_email_claim` |
| Peer Review | `peer_review_round`, `peer_review_submission`, `peer_rating` |
| Analysis and flags | `analysis_run`, `group_result` (label), `group_excluded_indicator`, `member_score`, `indicator_value`, `contribution_flag`, `flag_event`, `flag_event_indicator` (snapshot), `explanation` |
| Other | `notification`, `instructor_feedback` |

Views: `v_commit_author` resolves each commit's author (linked GitHub login first, then an approved email claim; NULL = Unattributed Commit), so approving a claim re-attributes all its commits without a bulk update. `v_repository_last_sync` gives the last successful sync time per repository (NFR-18).

## Constraints enforced by the database

| Rule | How |
|---|---|
| Exactly one active Group Leader per Group (BR-02) | `UNIQUE (group_id) WHERE is_leader AND status = 'ACTIVE'` |
| At most one undecided flag per member (FR35) | `UNIQUE (group_member_id) WHERE status IN ('OPEN','AWAITING_EXPLANATION')` |
| No overlapping sync / analysis runs (ADR 0005) | `UNIQUE (git_repository_id)` / `(project_id) WHERE status = 'RUNNING'` |
| One linked Repository per Group; an unlinked one keeps its synced data (UC08) | `UNIQUE (group_id) WHERE link_status <> 'UNLINKED'` |
| An email approved for one Student per Group (BR-12) | `UNIQUE (group_id, email) WHERE status = 'APPROVED'` |
| One open Peer Review round per Project (BR-13) | `UNIQUE (project_id) WHERE closed_at IS NULL` |
| No duplicate pending join request | `UNIQUE (group_id, user_id) WHERE status = 'PENDING'` |
| `done_at` set ⇔ Task DONE; Complexity Points ∈ {1,2,3,5} (BR-09) | `CHECK` |
| Left members have `left_at` and are not Leader | `CHECK` |
| Peer Review score 1–5, comment 1–1000 chars (BR-13) | `CHECK` |
| Manual analysis has a triggering user | `CHECK ((trigger = 'MANUAL') = (triggered_by IS NOT NULL))` |
| Instructor flag decisions have a reason ≥ 10 chars | `CHECK` on `flag_event` |
| Deleting a Project deletes all its data (FR41, BR-27) | `ON DELETE CASCADE` chain project → group → member → tasks, scores, flags |
| Term format (BR-33, FR46) | `CHECK (term ~ '^[0-9]{4}[1-3]$')`; index `project (term)` for the list by Term |

Checked in services (need several rows or tables): weights sum to 100; one Group per Student per Project (BR-01); one repository per Group per Project (BR-07); flag optimistic lock (`version`); a member is never deleted by the business, only marked LEFT.

## Normalisation notes

- 1NF: weights, Indicator values and flag snapshots are rows (`project_indicator_weight`, `indicator_value`, `flag_event_indicator`), not columns or JSON — adding an Indicator needs no schema change.
- Derived values are not stored: on-time (`done_at <= deadline`), last sync (view), commit author (view), round status (`closed_at`), explanation author (through the flag).
- Kept on purpose as history snapshots: `member_score.contribution_score`, `indicator_value.value`, `contribution_flag.explanation`, `flag_event_indicator.value`, `flag_event.contribution_score` (BR-21 "dropped by 0.2"), `contribution_flag.rule_codes` (the rules that fired, sorted and comma-joined, for BR-21 "same reason"; a child table is the 1NF upgrade if rules grow), `git_commit.lines_changed` (after filtering; file lists are never stored, NFR-10).

## Main indexes

`task (group_id, status)` board · `task_status_log (task_id, changed_at)` history and I2 · `git_commit (author_login)`, `(git_repository_id, author_email)` author view and UC12 · `pr_review (reviewer_login)` I5 · `sync_run (git_repository_id, finished_at DESC)` last sync · `analysis_run (project_id, finished_at DESC)` latest results for reports (NFR-01) · `notification (user_id, created_at DESC) WHERE NOT is_read` bell.

`task_comment_link` stores zero or more ordered HTTP(S) links per Task comment; the legacy `task_comment.link` column remains readable for existing rows.

Defaults in `project`: k = 0.50, warm-up = 2 weeks, min Done Tasks = 5, unattributed warning = 0.20 (BR-17, BR-19, BR-26). Default weights 25/15/15/15/10/20 (BR-20) are inserted by the service when a Project is created.
