# 07 · REST API

The API serves our own React frontend only; there is no public API. Controller and service names match `05-design.md` and the backend packages.

## Conventions

| Item | Rule |
|---|---|
| Base URL | `/api/v1` |
| Format | JSON, UTF-8, `camelCase` fields, ISO 8601 UTC times |
| Auth | JWT (HS256) in an `httpOnly`, `Secure`, `SameSite=Lax` cookie, 8 h lifetime (NFR-09). Every endpoint needs a session unless marked Guest |
| Authorization | `AuthMiddleware` checks the role (NFR-05); relation checks (Leader of this Group, Instructor of this Project) happen in the service |
| Validation | zod schema at the controller for every body and query (NFR-06) |
| Paging | `?page=1&size=20` (max 100) → `{ items, page, size, total }` |
| Optimistic lock | Flag decisions send `version`; mismatch → `409 VERSION_CONFLICT` |
| Long work | Manual sync and analysis return `202 Accepted` with the run id; poll with GET |

**Access words:** Guest · User (any signed-in account) · Admin · Instructor (Instructor *of that Project*) · Student · Member (active member of that Group) · Leader (Group Leader of that Group) · Assignee (of that Task) · System (scheduler, not HTTP).

### Errors

```json
{ "error": { "code": "INVALID_TRANSITION", "message": "Cannot move Task from DONE to IN_PROGRESS", "details": {} } }
```

| HTTP | `code` | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Bad format or a field rule broken; `details` lists fields |
| 401 | `UNAUTHENTICATED` | No or expired session, wrong credentials |
| 403 | `FORBIDDEN` / `ACCOUNT_LOCKED` | Signed in but not allowed; locked account |
| 404 | `NOT_FOUND` | Missing, or exists but the caller may not know it (no existence leak) |
| 409 | `INVALID_TRANSITION` | Transition not in the state machine |
| 409 | `VERSION_CONFLICT` | Another Instructor decided the flag first |
| 409 | `ALREADY_RUNNING` | A sync / analysis run is in progress (ADR 0005) |
| 409 | `CONFLICT` | Other business rule: duplicate email, Group full, already in a Group, grouping locked, Project closed… (`details.reason`) |
| 429 | `RATE_LIMITED` | Too many requests (only UC28 suggest-points: 10 / minute / user) |
| 500 | `INTERNAL` | Unexpected; never return a stack trace |

GitHub and LLM failures never surface as API errors: a failed sync is recorded in `sync_run` (NFR-18); an LLM failure returns `200` with `suggestion: null` (ADR 0006).

## Endpoints

### M1 · Users and notifications

| UC | Method | Path | Controller.method | Service.method | Access |
|---|---|---|---|---|---|
| UC21 | POST | `/auth/register` | AuthController.register | AuthService.register | Guest |
| UC01 | POST | `/auth/login` | AuthController.login | AuthService.login | Guest |
| UC22 | POST | `/auth/logout` | AuthController.logout | — (clears cookie) | User |
| UC01 | GET | `/auth/me` | AuthController.me | AuthService.verifyToken | User |
| UC02 | PATCH | `/me` | UserController.updateProfile | UserService.updateProfile | User |
| UC02 | PUT | `/me/password` | UserController.changePassword | UserService.changePassword | User |
| UC03 | GET | `/admin/users?q=&role=` | UserController.listUsers | UserService.listUsers | Admin |
| UC03 | PATCH | `/admin/users/:userId/role` | UserController.setRole | UserService.setRole | Admin |
| UC03 | PATCH | `/admin/users/:userId/lock` | UserController.setLocked | UserService.setLocked | Admin |
| UC20 | GET | `/notifications?unread=` | NotificationController.list | NotificationService.list | User |
| UC20 | PATCH | `/notifications/:id/read` | NotificationController.markRead | NotificationService.markRead | User (owner) |
| UC29 | — | (internal) | NotificationListener.handle | NotificationService.notify | System |

### M2 · Projects and Groups

