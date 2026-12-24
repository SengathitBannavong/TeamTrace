# 03 · Use cases

"Signed in" is a precondition of every use case except UC01 and UC21. Full step-by-step specifications (main and alternative flows) are in the course report, Chapter 1 §4.4; this file keeps what code needs: who, what, and the checks.

## Use case list

| UC | Name | Primary actor | Module | Summary | Pri |
|---|---|---|---|---|---|
| UC01 | Sign in | User | M1 | Email + password, session by role | M |
| UC02 | Manage profile | User | M1 | View, edit display name and Student Code (MSSV), change password | S |
| UC03 | Manage user accounts | Admin | M1 | Search, grant / revoke Instructor, lock / unlock | M |
| UC04 | Manage Project | Instructor | M2 | Create, view, edit, close, delete; weights and thresholds; co-Instructors; regenerate Join Code | M |
| UC05 | Join Project | Student | M2 | Enter Join Code, accept data notice | M |
| UC06 | Manage Group | Student, Group Leader | M2 | Create Group (creator becomes Leader); rename, set topic, description and document link, hand over, delete if alone | M |
| UC07 | Link GitHub account | Student | M4 | Prove ownership via OAuth; unlink | M |
| UC08 | Manage repository link | Group Leader | M4 | Choose, change, unlink the Group repository | M |
| UC09 | Manage Task | Group Leader | M3 | Create, view, edit, reassign, delete Tasks not Done | M |
| UC10 | Update Task status | Student | M3 | Assignee moves To Do → In Progress → In Review | M |
| UC11 | Comment on Task | Student | M3 | Comment, suggest changes, attach links | S |
| UC12 | Claim Unattributed Commit | Student | M4 | See unmatched commits, claim an author email | S |
| UC13 | Manage Peer Review round | Instructor | M5 | Open, extend, close early; see who has not submitted | M |
| UC14 | Rate Group members | Student | M5 | Score 1–5 + comment for every other member | M |
| UC15 | Sync GitHub data | Scheduler | M4 | Fetch new commits, PRs, reviews; match authors | M |
| UC16 | Analyse contribution | Scheduler | M6 | Six Indicators, Contribution Score, three rules, flags | M |
| UC17 | View contribution report | Instructor | M6 | Indicators, scores, flags, activity charts by viewer rights | M |
| UC18 | Review Contribution Flag | Instructor | M6 | Confirm (Free-rider) or reject with reason; reopen | M |
| UC19 | Submit explanation | Student | M6 | See related Indicators, answer with evidence link | S |
| UC20 | View notifications | User | M1 | List in-app notifications, mark as read | S |
| UC21 | Register | Guest | M1 | Create a Student account | M |
| UC22 | Sign out | User | M1 | End the session | M |
| UC23 | Adjust grouping | Instructor | M2 | Lock grouping; create a Group and appoint its Leader; add, move, remove Students | M |
| UC24 | Request to join Group | Student | M2 | Send or cancel a request to a Group with room | M |
| UC25 | Approve join request | Group Leader | M2 | Accept or reject | M |
| UC26 | Leave Group | Student | M2 | Leave before grouping is locked | C |
| UC27 | Confirm Task done | Group Leader | M3 | Confirm Done or return a Task in review | M |
| UC28 | Suggest Complexity Points | — (extends UC09; LLM service secondary) | M3 | Suggested Points; split suggestion if > 5 | S |
| UC29 | Send notification | — (included / extending) | M1 | Create an in-app notification | S |
| UC30 | View Indicator explanation | Group Leader, Instructor | M6 | Flag source, deviating Indicators vs Fair Share | M |
| UC31 | Detect anomalies with model | — (extends UC16) | M6 | Isolation Forest on eligible Students | S |
| UC32 | Request explanation | Instructor | M6 | Flag moves to Awaiting explanation | S |
| UC33 | Approve commit claim | Group Leader | M4 | Accept or reject; Instructor approves the Leader's own claims | S |
| UC34 | Send feedback | Instructor | M6 | Feedback to a Group or a Student | C |

## Input limits (from the use case specifications)

| Field | Limit |
|---|---|
| Project name | 3–100 characters |
| Term | `YYYYS`: 4-digit year + term 1–3 (`20261`) |
| Course Code | 2–20 upper-case letters / digits (`IT4490`) |
| Class Code | 1–20 letters / digits (`157240`) |
| Student Code (MSSV) | required at sign-up (an Instructor has none), unique; 5–20 upper-case letters / digits |
| Group topic / description / document link | optional; ≤ 200 / ≤ 1000 / http or https, ≤ 2048 characters |
| Group size min / max | 1–10, min ≤ max, max ≥ size of the largest existing Group |
| Flag threshold k | 0.1–0.9 |
| Warm-up period | 0–6 weeks |
| Indicator weights | six integers summing to 100 |
| Join Code | 8 upper-case letters / digits; regenerating invalidates the old one at once |
| Task title / description | 3–200 / ≤ 5000 characters |
| Task return reason | 5–500 characters |
| Peer Review comment | 1–1000 characters (required) |
| Flag decision reason | 10–2000 characters |
| Instructor feedback | 1–2000 characters |

