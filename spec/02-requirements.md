# 02 · Requirements

Priority uses MoSCoW: **M** Must · **S** Should · **C** Could. IDs are not renumbered when requirements are added, so they are not contiguous inside a group.

## Functional requirements

The system must…

| ID | Requirement | Pri | UC |
|---|---|---|---|
| FR01 | Let users register, sign in and sign out with email and password | M | UC01, UC21, UC22 |
| FR02 | Restrict every page and piece of data by account role and relation to the Project / Group | M | all |
| FR03 | Let the Admin grant and revoke the Instructor role, lock and unlock accounts | M | UC03 |
| FR04 | Let an Instructor create a Project with a Term, Course Code, Class Code, period, Group size limits, Indicator weights and flag threshold | M | UC04 |
| FR05 | Generate a Join Code per Project and let Students join with it | M | UC04, UC05 |
| FR40 | Show the data collection and use notice, which the Student must accept before joining a Project | M | UC05 |
| FR41 | Let an Instructor close a Project (read-only) and delete a Project with all its data; close a Project automatically 30 days after its end date (BR-33) | S | UC04 |
| FR46 | List a user's Projects by Term, with active Projects first and closed Projects in an archive | S | UC04 |
| FR06 | Allow several Instructors per Project | S | UC04 |
| FR07 | Let Students create a Group or request to join one (Group Leader approves); a Student is in at most one Group per Project | M | UC06, UC24, UC25 |
| FR37 | Let an Instructor lock grouping, create Groups, and add, move or remove Students between Groups at any time | M | UC23 |
| FR38 | Keep the history of Students who left a Group; exclude them from Fair Share and from flags | S | UC23, UC16 |
| FR08 | Ensure every Group always has exactly one Group Leader and allow handing the position over | M | UC06 |
| FR09 | Let a Student prove ownership of a GitHub account through GitHub OAuth | M | UC07 |
| FR10 | Let the Group Leader link, change or unlink the Group's one repository | M | UC08 |
| FR11 | Let the Group Leader create, edit, assign and delete Tasks with a deadline and Complexity Points | M | UC09 |
| FR12 | Let the assignee move a Task up to In Review; someone else confirms Done or returns it | M | UC10, UC27 |
| FR13 | Record the time and actor of every Task status change | M | UC10, UC27 |
| FR14 | Let members comment and attach links in a Task | S | UC11 |
| FR15 | Sync commits, PRs and reviews from GitHub on a schedule and when a repository is first linked, and store them | M | UC15 |
| FR16 | Match commits to Students through Linked GitHub Accounts and keep Unattributed Commits apart | M | UC15 |
| FR17 | Let a Student claim Unattributed Commits; the Group Leader approves, or the Instructor when the claimant is the Group Leader | S | UC12, UC33 |
| FR18 | Let an Instructor open, extend and close a Peer Review round | M | UC13 |
| FR19 | Let a Student rate the other members of their Group with a score and a comment | M | UC14 |
| FR20 | Compute six Indicators as multiples of Fair Share | M | UC16 |
| FR21 | Compute the Contribution Score with the Instructor's weights | M | UC16 |
| FR22 | Drop Indicators with no data for the whole Group, redistribute weights and note it in the report | M | UC16 |
| FR23 | Raise Contribution Flags by three statistical rules | M | UC16 |
| FR24 | Raise Contribution Flags by a Project-level anomaly model, only for Students below Fair Share | S | UC31 |
| FR39 | Raise no flags during the warm-up period or for Groups without minimum data; give the reason in the report | M | UC16 |
| FR25 | Attach an explanation from Indicators and data sources to every flag | M | UC16, UC30 |
| FR26 | Label Groups with "work concentration" per BR-31 | S | UC16 |
| FR27 | Show Project, Group and Student reports to the Instructor, with activity-over-time charts | M | UC17 |
| FR28 | Let a Student see their own Indicators, Contribution Score and flags with explanations | M | UC17 |
| FR34 | Let the Group Leader see objective Indicators of all members, but not others' flags, Peer Review or Contribution Score | M | UC17, UC30 |
| FR29 | Let an Instructor confirm or reject a flag with a reason, recording who and when | M | UC18 |
| FR35 | Keep at most one undecided flag per Student per Group; update it on re-analysis; auto-close it when no longer met and keep history | M | UC16, UC18 |
| FR36 | Never change a decided flag automatically; do not re-raise a rejected flag for the same reason unless the Contribution Score dropped by ≥ 0.2 more (BR-21) | M | UC16, UC18 |
| FR30 | Let an Instructor request an explanation and the Student answer with evidence | S | UC32, UC19 |
| FR31 | Suggest additional assessment methods for flagged Students | C | UC18 |
| FR32 | Let an Instructor send feedback to a Group or a Student | C | UC34 |
| FR33 | Send in-app notifications for events that concern a user | S | UC20, UC29 |
| FR42 | Let users view and edit their display name and change their password | S | UC02 |
| FR43 | Let a Student leave a Group before grouping is locked | C | UC26 |
| FR44 | Let an Instructor trigger re-analysis manually | S | UC17 |
| FR45 | Suggest Complexity Points with an LLM service, for reference only | S | UC28 |

