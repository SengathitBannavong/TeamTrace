# 01 · Scope

## Goals

1. Manage Projects, Groups and Tasks in one place.
2. Record each member's contribution transparently from Git, the task board and Peer Review.
3. Detect low contributors early and help the Instructor evaluate fairly.
4. Cut the time and errors of evaluating individual contribution by hand.

What sets TeamTrace apart from GitHub Classroom, CATME and similar tools:

- **D-01** One Contribution Score combining Git activity, task-board data and Peer Review.
- **D-02** Automatic flags for abnormal contribution, showing the Indicators behind each flag.
- **D-03** Non-code work (documents, design, testing) counted through weighted Tasks.
- **D-04** AI output is advisory only: every flag needs an Instructor decision (human-in-the-loop).
- **D-05** Git integration is read-only, with stored (cached) data.

## Modules

| Code | Module | Use cases |
|---|---|---|
| M1 | User management (accounts, notifications) | UC01, UC02, UC03, UC20, UC21, UC22, UC29 |
| M2 | Project and team management | UC04, UC05, UC06, UC23, UC24, UC25, UC26 |
| M3 | Task management | UC09, UC10, UC11, UC27, UC28 |
| M4 | Git integration | UC07, UC08, UC12, UC15, UC33 |
| M5 | Contribution assessment (Peer Review) | UC13, UC14 |
| M6 | Analysis and Contribution Flag (AI) | UC16, UC17, UC18, UC19, UC30, UC31, UC32, UC34 |

## Actors

| Actor | Description |
|---|---|
| Guest | Not signed in; can only register a Student account |
| User | Abstract parent of Student, Instructor, Admin; account use cases |
| Student | Joins Projects and a Group, does Tasks, rates peers, sees own Indicators |
| Group Leader | A Student holding the leader position in a Group (inherits Student): assigns and confirms Tasks, links the repository, approves members |
| Instructor | Creates and runs Projects, opens Peer Review rounds, reads reports, reviews flags |
| Admin | Manages user accounts |
| Scheduler | External actor (time): triggers GitHub sync and analysis |
| GitHub | External system: OAuth, read-only commits / PRs / reviews via the GitHub App |
| LLM service | Secondary external actor for UC28 |

## Out of scope (MVP)

| Requested in the topic or tempting | What we do instead |
|---|---|
| Automatic group assignment by criteria | Instructor places Students manually (UC23) |
| Forum or chat | Task comments (UC11) |
| Uploading project files | Tasks hold links only (UC11) |
| Time logs | Task status history (BR-23) and commit days (I3) |
| Automatic grading | The system only flags; the Instructor decides (BR-22) |
| Email notifications | In-app notifications only (UC20) |
| GitLab or other Git hosts; several repositories per Group | GitHub only, one repository per Group (BR-07) |
| LLM analysis of commit or PR content | Not planned |
| Skill-based task recommendation | Not planned |
| Course and class management (enrolment lists, timetables, importing class rosters) | Term, Course Code and Class Code are fields on the Project; Students still join with the Join Code (UC05) |
| Automatic data deletion jobs | Instructor deletes a Project manually (FR41); NFR-23 retention is a later task |

**In scope since 2026-12-15:** UC28 / FR45 Suggested Points from an LLM (ADR 0006), moved in from post-MVP. It never blocks the Task form and is never used in Indicators (BR-28).

Deliberate deviations from the topic (explained in the report): only the Instructor, not the Group Leader, can see flags and request explanations (ADR 0003).

## Assumptions

| ID | Assumption |
|---|---|
| AS-01 | Each Group uses one GitHub repository for all its code |
| AS-02 | Students commit with their own GitHub account; other commit emails are handled by UC12 / UC33 |
| AS-03 | Group Leaders set Complexity Points honestly; bias is offset by I3–I6 |
| AS-04 | Instructor accounts are granted by an Admin; public sign-up creates Students only |
| AS-05 | Model evaluation uses simulated data prepared by the team plus the team's own real Git data |
| AS-06 | Defaults and thresholds in BR-17 to BR-21, BR-30, BR-31 and NFR targets are initial values, to be tuned on experimental data |
| AS-07 | Indicators are normalised within a Group, so a whole Group being inactive is not detected; the Instructor sees this in the Group report (UC17) |
| AS-08 | PRs are merged with a merge commit or rebase, not squash; commits on unmerged branches are not counted |

## Constraints

| ID | Constraint |
|---|---|
| C-01 | Web application; Vietnamese UI |
| C-02 | Frontend React + Vite + shadcn/ui; backend Express + TypeScript, one layered monolith (ADR 0004) |
| C-03 | PostgreSQL (Neon) through Prisma; JWT authentication |
| C-04 | GitHub only, through a read-only GitHub App (Octokit) |
| C-05 | Scheduled jobs run inside the backend process (node-cron), no queue; analysis runs in the same process; a worker thread is future work (ADR 0005) |
| C-06 | Isolation Forest from the npm package `isolation-forest`, behind `IsolationForestBoundary`; results checked once against scikit-learn (ADR 0004) |
| C-07 | Tests with Vitest + Supertest |
| C-08 | Team of five, term 20261, milestones D1–D6 |
