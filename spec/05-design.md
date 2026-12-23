# 05 · Design

Signatures are written in TypeScript. Names are binding: use them in code so the report's class diagrams match the repository.

## 1. Module interfaces

```ts
// SS1 Identity & Notification
interface IAuthService {
  login(email: string, password: string): Promise<AuthToken>;
  verifyToken(jwt: string): Promise<User>;            // used by AuthMiddleware
  hasRole(userId: string, role: Role): Promise<boolean>;
}
interface INotificationService {
  notify(userId: string, type: NotificationType, content: string, link?: string): Promise<void>;
  listUnread(userId: string): Promise<Notification[]>;
  markRead(notificationId: string, userId: string): Promise<void>;
}

// SS2 Project & Team (read side used by other modules)
interface IProjectTeamService {
  getProject(projectId: string): Promise<Project>;
  getConfig(projectId: string): Promise<ProjectConfig>;   // weights, k, warm-up, min Done Tasks
  listGroups(projectId: string): Promise<Group[]>;
  listActiveMembers(groupId: string): Promise<GroupMember[]>;
  getMember(userId: string, groupId: string): Promise<GroupMember | null>;
  isLeader(userId: string, groupId: string): Promise<boolean>;
  isInstructorOf(userId: string, projectId: string): Promise<boolean>;
  markFreeRider(groupMemberId: string): Promise<void>;    // called when a flag is confirmed (UC18)
}

// SS3 Task
interface ITaskService {
  startTask(taskId: string, actorId: string): Promise<Task>;                    // To Do → In Progress
  submitForReview(taskId: string, actorId: string): Promise<Task>;              // In Progress → In Review
  confirmDone(taskId: string, actorId: string): Promise<Task>;                  // In Review → Done
  returnTask(taskId: string, actorId: string, reason: string): Promise<Task>;   // In Review → In Progress
  suggestPoints(title: string, description: string, actorId: string): Promise<PointSuggestion>; // UC28
}
interface ITaskQuery {
  getTasksForAnalysis(projectId: string): Promise<TaskSnapshot[]>;   // with status history
  getMemberTasks(groupId: string, memberId: string): Promise<MemberTask[]>;   // UC17 source data
}

// SS4 Git Integration
interface IGitSyncService {
  syncAll(): Promise<void>;                                  // UC15, from SyncScheduler
  syncRepository(gitRepositoryId: string): Promise<SyncRun>;
}
interface IGitDataQuery {
  getCommits(projectId: string): Promise<CommitSnapshot[]>;  // authors resolved, filtered
  getPullRequests(projectId: string): Promise<PullRequestSnapshot[]>;
  getReviews(projectId: string): Promise<ReviewSnapshot[]>;
  getMemberActivity(groupId: string, userId: string): Promise<MemberGitActivity>;   // UC17 source data, per day
}

// SS5 Peer Review
interface IPeerReviewQuery {
  getClosedRoundRatings(projectId: string): Promise<PeerRatingSnapshot[]>;   // closed rounds only
  getReceivedReviews(rateeMemberId: string): Promise<ReceivedPeerReview[]>;  // closed rounds, named; Instructor only
}

// SS6 Contribution Analysis
interface IContributionAnalysisService {
  runAnalysis(projectId: string, trigger: AnalysisTrigger, triggeredBy?: string): Promise<AnalysisRun>;
  getReport(projectId: string, viewerId: string): Promise<ContributionReport>;   // filtered by viewer
}
interface IFlagReviewService {
  listFlags(projectId: string, instructorId: string): Promise<ContributionFlag[]>;
  getExplanation(flagId: string, viewerId: string): Promise<FlagExplanation>;
  confirmFlag(flagId: string, instructorId: string, reason: string, version: number): Promise<ContributionFlag>;
  rejectFlag(flagId: string, instructorId: string, reason: string, version: number): Promise<ContributionFlag>;
  requestExplanation(flagId: string, instructorId: string, content: string, version: number): Promise<ContributionFlag>;
  reopenFlag(flagId: string, instructorId: string, reason: string, version: number): Promise<ContributionFlag>;
  submitExplanation(flagId: string, studentId: string, content: string, evidenceLink?: string): Promise<Explanation>;
}

// Strategy: one per Indicator (6 implementations, I1…I6)
interface IndicatorCalculator {
  code(): IndicatorCode;
  compute(input: AnalysisInput): Map<string, number | null>;   // memberId → multiple of Fair Share; null = no data
}
// Flag detectors over the eligible Students of a Project (BR-19); shared types in analysis/engine/flags.ts
// EligibleStudent = { memberId, groupId, score, indicators }; DetectedAnomaly = { memberId, source, reasons }
RuleBasedDetector.detect(students: EligibleStudent[]): DetectedAnomaly[]
IsolationForestDetector.detect(students: EligibleStudent[]): ModelOutcome   // { mode, flags, workConcentratedGroups, modelAnomaly }
mergeFlags(ruleFlags: DetectedAnomaly[], modelFlags: DetectedAnomaly[]): DetectedAnomaly[]
```