## Non-functional requirements

| ID | Category | Requirement | Measure | Pri |
|---|---|---|---|---|
| NFR-01 | Performance | Report pages read pre-computed results; no GitHub call or model run on page load | p95 report API ≤ 2 s for a 200-Student Project | S |
| NFR-02 | Performance | One analysis run (UC16) per Project | ≤ 60 s for 200 Students, 40 Groups | S |
| NFR-03 | Performance | GitHub sync fetches only new data | ≤ 50 % of one installation's hourly API quota | S |
| NFR-04 | Security | Passwords stored only as hashes | bcrypt cost ≥ 10; no plain passwords in DB or logs | M |
| NFR-05 | Security | Server-side authorization on every request | 100 % of endpoints check role + Project/Group relation; tests per role | M |
| NFR-06 | Security | Server-side input validation | 100 % of input fields have schema validation | M |
| NFR-07 | Security | No secrets in source code | 0 findings from gitleaks; `.env.example` exists | M |
| NFR-08 | Security | Read-only GitHub access | GitHub App has read permissions only (contents, metadata, pull requests) | M |
| NFR-09 | Security | Sessions expire | JWT lifetime ≤ 24 h | M |
| NFR-10 | Privacy | Minimal personal data | File lists and parent counts are used during sync to filter (BR-25), never stored; no source code stored | M |
| NFR-11 | Privacy | Peer Review is anonymous to the person rated | They see only their average, and only for rounds with ≥ 2 raters (BR-14) | M |
| NFR-12 | Privacy | Flags visible only to Instructors and the flagged Student | 0 endpoints return flags to a Group Leader or other members | M |
| NFR-13 | Privacy | Read only repositories with the GitHub App installed; Git activity shown per day | No screen shows commit times | S |
| NFR-14 | Usability | Responsive UI | Usable from 360 px to 1920 px wide without horizontal scroll | M |
| NFR-15 | Usability | Clear error messages | Every error states the cause and what the user can do next | M |
| NFR-16 | Usability | Transparent AI results | Every Contribution Score traces to Indicators and source data in ≤ 2 clicks; every page with a flag shows the "request for review, not a conclusion" notice | M |
| NFR-17 | Reliability | Model failure does not break analysis | 100 % of runs still complete with rules when the model fails (unit-tested) | M |
| NFR-18 | Reliability | GitHub failure does not lose reports | Reports still open and show the last successful sync time | S |
| NFR-19 | Reliability | No automatic change of scores or decisions | 0 changes to a decided flag without a user action | M |
| NFR-20 | Maintainability | Git collection separate from scoring; formulas replaceable | Adding an Indicator or a rule does not touch the Git module | S |
| NFR-21 | Maintainability | Unit tests for core logic | ≥ 80 % line coverage for Indicators, rules, model fallback | S |
| NFR-22 | Maintainability | Coding convention | 0 ESLint / Prettier errors on `main` | S |
| NFR-23 | Privacy | Data retention limit | Git and Peer Review data deleted 12 months after a Project closes | S |
| NFR-24 | AI quality | Low-contributor detection quality | On the simulated dataset (AS-05): recall ≥ 0.8 and precision ≥ 0.6 for labelled free-riders | M |

## Business rules

