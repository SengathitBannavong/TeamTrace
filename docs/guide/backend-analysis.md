---
order: 2.5
---

# Analysis and flags

The `analysis` module (M6) computes Indicators and Contribution Scores, raises Contribution Flags, serves the reports and lets Instructors review flags. Rules: [08 AI feature](../../spec/08-ai-feature.md). The module layout is the same four layers as the others: see [Backend modules](./backend.md).

## Engine

[modules/analysis/engine](../../server/src/modules/analysis/engine/) is pure: no database, HTTP or event bus. [analysisEngine.ts](../../server/src/modules/analysis/engine/analysisEngine.ts) exports `runAnalysis(input, detector)`, which runs these steps for every Group.

| Step | File | What it does |
|---|---|---|
| Indicators | [indicators.ts](../../server/src/modules/analysis/engine/indicators.ts) | I1 to I6 as multiples of Fair Share (BR-15) |
| Score | [contributionScore.ts](../../server/src/modules/analysis/engine/contributionScore.ts) | Weighted score; Indicators without data are dropped (BR-16) |
| Rules | [flagRules.ts](../../server/src/modules/analysis/engine/flagRules.ts) | `LOW_SCORE`, `LOW_INDICATORS` (at least 3 of I1 to I4 below k), `PEER_GAP`. A Group is `TOO_EARLY` during the warm-up or with too few done Tasks, `INSUFFICIENT_DATA` without a score |
| Model | [isolationForestDetector.ts](../../server/src/modules/analysis/engine/isolationForestDetector.ts) | Runs the detector over eligible Students; with fewer than 20 or on any error it falls back to rules only (NFR-17) |
| Merge | [flags.ts](../../server/src/modules/analysis/engine/flags.ts) | A Student caught by rules and model gets one flag, source `RULE_AND_MODEL` (BR-18) |
| Labels | [groupLabels.ts](../../server/src/modules/analysis/engine/groupLabels.ts) | Group label; a member carrying the Group (I1 of at least 2.0) is never flagged (BR-31) |
| Lifecycle | [flagLifecycle.ts](../../server/src/modules/analysis/engine/flagLifecycle.ts) | `reconcileFlags` turns candidates and existing flags into `CREATE`, `UPDATE`, `AUTO_CLOSE` and `NOTIFY_CHANGED` actions |

The result carries a mode: `HYBRID`, `RULES_ONLY_FEW_STUDENTS` or `RULES_ONLY_MODEL_FAILED`. Flag reasons come from Indicator values, never from the model (ADR 0001).

## Running an analysis

[ContributionAnalysisService.ts](../../server/src/modules/analysis/service/ContributionAnalysisService.ts) is the only caller of the engine.

1. `runAnalysis(projectId, trigger, triggeredBy?)` checks the Project exists and is open. A `MANUAL` run needs a Project Instructor.
2. `AnalysisRepository.startRun` inserts an `analysis_run`. A second run on the same Project gets 409 `ALREADY_RUNNING`.
3. The service returns the run at once (the API answers 202) and continues in the background: it loads Tasks, Git data, Peer Review ratings and existing flags through the other modules' query interfaces, and builds the engine input with [analysisInput.ts](../../server/src/modules/analysis/service/analysisInput.ts).
4. `AnalysisRepository.saveRun` stores group results, Indicators, scores and flag changes in one transaction and marks the run `SUCCEEDED`. On an error `failRun` marks it `FAILED` with the message.
5. New flags publish `FlagRaisedEvent`; confirmed flags whose data changed publish `FlagDataChangedEvent`.

At startup `main.ts` calls `failInterruptedRuns()`, which marks runs left running by a crash as failed. The run executes in the server process: there is no worker thread and no 60 second timeout yet.