| UC | Method | Path | Controller.method | Service.method | Access |
|---|---|---|---|---|---|
| UC04 | POST | `/projects` | ProjectController.create | ProjectService.createProject | Instructor (role) |
| UC04 | GET | `/projects` | ProjectController.listMine | ProjectService.listForUser | User |
| UC04 | GET | `/projects/:projectId` | ProjectController.get | ProjectService.getProject | Instructor, Project member |
| UC04 | PATCH | `/projects/:projectId` | ProjectController.update | ProjectService.updateProject | Instructor |
| UC04 | POST | `/projects/:projectId/close` | ProjectController.close | ProjectService.closeProject | Instructor |
| UC04 | DELETE | `/projects/:projectId` | ProjectController.delete | ProjectService.deleteProject | Instructor |
| UC04 | POST | `/projects/:projectId/join-code` | ProjectController.regenerateJoinCode | ProjectService.regenerateJoinCode | Instructor |
| UC04 | POST | `/projects/:projectId/instructors` | ProjectController.addInstructor | ProjectService.addInstructor | Instructor |
| UC04 | DELETE | `/projects/:projectId/instructors/:userId` | ProjectController.removeInstructor | ProjectService.removeInstructor | Instructor |
| UC05 | POST | `/projects/join` | ProjectController.join | ProjectService.joinProject | Student |
| UC23 | PUT | `/projects/:projectId/grouping-lock` | ProjectController.setGroupingLock | GroupService.setGroupingLock | Instructor |
| UC23 | PUT | `/projects/:projectId/students/:userId/group` | ProjectController.assignStudent | GroupService.assignStudent | Instructor |
| UC23 | DELETE | `/projects/:projectId/students/:userId/group` | GroupManagementController.removeStudent | GroupService.removeStudent | Instructor |
| UC06 | GET | `/projects/:projectId/groups` | GroupController.list | IProjectTeamService.listGroups | Instructor, Project member |
| UC06 | POST | `/projects/:projectId/groups` | GroupController.create | GroupService.createGroup | Student (Project member); Instructor (UC23) |
| UC06 | GET | `/groups/:groupId` | GroupController.get | GroupService.getGroup | Instructor, Project member |
| UC06 | PATCH | `/groups/:groupId` | GroupController.update | GroupService.updateGroup | Leader; Instructor |
| UC06 | PUT | `/groups/:groupId/leader` | GroupController.transferLeader | GroupService.transferLeader | Leader; Instructor (BR-32) |
| UC06 | DELETE | `/groups/:groupId` | GroupController.delete | GroupService.deleteGroup | Leader (only member left) |
| UC24 | POST | `/groups/:groupId/join-requests` | GroupController.requestJoin | GroupService.requestJoin | Student |
| UC24 | DELETE | `/join-requests/:requestId` | GroupController.cancelRequest | GroupService.cancelJoinRequest | Student (requester) |
| UC25 | GET | `/groups/:groupId/join-requests` | GroupController.listRequests | GroupService.listJoinRequests | Leader |
| UC25 | POST | `/join-requests/:requestId/approve` | GroupController.approveRequest | GroupService.approveJoinRequest | Leader |
| UC25 | POST | `/join-requests/:requestId/reject` | GroupController.rejectRequest | GroupService.rejectJoinRequest | Leader |
| UC26 | POST | `/groups/:groupId/leave` | GroupController.leave | GroupService.leaveGroup | Member (not Leader) |

### M3 · Tasks