| ID | Rule |
|---|---|
| BR-01 | A Student is in at most one Group per Project. |
| BR-02 | Every Group always has exactly one Group Leader; the Group Leader must hand over the position before leaving. |
| BR-03 | Joining a Group needs the Group Leader's approval and must not exceed the maximum size, unless the Instructor adds the Student directly. When grouping is locked, Groups below the minimum size are shown to the Instructor to adjust (UC23). |
| BR-04 | After grouping is locked, Students cannot join or leave Groups themselves; only the Instructor adjusts. |
| BR-05 | A Student removed by the Instructor after the lock is marked "left": history kept, excluded from Fair Share, never flagged. |
| BR-06 | Contribution results do not move between Groups; a moved Student starts again and the report shows the date they joined. |
| BR-07 | A Group has at most one repository; a repository is linked to one Group per Project. When the repository changes, data already synced is kept and de-duplicated by commit SHA. |
| BR-08 | A Linked GitHub Account belongs to one Student only. |
| BR-09 | A Task has exactly one assignee who is an active member; the deadline lies within the Project period; Complexity Points ∈ {1, 2, 3, 5}. |
| BR-10 | Task status: To Do → In Progress → In Review → Done, or In Review → In Progress when returned. Only the assignee moves a Task up to In Review. Done is confirmed by the Group Leader, or by another member when the assignee is the Group Leader. Nobody confirms their own Task. |
| BR-11 | A Done Task cannot be edited or deleted. |
| BR-12 | An Unattributed Commit is assigned only when the Group Leader approves the claim; an email assigned to one Student cannot be assigned to another; the Group Leader's own claims are approved by the Instructor. |
| BR-13 | Peer Review: integer score 1–5 with a comment (1–1000 characters); no self-rating; only complete submissions (all members rated, "Submitted") count; at most one open round per Project; not submitting carries no penalty. |
| BR-14 | A rated Student sees only their own average, and only for rounds with ≥ 2 Submitted ratings of them; Instructors see everything, including who rated. |
| BR-15 | Indicator = Student's value ÷ mean of active members in the Group (1.0 = Fair Share). I1 Complexity Points of Done Tasks · I2 Tasks Done on time ÷ Tasks Done or overdue · I3 days with a commit · I4 lines changed · I5 reviews of other members' PRs · I6 average Peer Review score of closed rounds. A Student whose I2 denominator is 0, or who received no Submitted rating for I6, gets 1.0 and is left out of the Group mean. 0 is data; "no data" means the whole Group has no source record for that Indicator. |
| BR-16 | Contribution Score = weighted mean of Indicators; weights sum to 100 %. Indicators with no data for the whole Group are dropped and their weight redistributed proportionally; fewer than 3 Indicators left → "Not enough data". |
| BR-17 | Three rules, threshold k default 0.5 (per Project): (1) Contribution Score < k; (2) at least 3 of the 4 Indicators I1–I4 < k; (3) Contribution Score < 1.0 and \|I6 − mean(I1–I4)\| ≥ 0.5. A Student with Contribution Score ≥ 1.0 is never flagged by any rule. |
| BR-18 | Isolation Forest runs only on Students in Groups eligible for flagging (BR-19) and only when there are ≥ 20 of them; Indicators dropped by BR-16 enter the model as 1.0; it flags only Students with Contribution Score < 1.0; high-side outliers become the Group "work concentration" label; model flags never remove rule flags. |
| BR-19 | No flags during the warm-up period (default 2 weeks) or for a Group with fewer Done Tasks than the minimum (default 5). |
| BR-20 | Default weights I1–I6: 25 / 15 / 15 / 15 / 10 / 20 (%). |
| BR-21 | Flag lifecycle: Open → Awaiting explanation → Confirmed / Rejected (Open can be decided directly). At most one undecided flag per Student per Group; re-analysis updates it; an undecided flag closes itself when no longer met; a rejected flag is not raised again for the same reason unless the Contribution Score has dropped by ≥ 0.2 from the value stored at rejection; a confirmed flag never changes by itself; every change records who, when and why. |
| BR-22 | The word "Free-rider" is used only after an Instructor confirms a flag; the system never changes scores or decisions by itself. |
| BR-23 | Task status change times are recorded; a Task is on time when Done time ≤ deadline. |
| BR-24 | Indicators, Contribution Score and flags use cumulative data from the Project start. |
| BR-25 | Only commits on the default branch within the Project period count; the commit day (I3) uses the author date in Asia/Ho_Chi_Minh. I4 excludes merge commits and generated files (lock files, build output) and caps each commit at 1,000 lines. |
| BR-26 | Unattributed Commit ratio of a Group > 20 % → report shows "Incomplete data". |
| BR-27 | Students accept the data notice before joining a Project; a closed Project is read-only; deleting a Project deletes all related data. |
| BR-28 | Suggested Points are for reference only and never used in Indicators; a Task estimated above 5 gets a suggestion to split it into independent Tasks. |
| BR-29 | A Group Leader sees only objective Indicators I1–I5 of members; never others' flags, Peer Review or Contribution Score. |
| BR-30 | GitHub sync runs every 6 hours by default and when a repository is first linked; the Instructor can trigger re-analysis manually. |
| BR-31 | A Group gets the "work concentration" label when one member has I1 ≥ 2.0, or the model finds a high-side outlier (BR-18). A member with I1 ≥ 2.0 is never flagged, by rules or model. |
| BR-32 | When a Student leaves or is removed, their unfinished Tasks go to the Group Leader, back to To Do, and the Group Leader is notified to reassign them; if the removed Student is the Group Leader, the Instructor appoints a new one first (BR-02). |
| BR-33 | A Project closes automatically 30 days after its end date; the 30 days are a grace period for flag decisions, explanations and Peer Review. The Instructor can close it earlier. Closing locks grouping and makes the Project read-only (BR-27); the end date can no longer change. |
