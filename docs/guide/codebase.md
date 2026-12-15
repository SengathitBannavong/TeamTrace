---
order: 1
---

# Codebase map

Where things are, and how the code follows (or does not yet follow) [04 Architecture](../../spec/04-architecture.md). Links to files open them on GitHub.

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
- Events: services publish on [common/event/EventBus.ts](../../server/src/common/event/EventBus.ts), an in-process Observer. No listener is subscribed yet; the notification module will be the first.

## Modules: spec vs code

| Spec module | Folder | State | Talks to other modules through |
|---|---|---|---|
| M1 Identity & Notification | [modules/identity](../../server/src/modules/identity/) | Accounts, sign-in, profile, admin role and lock. Notifications not built | `IAuthService`, `IUserService` |
| M2 Project & Team | [modules/project](../../server/src/modules/project/) | Projects, Join Code, co-Instructors, Groups, join requests, leader hand-over, grouping lock, leave Group, close and delete Project. Term and auto-close not built | `IGroupService` (the spec calls it `IProjectTeamService`), `IProjectService` |
| M3 Task | [modules/task](../../server/src/modules/task/) | CRUD, Kanban, status transitions with `task_status_log` | `ITaskService`, `ITaskQuery` |
| M4 Git Integration | [modules/git](../../server/src/modules/git/) | Repository link, GitHub account link (OAuth), scheduled sync | `IGitRepositoryService`, `IGitSyncService`, `IGitDataQuery` |
| M5 Peer Review | [modules/peerreview](../../server/src/modules/peerreview/) | Rounds, draft and submit ratings, progress | `IPeerReviewService` |
| M6 Contribution Analysis | [modules/analysis](../../server/src/modules/analysis/) | Pure engine only: Indicators and Contribution Score | — |
| (support) | [modules/health](../../server/src/modules/health/) | `GET /health`; the template for a new module | `IHealthService` |
| (support) | [modules/seed](../../server/src/modules/seed/) | `npm run seed`: synthetic Projects for the demo and ADR 0002 | — |

Details per module: [Backend modules](./backend.md). Endpoint progress: [API endpoints](./endpoints.md).

## Subsystems and infrastructure

| Spec | Code | State |
|---|---|---|
| `subsystem/github` | [server/src/subsystem/github](../../server/src/subsystem/github/) | GitHub App (`GitHubSubsystem` → `GitHubSubsystemController` → `GitHubBoundary`) and OAuth. `Unconfigured*` variants answer 503 when no credentials are set; `Fake*` variants serve tests |
| `subsystem/anomaly` | — | Not started (Isolation Forest, ADR 0001) |
| `subsystem/llm` | — | Not started (UC28, ADR 0006) |
| `infrastructure/scheduler` | [SyncScheduler.ts](../../server/src/infrastructure/scheduler/SyncScheduler.ts) | node-cron runs the GitHub sync (`SYNC_CRON`) |
| `infrastructure/worker` | — | Not started (analysis in `worker_threads`, ADR 0005) |

## Where the rules are enforced

| Rule | Where |
|---|---|
| Layers and module boundaries | [eslint.config.js](../../eslint.config.js): fails `npm run lint` |
| Allowed dependencies | [.github/scripts/check-deps.mjs](../../.github/scripts/check-deps.mjs) |
| Branch name, `Closes #N`, commit format | [.github/scripts/check-pr.sh](../../.github/scripts/check-pr.sh) |
| Schema and Prisma in sync | `db` job in [.github/workflows/ci.yml](../../.github/workflows/ci.yml) |
| Database invariants (one leader, one pending join request…) | `CHECK` and partial unique indexes in [db/ddl.sql](../../db/ddl.sql) |
| Permission checks | each module's `service/` (never only in the UI) |