## 2. Subsystems for external systems

Each external dependency is wrapped the same way: **Subsystem** (implements the interface) ◆ **«control»** (paging, mapping, error translation) ◇ **«boundary»** (the only code that calls the outside). The rest of the system sees only the interface; a fake implementation replaces it in tests and seed.

| Subsystem | Interface | Boundary calls | Fake | Exceptions → caller behaviour |
|---|---|---|---|---|
| `subsystem/github` | `IGitSource { fetchChanges(repo, since): GitChanges; hasAccess(repo): boolean }` | Octokit (GitHub App installation token, read-only) | `FakeGitSource` (fixtures) | `RepoAccessLostException` → mark repository ACCESS_LOST, notify Leader. `RateLimitException` / network → SyncRun FAILED, keep old data, retry next cycle |
| `subsystem/anomaly` | `IAnomalyDetector { detect(matrix: IndicatorMatrix): AnomalyScore[] }` | `isolation-forest` npm (100 trees, sample 256) | — (tests stub the interface) | `InsufficientDataException` (< 20 eligible Students), `ModelFailedException` → analysis runs rules only, mode recorded |
| `subsystem/llm` | `ILLMService { suggestPoints(title, description): PointSuggestion }` | LLM provider over HTTPS, 10 s timeout, key from env | `FakeLLMService` | `LLMUnavailableException`, `InvalidSuggestionException` → `PointSuggestion.none()`, form unaffected |

`IsolationForestDetector` holds an `IAnomalyDetector` and keeps only Students with Contribution Score < 1.0; high-side outliers become the Group label (BR-18). It never throws: fewer than 20 eligible Students or any model error returns mode `RULES_ONLY_*` with no model flags (NFR-17).

## 3. Analysis engine

```
AnalysisEngine.run(input: AnalysisInput): AnalysisOutput      // pure function, runs in the backend process
  1. per Group: IndicatorCalculator × 6 → drop no-data Indicators, redistribute weights → Contribution Score
  2. Group labels: INSUFFICIENT_DATA (< 3 Indicators), TOO_EARLY (BR-19), WORK_CONCENTRATED (BR-31)
  3. Detectors: RuleBasedDetector always; IsolationForestDetector when ≥ 20 eligible Students and no error
  4. mergeFlags, source = RULE | MODEL | RULE_AND_MODEL, explanation text built from the deviating Indicators
```

`ContributionAnalysisService.runAnalysis` blocks a second RUNNING run for the same Project, gathers `AnalysisInput` through the four query interfaces, calls the engine in the backend process (if the model fails, the rules still apply, mode `RULES_ONLY_MODEL_FAILED`; a worker thread with a 60 s timeout is future work, ADR 0005), saves results, updates the flag lifecycle and publishes `FlagRaisedEvent`.

## 4. State machines

Each entity keeps a table `ALLOWED` of valid transitions; an invalid one throws `InvalidTransitionException` (API 409). No State pattern.

**Task**

| From | To | Action | Guard |
|---|---|---|---|
| TODO | IN_PROGRESS | startTask | actor = assignee |
| IN_PROGRESS | IN_REVIEW | submitForReview | actor = assignee; notify confirmer |
| IN_REVIEW | DONE | confirmDone | actor ≠ assignee; actor = Leader, or another member if the assignee is the Leader; sets `doneAt` |
| IN_REVIEW | IN_PROGRESS | returnTask | same confirmer rule; reason 5–500 chars; notify assignee |
| TODO / IN_PROGRESS / IN_REVIEW | (deleted) | deleteTask | actor = Leader |
| DONE | — | — | final: no edit, no delete (BR-11) |

Every transition writes a `TaskStatusLog` (from, to, actor, time, reason).

**ContributionFlag**

| From | To | Trigger | Guard / effect |
|---|---|---|---|
| (none) | OPEN | analysis | active member, no undecided flag, not a rejected flag for the same reason (BR-21) |
| OPEN | AWAITING_EXPLANATION | requestExplanation | Instructor; notify Student |
| OPEN, AWAITING_EXPLANATION | OPEN / same | analysis re-run, still met | update numbers and explanation |
| OPEN, AWAITING_EXPLANATION | CONFIRMED | confirmFlag | reason 10–2000; version matches; `markFreeRider`; snapshot Indicators + score |
| OPEN, AWAITING_EXPLANATION | REJECTED | rejectFlag | reason 10–2000; version matches; snapshot Indicators + score |
| OPEN, AWAITING_EXPLANATION | AUTO_CLOSED | analysis re-run, no longer met | actor = system |
| CONFIRMED, REJECTED | OPEN | reopenFlag | Instructor with reason |