[AnalysisTriggerListener.ts](../../server/src/modules/analysis/service/AnalysisTriggerListener.ts) subscribes to `git.sync.completed` and starts a `SCHEDULED` run, ignoring `ALREADY_RUNNING` and closed Projects. `GitSyncService` publishes that event with `publish`, which also runs async listeners without waiting (#173), so every successful sync starts an analysis.

## Reports

Every report reads the stored results of the latest successful run, never GitHub or the model (NFR-01). Before any run, `missingData` says so.

| Endpoint | Who | Notes |
|---|---|---|
| `POST /projects/:projectId/analysis-runs` | Project Instructor | 202 with `analysisRunId` and `status` |
| `GET /analysis-runs/:runId` | Project Instructor | Status, mode, times, `newFlags` |
| `GET /projects/:projectId/report` | Project Instructor | Every Group with its active members |
| `GET /groups/:groupId/report` | Instructor, Group Leader | A Leader sees I1 to I5 of the others, no score or flag (BR-29) |
| `GET /groups/:groupId/members/:memberId/report` | Instructor, the Student | Adds flags and received Peer Reviews for the Instructor |
| `GET /groups/:groupId/activity` | Group members, Instructors | Commits, Tasks done and reviews per day (`from`, `to`, at most 400 days) |
| `GET /me/reports` | Student | One entry per Group the Student is an active member of |

Someone with no relation to the Project gets 404; a related person without the right gets 403. Merge commits are not counted in the activity (BR-26).

## Flag review

[FlagReviewService.ts](../../server/src/modules/analysis/service/FlagReviewService.ts) is for Instructors and the flagged Student; everyone else gets 404 (BR-29).

| Endpoint | Who | Effect |
|---|---|---|
| `GET /projects/:projectId/flags` | Instructor | List, optional `status` |
| `GET /me/flags` | Student | Own flags |
| `GET /flags/:flagId`, `/explanation` | Instructor, the Student | Flag with its events and explanations; text built from Indicators |
| `POST /flags/:flagId/confirm`, `/reject`, `/reopen` | Instructor | Decision with a reason of at least 10 characters |
| `POST /flags/:flagId/request-explanation` | Instructor | Status `AWAITING_EXPLANATION` |
| `POST /flags/:flagId/explanations` | the Student | Text and an optional `https` evidence link; only while awaiting |

- Transitions: `OPEN` to `AWAITING_EXPLANATION`, `CONFIRMED` or `REJECTED`; the waiting state to the two decisions; a decided flag back to `OPEN`. `AUTO_CLOSED` is final. Anything else is 409 `INVALID_TRANSITION`.
- Every decision body carries the flag `version`. A stale version, or a lost race in the repository, gives 409 `VERSION_CONFLICT`.
- `FlagRepository.transition` records who, when, why, the score and, for confirm, reject and reopen, a snapshot of the Indicators (rule 4 of [AGENTS.md](../../AGENTS.md)).
- Confirming calls `IGroupService.setFreeRider(memberId, true)`; reopening a confirmed flag clears it. This is a second write after the decision.
- A closed Project refuses every change (409 `PROJECT_CLOSED`).
- Re-analysis never changes a decided flag. A rejected flag is raised again only for a different reason or a score 0.2 lower; a confirmed one only gets one "data changed" event per decision (BR-21).

## Domain events

| Event | Published by | Listener result |
|---|---|---|
| `TaskCommentCreatedEvent` | `TaskService.addComment` | Notification `TASK_COMMENT` |
| `InstructorFeedbackSentEvent` | `FeedbackService` | `INSTRUCTOR_FEEDBACK` |
| `FlagRaisedEvent` | `ContributionAnalysisService` | `FLAG_RAISED` to the Instructors |
| `FlagDataChangedEvent` | `ContributionAnalysisService` | `FLAG_DATA_CHANGED` to the Instructors |
| `FlagDecidedEvent` | `FlagReviewService` confirm, reject | `FLAG_DECIDED` to the Student |
| `ExplanationRequestedEvent` | `FlagReviewService.requestExplanation` | `EXPLANATION_REQUESTED` to the Student |
| `ExplanationSubmittedEvent` | `FlagReviewService.submitExplanation` | `EXPLANATION_SUBMITTED` to the Instructors |
| `GitSyncCompletedEvent` | `GitSyncService` | `AnalysisTriggerListener` (see above) |
| `TaskAssignedEvent`, `TaskReassignedEvent` | `TaskService` | `TASK_ASSIGNED` to the new assignee, `TASK_REASSIGNED` to the previous one; never to the Leader who made the change |
| `TaskSubmittedEvent` | `TaskService.submitForReview` | `TASK_SUBMITTED` to whoever may confirm (BR-10) |
| `TaskReturnedEvent` | `TaskService.returnTask` | `TASK_RETURNED` to the assignee, with the reason |
| `JoinRequestDecidedEvent` | `GroupJoinService` approve, reject | `JOIN_REQUEST_DECIDED` to the Student |
| `JoinRequestCreatedEvent` | `GroupJoinService.requestJoin` | `JOIN_REQUESTED` to the Group Leader |
| `RepoAccessLostEvent` | `GitSyncService` | `REPO_ACCESS_LOST` to the Group Leader, once per loss |

`EventBus.publish` runs sync listeners and starts async listeners without waiting; `publishAsync` waits for the async listeners. Both log listener errors instead of failing the request. See [05 Design §5](../../spec/05-design.md).
