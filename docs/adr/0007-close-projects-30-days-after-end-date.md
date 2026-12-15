---
status: proposed
---

# Close Projects automatically 30 days after the end date

TeamTrace is used for university courses: every Project belongs to a Term and ends with the course. Until now a Project stayed open until the Instructor closed it by hand (FR41), so old Projects kept accepting Tasks, syncs and analysis runs, and the list mixed past and current Terms. The Instructor still needs time after the end date to decide flags (UC18), read explanations (UC19) and close the last Peer Review round.

We add Term, Course Code and Class Code to the Project, and a daily job closes every `ACTIVE` Project whose end date is more than 30 days ago. Closing reuses the existing `CLOSED` status (read-only, grouping locked), so every rule that already rejects writes to a closed Project applies without change. Closed Projects are shown as an archive, grouped by Term.

## Considered options

- **Close on the end date** — the simplest rule, but it locks the Instructor out of flag decisions and explanations right when the evaluation happens.
- **A new `ARCHIVED` status** — would need every module that checks `CLOSED` to learn a second read-only status, for no behaviour difference.
- **Compute "closed" when reading (end date + 30 days < today)** — no job, but every write path would have to compute it, and the stored status would disagree with what users see.
- **A grace period set per Project** — more flexible, but one more field to validate and explain; 30 days fits one university term.
- **Course or Class as separate entities** — closer to a university system, but needs enrolment and new use cases; out of scope (01-scope).

## Consequences

- `ProjectCloseScheduler` runs once a day and at startup (node-cron, ADR 0005): one `UPDATE project SET status = 'CLOSED', grouping_locked = TRUE WHERE status = 'ACTIVE' AND end_date < CURRENT_DATE - 30`. Running it twice changes nothing.
- When the backend sleeps, the job runs at the next start, so a Project may close a little late but never early.
- The Instructor can still close earlier with the existing close action; nobody can reopen a closed Project.
- Sync and analysis skip closed Projects, as they already do for manual closes.
- NFR-23 (delete Git and Peer Review data 12 months after closing) can later count from the same `CLOSED` moment.