| UC | Method | Path | Controller.method | Service.method | Access |
|---|---|---|---|---|---|
| UC09 | GET | `/groups/:groupId/tasks` | TaskController.list | TaskService.listTasks | Member, Instructor |
| UC09 | POST | `/groups/:groupId/tasks` | TaskController.create | TaskService.createTask | Leader |
| UC09 | GET | `/tasks/:taskId` | TaskController.get | TaskService.getTask | Member, Instructor |
| UC09 | PATCH | `/tasks/:taskId` | TaskController.update | TaskService.updateTask | Leader (Task not DONE) |
| UC09 | DELETE | `/tasks/:taskId` | TaskController.delete | TaskService.deleteTask | Leader (Task not DONE) |
| UC28 | POST | `/groups/:groupId/tasks/suggest-points` | TaskController.suggestPoints | PointSuggestionService.suggest | Leader |
| UC10 | POST | `/tasks/:taskId/start` | TaskController.start | TaskService.startTask | Assignee |
| UC10 | POST | `/tasks/:taskId/submit` | TaskController.submit | TaskService.submitForReview | Assignee |
| UC27 | POST | `/tasks/:taskId/confirm` | TaskController.confirm | TaskService.confirmDone | Leader (≠ assignee) |
| UC27 | POST | `/tasks/:taskId/return` | TaskController.return | TaskService.returnTask | Leader (≠ assignee) |
| UC11 | GET | `/tasks/:taskId/comments` | TaskController.listComments | TaskService.listComments | Member, Instructor |
| UC11 | POST | `/tasks/:taskId/comments` | TaskController.addComment | TaskService.addComment | Member |

### M4 · Git integration

| UC | Method | Path | Controller.method | Service.method | Access |
|---|---|---|---|---|---|
| UC07 | GET | `/github/oauth/start` | GitController.startOAuth | GitAccountService.buildAuthorizeUrl | Student |
| UC07 | GET | `/github/oauth/callback?code=&state=` | GitController.oauthCallback | GitAccountService.linkAccount | Student |
| UC07 | DELETE | `/me/github` | GitController.unlinkAccount | GitAccountService.unlinkAccount | Student |
| UC08 | GET | `/groups/:groupId/repository` | GitController.getRepository | GitSyncService.getRepositoryStatus | Member, Instructor |
| UC08 | GET | `/groups/:groupId/repository/candidates` | GitController.listCandidates | GitAccountService.listInstalledRepos | Leader |
| UC08 | PUT | `/groups/:groupId/repository` | GitController.linkRepository | GitAccountService.linkRepository | Leader |
| UC08 | DELETE | `/groups/:groupId/repository` | GitController.unlinkRepository | GitAccountService.unlinkRepository | Leader |
| UC15 | — | (schedule, every 6 h) | SyncScheduler.start | IGitSyncService.syncAll | System |
| UC15 | POST | `/groups/:groupId/repository/sync` | GitController.syncNow | IGitSyncService.syncRepository | Leader, Instructor |
| UC12 | GET | `/groups/:groupId/unattributed-commits` | GitClaimController | GitClaimService.listUnattributed | Member, Instructor |
| UC12 | POST | `/groups/:groupId/email-claims` | GitClaimController | GitClaimService.claimEmail | Member |
| UC33 | GET | `/groups/:groupId/email-claims` | GitClaimController | GitClaimService.listClaims | Leader, Instructor (all); Member (their own) |
| UC33 | POST | `/email-claims/:claimId/approve` | GitClaimController | GitClaimService.approveClaim | Leader; Instructor when the claimant is the Leader (BR-12) |
| UC33 | POST | `/email-claims/:claimId/reject` | GitClaimController | GitClaimService.rejectClaim | Leader; Instructor when the claimant is the Leader (BR-12) |

### M5 · Peer Review