Every change writes a `FlagEvent` (actor or system, from, to, reason, time) and, for decisions, `FlagEventIndicator` snapshot rows. Optimistic lock: `UPDATE … WHERE id = ? AND version = ?`.

**Other lifecycles**

| Entity | States |
|---|---|
| Project | OPEN (grouping open ↔ grouping locked) → CLOSED (read-only; by the Instructor, or 30 days after the end date, BR-33) → deleted |
| PeerReviewRound | OPEN → CLOSED (Instructor closes early, or `closesAt` passes); at most one OPEN per Project |
| PeerReviewSubmission | DRAFT ↔ SUBMITTED while the round is open; after close: SUBMITTED counts for I6, DRAFT is discarded |
| GitRepository link | ACTIVE ↔ ACCESS_LOST; unlink keeps synced data |
| SyncRun, AnalysisRun | RUNNING → SUCCEEDED / FAILED; at most one RUNNING per repository / Project; an analysis that fell back to rules is still SUCCEEDED with mode `RULES_ONLY_*` |
| JoinRequest, CommitEmailClaim | PENDING → APPROVED / REJECTED (join requests can also be CANCELLED) |

## 5. Domain events (Observer)

| Event | Published by | Handled by |
|---|---|---|
| `TaskAssignedEvent` | TaskService | NotificationListener → assignee (not when the Leader assigns themselves) |
| `TaskReassignedEvent` | TaskService | NotificationListener → new and previous assignee |
| `TaskSubmittedEvent` | TaskService | NotificationListener → confirmer |
| `TaskReturnedEvent` | TaskService | NotificationListener → assignee |
| `TaskCommentCreatedEvent` | TaskService | NotificationListener → assignee and Group Leader (excluding the commenter) |
| `JoinRequestCreatedEvent` | GroupJoinService | NotificationListener → Group Leader |
| `JoinRequestDecidedEvent` | GroupJoinService | NotificationListener → requesting Student |
| `GitSyncCompletedEvent` | GitSyncService | AnalysisTriggerListener → `runAnalysis(SCHEDULED)` |
| `PeerReviewDeadlineEvent` | PeerReviewService | NotificationListener → Group members who have not submitted (round opened or deadline moved) |
| `RepoAccessLostEvent` | GitSyncService | NotificationListener → Group Leader |
| `FlagRaisedEvent` | ContributionAnalysisService | NotificationListener → Instructors |
| `FlagDecidedEvent` | FlagReviewService | NotificationListener → flagged Student |

## 6. Shared enums

```ts
type Role = 'STUDENT' | 'INSTRUCTOR' | 'ADMIN';
type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE';
type FlagStatus = 'OPEN' | 'AWAITING_EXPLANATION' | 'CONFIRMED' | 'REJECTED' | 'AUTO_CLOSED';
type FlagSource = 'RULE' | 'MODEL' | 'RULE_AND_MODEL';
type AnalysisMode = 'HYBRID' | 'RULES_ONLY_FEW_STUDENTS' | 'RULES_ONLY_MODEL_FAILED';
type AnalysisTrigger = 'SCHEDULED' | 'MANUAL';
type GroupLabel = 'INSUFFICIENT_DATA' | 'TOO_EARLY' | 'WORK_CONCENTRATED';   // one per Group, first that applies in this order
type RunStatus = 'RUNNING' | 'SUCCEEDED' | 'FAILED';
type IndicatorCode = 'I1' | 'I2' | 'I3' | 'I4' | 'I5' | 'I6';
```

## 7. Patterns and principles

| Pattern | Where | Why |
|---|---|---|
| Strategy | `IndicatorCalculator` ×6 | Add or change a formula without touching the engine (NFR-20) |
| Adapter / Facade | Subsystems (`GitHubSubsystem`, `AnomalyDetectionSubsystem`, `LLMSubsystem`) | Hide Octokit, the model library and the LLM API behind one interface; swap with fakes |
| Observer | `EventBus` + listeners | Notifications and sync → analysis without module cycles |
| Repository | `*Repository` over Prisma | Only one layer knows the database |
| Template method | `BaseController`, `BaseRepository` | Shared auth, error mapping, persistence plumbing |

SOLID in practice: controllers only handle HTTP, services only rules, repositories only data (SRP); new detectors or Indicators are new classes (OCP); `FakeGitSource` / `FakeLLMService` substitute anywhere their interface is used (LSP); read and write interfaces are split (`ITaskService` / `ITaskQuery`) (ISP); services depend on interfaces, not on Octokit or Prisma clients of other modules (DIP).
