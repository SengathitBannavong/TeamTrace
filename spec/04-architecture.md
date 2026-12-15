# 04 · Architecture

## Style

A **layered monolith**: one Express + TypeScript backend process and one React single-page app, one PostgreSQL database (ADR 0004). Scheduled work (GitHub sync) runs inside the backend with node-cron; the CPU-heavy analysis runs in a `worker_threads` worker so requests are never blocked (ADR 0005). No queue, no Redis, no second service.

```
Browser (React SPA)
   │  REST/JSON, JWT in httpOnly cookie
   ▼
Express backend ──────────────────────────────────────────────┐
   Route/Controller (JWT, RBAC, validation)                    │
   Service (business rules, transactions, events)              │  node-cron ─► GitSyncService
   Repository (Prisma) ─► PostgreSQL                           │  worker_threads ─► analysis/engine
   subsystem/github  ─► GitHub API (GitHub App, read-only)     │
   subsystem/anomaly ─► isolation-forest (npm, in process)     │
   subsystem/llm     ─► LLM provider                           │
──────────────────────────────────────────────────────────────┘
```

## Stack (fixed; adding to it needs an ADR)

| Concern | Choice |
|---|---|
| Frontend | React, Vite, shadcn/ui, TypeScript |
| Backend | Node.js, Express, TypeScript |
| Database | PostgreSQL (Neon in production), Prisma client (`prisma db pull` from `db/ddl.sql`) |
| Auth | Email + password (bcrypt), JWT in an httpOnly cookie |
| Validation | zod schemas at controllers |
| GitHub | GitHub App + OAuth via Octokit, read-only |
| Scheduling | node-cron in process; run history in `sync_run` / `analysis_run` tables |
| Analysis | Pure TypeScript engine in `worker_threads`; Isolation Forest from npm `isolation-forest` |
| Tests | Vitest (unit), Supertest (API) |
| Quality | ESLint + Prettier, gitleaks |

## Where the AI sits

The AI feature is the contribution analysis (UC16, UC31): three statistical rules plus an Isolation Forest model, combined into flags. It lives in `modules/analysis` and runs after every GitHub sync or on an Instructor's request. It reads only stored data and writes only analysis results and flag updates. The report pages read those stored results (NFR-01); they never run the model. The model is reached only through `IAnomalyDetector` (`subsystem/anomaly`), so a failure falls back to rules only (NFR-17). Flags are always explained from Indicators and always need an Instructor decision (ADR 0001). The optional LLM point suggestion (UC28) sits behind `ILLMService` (`subsystem/llm`) and stores nothing (ADR 0006).

## Package layout

```
web/src/
├── pages/            task/ (TaskBoardPage, TaskDetailPage, TaskFormSheet) · report/ · flag/ · …
└── api/              ApiClient (REST, sends the JWT cookie)

server/src/
├── common/
│   ├── domain/       BaseEntity, shared enums
│   ├── http/         BaseController, AuthMiddleware (JWT + RBAC), error mapping
│   ├── persistence/  BaseRepository (wraps Prisma)
│   └── event/        EventBus, DomainEvent, DomainEventListener (Observer)
├── modules/
│   ├── identity/     M1  User, Notification
│   ├── project/      M2  Project, ProjectMember, Group, GroupMember, JoinRequest
│   ├── task/         M3  Task, TaskStatusLog, TaskComment, PointSuggestionService
│   ├── git/          M4  GitRepository, Commit, PullRequest, PRReview, SyncRun, CommitEmailClaim
│   ├── peerreview/   M5  PeerReviewRound, PeerReviewSubmission, PeerRating
│   ├── feedback/     M6  InstructorFeedback (UC34, its own folder so analysis/ holds only the analysis)
│   └── analysis/     M6  AnalysisRun, GroupResult, MemberScore, IndicatorValue, ContributionFlag, FlagEvent, Explanation
│       └── engine/       pure computation (IndicatorCalculator ×6, FlagDetector ×2, AnalysisEngine)
├── subsystem/
│   ├── github/       IGitSource, GitHubSubsystem, GitHubSubsystemController, GitHubBoundary, FakeGitSource
│   ├── anomaly/      IAnomalyDetector, AnomalyDetectionSubsystem, AnomalyDetectionController, IsolationForestBoundary
│   └── llm/          ILLMService, LLMSubsystem, LLMSubsystemController, LLMBoundary, FakeLLMService
└── infrastructure/
    ├── scheduler/    SyncScheduler, ProjectCloseScheduler (node-cron)
    └── worker/       AnalysisWorker (worker_threads)
```

Every module has the same four sub-packages:

| Sub-package | Layer | Holds | May depend on |
|---|---|---|---|
| `controller` | Route / Controller | Request handling, schema validation, permission check, error mapping | its own `service` |
| `service` | Service | Business rules, transactions, events; implements the module's interfaces | `domain`, `repository`, **interfaces** of other modules |
| `repository` | Repository | Database access — the only place that calls Prisma | `domain`, `common/persistence` |
| `domain` | Entity | Entity classes, enums, single-object rules (e.g. allowed state transitions) | `common/domain` |

## Dependency rules

- A module talks to another module only through an interface exported by that module's `service` package.
- No cycles. `analysis` depends on `project`, `task`, `git`, `peerreview` (through `IProjectTeamService`, `ITaskQuery`, `IGitDataQuery`, `IPeerReviewQuery`); nothing depends on `analysis`.
- `git` does not know `analysis`: after a sync, `GitSyncService` publishes `GitSyncCompletedEvent` and `AnalysisTriggerListener` starts the analysis.
- `analysis/engine` depends only on `common/domain` and `IAnomalyDetector`; it never touches the database, HTTP or the event bus.
- Notifications: modules publish events; `NotificationListener` in `identity` turns them into `Notification` rows.

```
task ──► project (IProjectTeamService)        git ──► project, subsystem/github (IGitSource)
task ──► subsystem/llm (ILLMService)          peerreview ──► project
analysis ──► project, task (ITaskQuery), git (IGitDataQuery), peerreview (IPeerReviewQuery)
analysis/engine ──► subsystem/anomaly (IAnomalyDetector)
infrastructure/scheduler ──► git (IGitSyncService)
identity ◄── events from task, git, analysis
```

## Components (subsystems of the business)

| Code | Component | Module | Provides |
|---|---|---|---|
| SS1 | Identity & Notification | M1 | `IAuthService`, `INotificationService` |
| SS2 | Project & Team | M2 | `IProjectTeamService` |
| SS3 | Task | M3 | `ITaskService`, `ITaskQuery` |
| SS4 | Git Integration | M4 | `IGitSyncService`, `IGitDataQuery` |
| SS5 | Peer Review | M5 | `IPeerReviewQuery` |
| SS6 | Contribution Analysis (AI) | M6 | `IContributionAnalysisService`, `IFlagReviewService` |

Interfaces are specified in `05-design.md`.