| UC | Method | Path | Controller.method | Service.method | Access |
|---|---|---|---|---|---|
| UC13 | POST | `/projects/:projectId/peer-review-rounds` | PeerReviewController.openRound | PeerReviewService.openRound | Instructor |
| UC13 | GET | `/projects/:projectId/peer-review-rounds` | PeerReviewController.listRounds | PeerReviewService.listRounds | Instructor, Project member |
| UC13 | PATCH | `/peer-review-rounds/:roundId` | PeerReviewController.extendRound | PeerReviewService.extendRound | Instructor |
| UC13 | POST | `/peer-review-rounds/:roundId/close` | PeerReviewController.closeRound | PeerReviewService.closeRound | Instructor |
| UC13 | GET | `/peer-review-rounds/:roundId/progress` | PeerReviewController.progress | PeerReviewService.getProgress | Instructor |
| UC14 | GET | `/peer-review-rounds/:roundId/my-submission` | PeerReviewController.getMine | PeerReviewService.getOrCreateDraft | Student |
| UC14 | PUT | `/peer-review-rounds/:roundId/my-submission` | PeerReviewController.saveDraft | PeerReviewService.saveDraft | Student (round open) |
| UC14 | POST | `/peer-review-rounds/:roundId/my-submission/submit` | PeerReviewController.submit | PeerReviewService.submit | Student (round open) |
| UC14 | GET | `/projects/:projectId/my-peer-review-results` | PeerReviewController | PeerReviewService.listMyResults | Student (own average, BR-14) |

### M6 · Analysis and Contribution Flags

| UC | Method | Path | Controller.method | Service.method | Access |
|---|---|---|---|---|---|
| UC16 | — | (after each sync) | AnalysisTriggerListener.handle | IContributionAnalysisService.runAnalysis(SCHEDULED) | System |
| UC16, FR44 | POST | `/projects/:projectId/analysis-runs` | ReportController.reanalyze | IContributionAnalysisService.runAnalysis(MANUAL) | Instructor |
| UC16 | GET | `/analysis-runs/:runId` | ReportController.getRun | ContributionAnalysisService.getRun | Instructor |
| UC31 | — | (internal) | IsolationForestDetector.detect | IAnomalyDetector.detect | System |
| UC17 | GET | `/projects/:projectId/report` | ReportController.projectReport | IContributionAnalysisService.getReport | Instructor |
| UC17 | GET | `/groups/:groupId/report` | ReportController.groupReport | ContributionAnalysisService.getGroupReport | Instructor, Leader (objective Indicators only) |
| UC17 | GET | `/groups/:groupId/members/:memberId/report` | ReportController.memberReport | ContributionAnalysisService.getMemberReport | Instructor, that Student |
| UC17 | GET | `/groups/:groupId/activity?from=&to=` | ReportController.activity | ContributionAnalysisService.getActivity | Instructor, Member (per day, NFR-13) |
| UC17 | GET | `/me/reports` | ReportController.myReports | ContributionAnalysisService.listMyReports | Student |
| UC34 | GET | `/projects/:projectId/feedback/recipients` | FeedbackController.listRecipients | FeedbackService.listRecipients | Instructor of the Project |
| UC34 | POST | `/groups/:groupId/feedback` | FeedbackController.send | FeedbackService.send | Instructor of the Project |
| UC34 | GET | `/groups/:groupId/feedback` | FeedbackController.listForGroup | FeedbackService.listForGroup | Instructor, active Group member (only feedback to them or the Group) |
| UC34 | GET | `/me/feedback` | FeedbackController.listMine | FeedbackService.listMine | Student (only feedback to them or their Group) |
| UC18 | GET | `/projects/:projectId/flags?status=` | FlagController.list | IFlagReviewService.listFlags | Instructor |
| UC18 | GET | `/flags/:flagId` | FlagController.get | FlagReviewService.getFlag | Instructor, flagged Student |
| UC30 | GET | `/flags/:flagId/explanation` | FlagController.explanation | IFlagReviewService.getExplanation | Instructor, flagged Student |
| UC18 | POST | `/flags/:flagId/confirm` | FlagController.confirm | IFlagReviewService.confirmFlag | Instructor |
| UC18 | POST | `/flags/:flagId/reject` | FlagController.reject | IFlagReviewService.rejectFlag | Instructor |
| UC18 | POST | `/flags/:flagId/reopen` | FlagController.reopen | IFlagReviewService.reopenFlag | Instructor |
| UC32 | POST | `/flags/:flagId/request-explanation` | FlagController.requestExplanation | IFlagReviewService.requestExplanation | Instructor |
| UC19 | GET | `/me/flags` | FlagController.listMine | FlagReviewService.listForStudent | Student |
| UC19 | POST | `/flags/:flagId/explanations` | FlagController.submitExplanation | IFlagReviewService.submitExplanation | Flagged Student (flag `AWAITING_EXPLANATION`) |
Total: 89 HTTP endpoints and 4 internal flows (UC15 schedule, UC16 after sync, UC29, UC31). Every one of the 34 use cases has at least one row.