## Core flows

### UC04 Manage Project
Create: form pre-filled with default weights (BR-20) and the current Term → enter Term, Course Code, Class Code, name, period → validate → save with the current user as Instructor → generate unique Join Code → show detail page. Variants: edit (next analysis uses the new config; closed Projects are view-only), add co-Instructor by email (must have Instructor role), remove co-Instructor (never the last one), regenerate Join Code, close (read-only, stops sync and analysis; also automatic 30 days after the end date, BR-33), list (by Term; closed Projects in the archive, FR46), delete (retype the Project name; deletes everything).

### UC09 Manage Task
Leader opens the board → "Create Task" → title, description, assignee (active member), deadline (inside the Project period), Complexity Points {1, 2, 3, 5} → save as To Do → notify assignee. Non-leaders see the board read-only. Done Tasks cannot be edited or deleted (BR-11). Changing the assignee notifies both people. "Suggest points" (UC28) never blocks the form.

### UC10 + UC27 Task lifecycle
Assignee: Start (To Do → In Progress) → Submit (In Progress → In Review) → Leader notified. Confirmer: Confirm Done (sets done time; on-time is derived) or Return with a reason (→ In Progress, assignee notified). The confirmer is the Leader, or another member when the assignee is the Leader; nobody confirms their own Task. Every change writes a status log entry. Drag-and-drop on the board calls the same actions.

### UC15 Sync GitHub data
Every 6 h (and right after a repository is linked, with full history from the Project start): for each repository of an open Project, fetch commits on the default branch, PRs and reviews since the last successful sync (all pages) → filter (merge commits, generated files, 1,000-line cap) → store metadata only → match authors (Linked GitHub Account, then approved emails) → keep unmatched as Unattributed → record a successful sync → trigger UC16. GitHub down or quota exhausted: skip that repository, keep old data, retry next cycle. Access revoked: mark the link "access lost" and notify the Leader. Unattributed ratio > 20 % marks the Group "incomplete data".

### UC14 Rate Group members
Shows the open round's deadline and the other active members. Student scores each (1–5 + comment) → Submit (all members rated) or Save draft (not counted). Re-opening shows the previous submission for editing until the round closes. No open round: show the Student's own average from closed rounds only (BR-14). Only one active member: nothing to rate.

### UC16 Analyse contribution
After UC15 (or the Instructor's "Re-analyse"; refused if a run is already going): load Tasks with status history, Git data, closed-round Peer Review, Project config → per Group: six Indicators for active members, cumulative (BR-15, BR-24) → drop no-data Indicators and redistribute weights (BR-16; < 3 left → "Not enough data", no flags) → Contribution Score → Group eligible? (warm-up passed and enough Done Tasks, BR-19; else "Too early", data kept, no flags) → three rules (BR-17) → model on eligible Students if ≥ 20 (BR-18; else or on failure: rules only, mode recorded) → merge rule and model results, record source, explanation from deviating Indicators → update flag lifecycle (BR-21) → notify Instructors of new flags → save results, mode and time.

### UC17 View contribution report
Instructor: Project → Groups (members, open flags, labels, analysis mode, last analysis and last sync) → Group (six Indicators + score per member, daily activity chart) → Student (Indicator detail, source data, flags with explanation, Peer Review comments with authors, "a flag is a request for review, not a conclusion"). Student: only their own Indicators, score, flags. Group Leader: own data plus I1–I5 of every member; never others' flags, Peer Review or score (BR-29). No analysis yet: say what is missing. Last sync failed: warn with the last successful time. Instructor can re-analyse (UC16) and send feedback (UC34).

### UC18 Review Contribution Flag
Instructor opens the Project's flags (Open and Awaiting explanation, filterable by Group, source, status) → selects one → explanation (UC30): source, deviating Indicators vs Fair Share, Peer Review comments, Student's explanation if any, suggested extra assessment (interview, knowledge check) → Confirm (Free-rider recorded) or Reject, with a reason → decision, actor, time, reason and Indicator snapshot stored; Student notified. Request explanation (UC32) moves the flag to Awaiting explanation; the Instructor can still decide without waiting. Reopen a decided flag with a reason. Another Instructor decided first: "Flag was updated", reload. Decided flags whose numbers changed a lot show a warning; the decision is never changed automatically.

### UC28 Suggest Complexity Points
In the Task form the Leader clicks "Suggest points" → title required → send title and description only to the LLM service → validate the answer (points ∈ {1, 2, 3, 5} or "over 5") → show Suggested Points, reason and split suggestion → Leader keeps or changes the value and continues UC09. Timeout (10 s), quota, error or invalid answer: "Cannot suggest now, please choose yourself"; the form keeps working. Nothing is stored (BR-28).

## User stories

The 45 user stories (US-01…US-45) with acceptance criteria are GitHub issues labelled `story`. Each cites its UC and FR; the sprint backlog task that delivers it is in the issue body.
