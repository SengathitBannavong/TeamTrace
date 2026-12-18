---
order: 1
---

# Codebase map

Where things are, and how the code follows [04 Architecture](../../spec/04-architecture.md). Links to files open them on GitHub.

## Repository layout

| Path | What it holds |
|---|---|
| [server/](../../server/) | Express + TypeScript backend: one process, all modules |
| [web/](../../web/) | React + Vite single-page app |
| [db/ddl.sql](../../db/ddl.sql) | The database schema, applied by Docker on first start. Prisma reads it with `db pull` |
| [server/prisma/schema.prisma](../../server/prisma/schema.prisma) | Generated from `db/ddl.sql`; never edit by hand |
| [spec/](../../spec/README.md) | Requirements and design, the source of truth |
| [docs/adr/](../adr/README.md) | Architecture decisions |
| [docs/](../../docs/) | This site (VitePress) |
| [.github/](../../.github/) | CI workflow and the scripts it runs: dependency allowlist, PR conventions |
| [compose.yaml](../../compose.yaml) | Local PostgreSQL 17 |
| [.env.example](../../.env.example) | Every environment variable the app reads |

## How a request travels

```text
Browser ── fetch via web/src/api/client.ts ──► /api/v1/...  (Vite proxies to :3000 in development)
  │
  ▼
server/src/main.ts      builds every repository and service once (composition root)
server/src/app.ts       mounts each module's router under /api/v1, then the error handler
  │
  ▼
controller/   parse params and body with zod, authenticate (JWT cookie), call the service
service/      business rules, permission checks, transactions, publish domain events
repository/   Prisma, the only layer that touches the database
domain/       types and single-object rules (state machines, value checks)
```

- [server/src/main.ts](../../server/src/main.ts) is the only place where concrete classes are created. Tests build the same graph with fake repositories instead (`testing/fakes.ts` in each module).
- [server/src/app.ts](../../server/src/app.ts) takes services as interfaces, so `createApp()` in tests mounts only the routers a test needs.
- Authentication: [common/http/AuthMiddleware.ts](../../server/src/common/http/AuthMiddleware.ts) reads the `teamtrace_session` httpOnly cookie. `requireRole()` checks the role; the relation to a Project or Group is checked in the service.
- Errors: services throw `AppError` from [common/http/errors.ts](../../server/src/common/http/errors.ts). The error handler turns it, and any `ZodError`, into the error body of [spec/07 → Errors](../../spec/07-api.md).
- Events: services publish on [common/event/EventBus.ts](../../server/src/common/event/EventBus.ts), an in-process Observer. `identity/NotificationListener` and `analysis/AnalysisTriggerListener` subscribe to it in `main.ts`; see [Domain events](./backend-analysis.md#domain-events).

## Modules: spec vs code

| Spec module | Folder | State | Talks to other modules through |
|---|---|---|---|
| M1 Identity & Notification | [modules/identity](../../server/src/modules/identity/) | Accounts, sign-in, profile, admin role, lock and user search, notifications | `IAuthService`, `IUserService`, `INotificationService` |
| M2 Project & Team | [modules/project](../../server/src/modules/project/) | Projects with Term, Course and Class Code, Join Code, co-Instructors, Groups, join requests, leader hand-over, grouping lock, leave Group, close (manual and automatic) and delete | `IGroupService` (the spec calls it `IProjectTeamService`), `IProjectService` |
| M3 Task | [modules/task](../../server/src/modules/task/) | CRUD, Kanban, status transitions, comments with links, Complexity Points suggestion | `ITaskService`, `ITaskQuery`, `IPointSuggestionService` |
| M4 Git Integration | [modules/git](../../server/src/modules/git/) | Repository link, GitHub account link (OAuth), scheduled sync | `IGitRepositoryService`, `IGitSyncService`, `IGitDataQuery` |
| M5 Peer Review | [modules/peerreview](../../server/src/modules/peerreview/) | Rounds, draft and submit ratings, progress | `IPeerReviewService`, `IPeerReviewQuery` |
| M6 Contribution Analysis | [modules/analysis](../../server/src/modules/analysis/) | Engine, analysis runs, reports, activity, flags and their review | `IContributionAnalysisService`, `IFlagReviewService` |
| (extra) | [modules/feedback](../../server/src/modules/feedback/) | Instructor feedback to a Group | `IFeedbackService` |
| (support) | [modules/health](../../server/src/modules/health/) | `GET /health`; the template for a new module | `IHealthService` |
| (support) | [modules/seed](../../server/src/modules/seed/) | `npm run seed`: synthetic Projects for the demo and ADR 0002 | none |

Details per module: [Backend modules](./backend.md), [Tasks and LLM](./backend-task.md) and [Analysis and flags](./backend-analysis.md). Endpoint progress: [API endpoints](./endpoints.md).

## Subsystems and infrastructure

| Spec | Code | State |
|---|---|---|
| `subsystem/github` | [server/src/subsystem/github](../../server/src/subsystem/github/) | GitHub App (`GitHubSubsystem` → `GitHubSubsystemController` → `GitHubBoundary`) and OAuth. `Unconfigured*` variants answer 503 when no credentials are set; `Fake*` variants serve tests |
| `subsystem/anomaly` | [server/src/subsystem/anomaly](../../server/src/subsystem/anomaly/) | Isolation Forest (ADR 0001): `AnomalyDetectionSubsystem` → `AnomalyDetectionController` → `IsolationForestBoundary` (100 trees, sample 256) |
| `subsystem/llm` | [server/src/subsystem/llm](../../server/src/subsystem/llm/) | Complexity Points suggestion (UC28, ADR 0006): `LLMSubsystem` → `LLMSubsystemController` → `LLMBoundary`, any OpenAI-compatible Chat Completions API. `FakeLLMService` serves tests. Off unless configured |
| `infrastructure/scheduler` | [infrastructure/scheduler](../../server/src/infrastructure/scheduler/) | node-cron: `SyncScheduler` runs the GitHub sync (`SYNC_CRON`); `ProjectCloseScheduler` closes ended Projects |
| `infrastructure/worker` | none | Not built. The analysis runs in the server process, not in a `worker_threads` worker (ADR 0005 is not yet followed) |

## Web app

The React app in [web/src](../../web/src/) has one folder per concern: `api/` (clients), `auth/`, `pages/` (by role and area), `components/`, `lib/`. Routes and pages: [Frontend](./frontend.md).

## Where the rules are enforced

| Rule | Where |
|---|---|
| Layers and module boundaries | [eslint.config.js](../../eslint.config.js): fails `npm run lint` |
| Allowed dependencies | [.github/scripts/check-deps.mjs](../../.github/scripts/check-deps.mjs) |
| Branch name, `Closes #N`, commit format | [.github/scripts/check-pr.sh](../../.github/scripts/check-pr.sh) |
| Schema and Prisma in sync | `db` job in [.github/workflows/ci.yml](../../.github/workflows/ci.yml) |
| Database invariants (one leader, one pending join request…) | `CHECK` and partial unique indexes in [db/ddl.sql](../../db/ddl.sql) |
| Permission checks | each module's `service/` (never only in the UI) |