Endpoints a Group Leader can call never return another member's flag, Contribution Score or Peer Review (ADR 0003, BR-29, NFR-11, NFR-12). Filter in the service, never in the frontend.

## Key endpoints in detail

### POST `/projects` · PATCH `/projects/:projectId` · GET `/projects` (UC04, FR46)
Body adds `term`, `courseCode`, `classCode` to the existing fields (limits in 03-use-cases). Every Project in a response carries them with `status` (`ACTIVE` / `CLOSED`) and `closesAt` (end date + 30 days, BR-33). `GET /projects` returns `ACTIVE` first, then `CLOSED`, each by `term` descending. A closed Project rejects every write with `409 CONFLICT`, `details.reason = "PROJECT_CLOSED"`, including PATCH of the end date. `GET /projects/:projectId` adds `instructors: [{ id, name, email }]` when the caller is an Instructor of the Project.

### GET `/projects/:projectId/groups` (UC06, UC23)
Returns `{ groups: [{ id, name, topic, description, documentUrl, leaderId, members: [{ userId, name, isLeader }] }] }`. An Instructor of the Project also receives `memberId` and `studentCode` on each member, and `ungrouped: [{ userId, name }]`, the Project members in no Group, to add them with `PUT /projects/:projectId/students/:userId/group`. Assigning a Student cancels their pending join requests in the Project. A Student with a pending join request finds its id as `myRequestId` on that Group; nobody else sees it there.

### Changing a Group (UC06, UC23)
- `POST /projects/:projectId/groups` → `201 { group: { id, projectId, name, leaderId } }`. A Student sends `{ name }` and becomes the Leader. An Instructor sends `{ name, leaderId }`, also after the lock; a Student who is in another Group is moved, but its Leader gets 409 `LEADER_TRANSFER_REQUIRED`. 409 `GROUP_NAME_TAKEN`.
- `POST /projects/:projectId/join-code` → `200 { project }` with the new `joinCode`; the old code stops working at once.
- `PATCH /groups/:groupId` body: at least one of `{ name (1–100), topic (≤ 200), description (≤ 1000), documentUrl (http or https, ≤ 2048) }`; an empty text clears an optional field → `200 { group }` with the changed fields; 409 `GROUP_NAME_TAKEN`. For the Group Leader or an Instructor, also after the lock.
- `DELETE /groups/:groupId` → `204`; 409 `GROUP_NOT_EMPTY` while another member is active, `GROUPING_LOCKED` after the lock. The Group's data is deleted with it.
- `DELETE /projects/:projectId/students/:userId/group` → `204`. The membership becomes `LEFT` (BR-05) and unfinished Tasks go to the Group Leader in To Do (BR-32), who is notified; the same hand-over happens when a Student leaves or is moved. 409 `LEADER_TRANSFER_REQUIRED` for the Group Leader: the Instructor first appoints another with `PUT /groups/:groupId/leader`.

### Unattributed Commits (UC12, UC33)
`GET /groups/:groupId/unattributed-commits` → `{ emails: [{ email, commits, linesChanged, firstDay, lastDay }] }`, with the same filters as the Indicators (BR-25). `POST /groups/:groupId/email-claims` body `{ email }` → `201 { claim }`; 404 when no Unattributed Commit has the email; 409 `EMAIL_ALREADY_ASSIGNED` or `DUPLICATE_PENDING_CLAIM`. `GET` lists claims with `canDecide`. Approving rejects the other pending claims of that email, and the commits count from the next analysis. Deciding twice → 409 `INVALID_TRANSITION`.

### GET `/projects/:projectId/my-peer-review-results` (UC14, BR-14)
→ `{ results: [{ roundId, closedAt, average }] }`, newest first: only closed rounds with at least 2 Submitted ratings of the caller. Never who rated, a single score or a comment.

### Student Code (UC02, UC21)
`POST /auth/register` requires `studentCode` (MSSV, 5–20 letters or digits, stored in upper case); an Instructor, who has none, sends `null`. `PATCH /me` accepts it as optional: leaving it out keeps it, and it cannot be cleared. Both answer 409 `STUDENT_CODE_TAKEN`. The signed-in `user` carries it. In `GET /projects/:projectId/groups` only an Instructor receives it, on each member and ungrouped Student; likewise on report members, flags, feedback recipients and Peer Review progress. A Group Leader never gets another member's code.

### POST `/auth/login` (UC01)
Body `{ "email", "password" }` (valid email, password 8–72 chars) → `200 { user: { id, name, email, role } }` + cookie. Errors: 400; 401 for wrong email or password (same message, no account enumeration); 403 `ACCOUNT_LOCKED`.

### POST `/groups/:groupId/tasks` (UC09)
Body `{ title, description, deadline, complexityPoints, assigneeMemberId }`. Rules: title 3–200, description ≤ 5000, Complexity Points ∈ {1,2,3,5}, deadline inside the Project period, assignee an active member (BR-09). → `201` Task with `status: "TODO"`, assignee notified. Errors: 400; 403 not Leader; 409 `CONFLICT` (`PROJECT_CLOSED`).

### POST `/tasks/:taskId/start` · `/submit` · `/confirm` · `/return` (UC10, UC27)
| | start / submit | confirm | return |
|---|---|---|---|
| Body | — | — | `{ reason }` 5–500 chars |
| Transition | TODO → IN_PROGRESS → IN_REVIEW | IN_REVIEW → DONE, sets `doneAt` | IN_REVIEW → IN_PROGRESS |
| Who | assignee | Leader, or another member if the assignee is the Leader; never the assignee (BR-10) | same as confirm |
| Side effects | status log; submit publishes `TaskSubmittedEvent` | status log | status log with reason; `TaskReturnedEvent` |
| Errors | 403; 409 `INVALID_TRANSITION` | 403; 409 | 400; 403; 409 |

### POST `/groups/:groupId/tasks/suggest-points` (UC28)
Body `{ title, description }` — only these go to the LLM. → `200 { suggestion: { points, overFive, reason, splitParts } }`, or `200 { suggestion: null, message }` on timeout (10 s), quota, 5xx, invalid output or a Task too vague to estimate; `message` names which of these it was, in Vietnamese. 400 without title; 403 not Leader; 404 when the feature is off; 409 Project closed; 429 `RATE_LIMITED`. Nothing stored (BR-28). Rate limit 10 requests / minute / user (per server process).

### GET `/tasks/:taskId/comments` · POST `/tasks/:taskId/comments` (UC11, FR14)

`GET` returns `{ comments: [{ id, taskId, authorId, authorName, content, links, createdAt }] }` in chronological order; requires an active Group member or an Instructor of the Project. `POST` accepts `{ content, links? }`, where trimmed `content` is 1–2000 characters and each of the optional `links` is a valid HTTP(S) URL no longer than 2048 characters. It returns `201 { comment }`. The server verifies active membership from the Task's Group; an Instructor may read but cannot comment. Closed Projects are read-only. New comments publish a notification to the assignee and Group Leader, excluding the author and duplicate recipients, with a link to the Task. Notification failures are logged and do not roll back the saved comment.

### GET `/groups/:groupId/repository/candidates` · PUT `/groups/:groupId/repository` (UC08, FR10)
`GET` returns `{ repositories: [{ githubRepoId, fullName }], installUrl }`; `installUrl` is the GitHub page where a repository owner installs the App. Lists only repositories that have the system's GitHub App installed **and** that the Leader's linked GitHub account may write to; `PUT` checks both again. Errors (409): `NO_GITHUB_ACCOUNT` (link it first, UC07), `APP_NOT_INSTALLED`, `NO_REPOSITORY_PERMISSION`, `REPOSITORY_ALREADY_LINKED`, `PROJECT_CLOSED`.

### POST `/groups/:groupId/repository/sync` (UC15 manual)
→ `202 { syncRunId, status: "RUNNING" }`. 404 no linked repository; 409 `ALREADY_RUNNING`. GET `/groups/:groupId/repository` → `{ fullName, linkStatus, lastSyncedAt, lastRun: { status, error }, unattributedRatio }`.

### Feedback (UC34, FR32)

`GET /projects/:projectId/feedback/recipients` → `200 { groups: [{ id, projectId, name, students: [{ id, name }] }] }`; requires an Instructor role and membership in the Project's `project_instructor` list.

`POST /groups/:groupId/feedback` body `{ content, studentId? }`, where `content` is trimmed and 1–2000 characters and `studentId`, when present, must be an active member of the Group. → `201 { feedback: { id, groupId, groupName, studentId, studentName, instructorId, instructorName, content, createdAt } }`, with `studentId: null` meaning feedback for the whole Group. A `Group` target creates notifications for all active members; a Student target notifies only that Student. Errors: 400 `VALIDATION_ERROR` for invalid content or target; 401; 403 for non-Instructor roles; 404 when the caller is not an Instructor of the Group's Project.

`GET /groups/:groupId/feedback` → `200 { feedback: [feedback] }`; Project Instructors see all feedback, while active Group members see Group feedback and feedback addressed to themselves only. `GET /me/feedback` → `200 { feedback: [feedback] }` with the same Student visibility across their active Groups. Errors: 401; 403 for a non-Student on `/me/feedback`; 404 for a caller without access to the Group.

### POST `/projects/:projectId/analysis-runs` (UC16 manual, FR44)
→ `202 { analysisRunId, status: "RUNNING" }`; 409 `ALREADY_RUNNING`. GET `/analysis-runs/:runId` → `{ status, mode, startedAt, finishedAt, newFlags }`.

### GET `/projects/:projectId/report` (UC17)
```json
{
  "analysisRun": { "id": "…", "finishedAt": "2026-12-08T06:00:00Z", "mode": "HYBRID" },
  "notice": "A flag is a request for review, not a conclusion",
  "groups": [{
    "groupId": "…", "name": "Group 3", "label": "WORK_CONCENTRATED", "excludedIndicators": ["I5"],
    "members": [{
      "memberId": "…", "name": "…", "contributionScore": 0.42,
      "indicators": { "I1": 0.30, "I2": 0.50, "I3": 0.40, "I4": 0.35, "I6": 0.60 },
      "flag": { "id": "…", "status": "OPEN", "source": "RULE_AND_MODEL" }
    }]
  }]
}
```
Reads the latest SUCCEEDED run only; never calls GitHub or the model (NFR-01). Every report also carries `missingData` (why there are no Indicators yet, empty after a successful run) and `flagThresholdK`. Members are the active members of each Group; each has `isLeader` and the latest `flag` the system has not auto-closed, or `null`. Before the first SUCCEEDED run `analysisRun` is `null`, `missingData` says so and Indicators are empty. Access: Project Instructors; a Student of the Project gets 403, anyone else 404.

`GET /groups/:groupId/report` returns one Group in the same shape (`groupId, name, label, excludedIndicators, members`) plus `analysisRun, notice, missingData, flagThresholdK, projectId, projectName`. The Leader's Group report drops `contributionScore`, `flag` and I6 of others, filtered on the server (BR-29); the Leader's own row is complete. Another member gets 403; anyone outside the Group or its Project 404.

`GET /groups/:groupId/activity?from=YYYY-MM-DD&to=YYYY-MM-DD` → `{ from, to, days: [{ date: "2026-12-08", commits, tasksDone, reviews }] }`, one entry per day of the range, days in Asia/Ho_Chi_Minh, no times (NFR-13). Merge commits do not count (BR-26). The range defaults to the Project start up to today (or the Project end); before the Project starts the default gives `days: []`. An explicit `from` after `to`, or more than 400 days → 400. Access: Instructors and active members of the Group; others 404.

`GET /me/reports` → `{ reports: [{ projectId, projectName, groupId, groupName, memberId, isLeader }] }`: the Student's active Group memberships, so the Student page knows which member report to open (US-36) and the Leader which Group report (US-37).

### GET `/groups/:groupId/members/:memberId/report` (UC17, FR27)
```json
{
  "student": { "memberId": "…", "userId": "…", "name": "…", "email": "…", "groupId": "…", "groupName": "Group 3",
               "projectId": "…", "isLeader": false, "status": "ACTIVE", "joinedAt": "2026-09-15T02:00:00Z", "leftAt": null },
  "analysisRun": { "id": "…", "finishedAt": "2026-12-08T06:00:00Z", "mode": "HYBRID" },
  "notice": "A flag is a request for review, not a conclusion",
  "flagThresholdK": 0.5, "groupLabel": null, "excludedIndicators": ["I5"],
  "contributionScore": 0.42, "indicators": { "I1": 0.30, "I2": 0.50, "I3": 0.40, "I4": 0.35, "I6": 0.60 },
  "flags": [{ "id": "…", "status": "OPEN", "source": "RULE", "explanation": "…", "createdAt": "…",
              "decision": { "status": "REJECTED", "actorName": "…", "reason": "…", "occurredAt": "…" } }],
  "peerReviews": [{ "roundId": "…", "roundClosedAt": "…", "reviewerMemberId": "…", "reviewerName": "…", "score": 2, "comment": "…" }],
  "sources": {
    "tasks": [{ "id": "…", "title": "…", "complexityPoints": 3, "deadline": "…", "status": "DONE", "doneAt": "…" }],
    "commits": [{ "sha": "…", "day": "2026-09-20", "linesChanged": 40, "url": "https://github.com/owner/repo/commit/…" }],
    "reviews": [{ "prNumber": 7, "day": "2026-09-21", "url": "https://github.com/owner/repo/pull/7" }]
  }
}
```
`joinedAt` is the join date of this Group (BR-06). `sources` are the records behind I1–I2 (Tasks assigned to the member), I3–I4 (attributed, non-merge commits in the Project period) and I5 (reviews of others' PRs); Git items carry a day only (NFR-13). Peer Reviews come from closed rounds, with reviewer names. Before the first SUCCEEDED run `analysisRun` is `null`, the Indicators are empty and `sources` are still returned. Access: an Instructor of the Project sees everything; the Student sees their own report with `peerReviews: null` (NFR-11) and `decision.reason: null`; another member, the Group Leader included, gets 403 (BR-29); anyone else 404.

### POST `/flags/:flagId/confirm` · `/reject` · `/reopen` (UC18) · `/request-explanation` (UC32)
Body `{ reason, version }` (`request-explanation` uses `content`); reason 10–2000. Executes `UPDATE … WHERE id = ? AND version = ?`, writes `flag_event` + `flag_event_indicator` snapshot (+ score), `confirm` calls `IProjectTeamService.markFreeRider`, publishes `FlagDecidedEvent`. → `200` flag with new `version`. Errors: 400; 403; 404; 409 `INVALID_TRANSITION`; 409 `VERSION_CONFLICT` (reload). The reason of a decision is for Instructors: `GET /flags/:flagId` sends the Student `reason: null` for every event except the request for an explanation.

### POST `/flags/:flagId/explanations` (UC19)
Body `{ content, evidenceLink }` (content 1–2000, `https` URL) → `201`, Instructors notified. 403 not the flagged Student; 409 flag not `AWAITING_EXPLANATION`.
