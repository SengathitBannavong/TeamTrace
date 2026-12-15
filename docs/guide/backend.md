---
order: 2
---

# Backend modules

Each module in `server/src/modules/<name>/` has the four layers of [04 Architecture](../../spec/04-architecture.md): `controller` → `service` → `repository` → `domain`. Tests sit next to the code and use the fakes in `testing/`. Endpoints per module: [API endpoints](./endpoints.md).

## Writing a new module or story

1. Read the issue and the FR / BR / UC it cites, then the endpoint in [spec/07-api.md](../../spec/07-api.md).
2. Copy the layout of [modules/health](../../server/src/modules/health/). For a module with permissions and tests, [modules/task](../../server/src/modules/task/) is the most complete example.
3. Need data from another module? Add a method to that module's **service interface** (as `task` does with `IGroupService.listActiveMembers`) instead of importing its repository.
4. Wire the repository and service in [main.ts](../../server/src/main.ts), and the router in [app.ts](../../server/src/app.ts).
5. Test through `createApp()` with Supertest and a fake repository: happy path, 401, 403, 404 and every 409 rule.

## identity (M1)

Accounts, sessions and the profile.

| Layer | Files |
|---|---|
| controller | [AuthController.ts](../../server/src/modules/identity/controller/AuthController.ts) register, login, logout, me · [UserController.ts](../../server/src/modules/identity/controller/UserController.ts) profile, password, admin role and lock · [schemas.ts](../../server/src/modules/identity/controller/schemas.ts) |
| service | [AuthService.ts](../../server/src/modules/identity/service/AuthService.ts) `IAuthService` (also `verifyToken` for every router) · [UserService.ts](../../server/src/modules/identity/service/UserService.ts) `IUserService` · [TokenService.ts](../../server/src/modules/identity/service/TokenService.ts) JWT · [PasswordHasher.ts](../../server/src/modules/identity/service/PasswordHasher.ts) bcrypt |
| repository | [UserRepository.ts](../../server/src/modules/identity/repository/UserRepository.ts) `app_user` |
| domain | [User.ts](../../server/src/modules/identity/domain/User.ts) |

Not built yet: notifications (`NotificationListener` subscribing to the domain events below).

## project (M2)

Projects, Join Codes, co-Instructors, Groups and join requests.

| Layer | Files |
|---|---|
| controller | [ProjectController.ts](../../server/src/modules/project/controller/ProjectController.ts) · [co-instructor.controller.ts](../../server/src/modules/project/controller/co-instructor.controller.ts) · [GroupManagementController.ts](../../server/src/modules/project/controller/GroupManagementController.ts) · [GroupJoinController.ts](../../server/src/modules/project/controller/GroupJoinController.ts) · [projectSchemas.ts](../../server/src/modules/project/controller/projectSchemas.ts) |
| service | [ProjectService.ts](../../server/src/modules/project/service/ProjectService.ts) `IProjectService` · [GroupService.ts](../../server/src/modules/project/service/GroupService.ts) `IGroupService` · [GroupJoinService.ts](../../server/src/modules/project/service/GroupJoinService.ts) · [co-instructor.service.ts](../../server/src/modules/project/service/co-instructor.service.ts) · [JoinCodeGenerator.ts](../../server/src/modules/project/service/JoinCodeGenerator.ts) |
| repository | [ProjectRepository.ts](../../server/src/modules/project/repository/ProjectRepository.ts) · [GroupRepository.ts](../../server/src/modules/project/repository/GroupRepository.ts) · [JoinRequestRepository.ts](../../server/src/modules/project/repository/JoinRequestRepository.ts) · [co-instructor.repository.ts](../../server/src/modules/project/repository/co-instructor.repository.ts) |
| domain | [ProjectConfig.ts](../../server/src/modules/project/domain/ProjectConfig.ts) · [Group.ts](../../server/src/modules/project/domain/Group.ts) · [JoinRequest.ts](../../server/src/modules/project/domain/JoinRequest.ts) · [co-instructor.ts](../../server/src/modules/project/domain/co-instructor.ts) |

**`IGroupService` is how other modules ask about Groups.** `getGroupAccess(groupId, userId)` returns the caller's role in the Group (`LEADER`, `MEMBER`, `INSTRUCTOR`) or `null` when they have no relation, which services report as 404 so the Group's existence does not leak. `task` and `git` both use it.

`IGroupService` also covers leader hand-over (`transferLeader`, UC06), the grouping lock and moving Students (`setGroupingLock`, `assignStudent`, UC23) and leaving a Group (`leaveGroup`, UC26). `IProjectService.closeProject` and `deleteProject` close and delete a Project.

Not built yet: Term, Course Code, Class Code and the automatic close 30 days after the end date (BR-33, [ADR 0007](../adr/0007-close-projects-30-days-after-end-date.md)).

## task (M3)

Tasks, the Kanban board and status changes.

| Layer | Files |
|---|---|
| controller | [TaskController.ts](../../server/src/modules/task/controller/TaskController.ts) |
| service | [TaskService.ts](../../server/src/modules/task/service/TaskService.ts) `ITaskService` · [TaskQuery.ts](../../server/src/modules/task/service/TaskQuery.ts) `ITaskQuery` for the analysis |
| repository | [TaskRepository.ts](../../server/src/modules/task/repository/TaskRepository.ts) `task`, `task_status_log` |
| domain | [Task.ts](../../server/src/modules/task/domain/Task.ts) · [TaskTransitions.ts](../../server/src/modules/task/domain/TaskTransitions.ts) state machine · [TaskRules.ts](../../server/src/modules/task/domain/TaskRules.ts) points, deadline · [TaskHistory.ts](../../server/src/modules/task/domain/TaskHistory.ts) · [TaskEvents.ts](../../server/src/modules/task/domain/TaskEvents.ts) |

- Transitions follow the table in [05 Design §4](../../spec/05-design.md): only the assignee starts and submits; the Leader (or another member when the assignee is the Leader) confirms or returns (BR-10). Done is final (BR-11).
- Each transition locks the row (`SELECT … FOR UPDATE`) and writes one `task_status_log` row in the same transaction, so a double click cannot apply it twice.
- Edits are stored in `task_status_log` as rows whose status does not change, with the changed fields as JSON in `reason`. `ITaskQuery` filters them out for the analysis.

Not built yet: comments (UC11), Complexity Points suggestion (UC28, through `subsystem/llm`).

## git (M4)

Linking a Group's repository and each Student's GitHub account, and syncing activity.

| Layer | Files |
|---|---|
| controller | [GitController.ts](../../server/src/modules/git/controller/GitController.ts) repository link and sync · [GitAccountController.ts](../../server/src/modules/git/controller/GitAccountController.ts) GitHub OAuth |
| service | [GitRepositoryService.ts](../../server/src/modules/git/service/GitRepositoryService.ts) · [GitSyncService.ts](../../server/src/modules/git/service/GitSyncService.ts) `IGitSyncService` · [GitAccountService.ts](../../server/src/modules/git/service/GitAccountService.ts) · [GitDataQuery.ts](../../server/src/modules/git/service/GitDataQuery.ts) `IGitDataQuery` for the analysis · [GitHubOAuthState.ts](../../server/src/modules/git/service/GitHubOAuthState.ts) |
| repository | [RepositoryLinkRepository.ts](../../server/src/modules/git/repository/RepositoryLinkRepository.ts) · [GitSyncRepository.ts](../../server/src/modules/git/repository/GitSyncRepository.ts) · [GitAccountRepository.ts](../../server/src/modules/git/repository/GitAccountRepository.ts) · [GitDataRepository.ts](../../server/src/modules/git/repository/GitDataRepository.ts) |
| domain | [RepositoryLink.ts](../../server/src/modules/git/domain/RepositoryLink.ts) · [SyncRun.ts](../../server/src/modules/git/domain/SyncRun.ts) · [SyncTarget.ts](../../server/src/modules/git/domain/SyncTarget.ts) · [LinkedGithubAccount.ts](../../server/src/modules/git/domain/LinkedGithubAccount.ts) · [GitSnapshots.ts](../../server/src/modules/git/domain/GitSnapshots.ts) · events |

GitHub is reached only through [subsystem/github](../../server/src/subsystem/github/). The sync is started by [SyncScheduler.ts](../../server/src/infrastructure/scheduler/SyncScheduler.ts) or `POST /groups/:groupId/repository/sync`. Without GitHub credentials in `.env` the module still starts and the GitHub-backed endpoints answer 503.

Not built yet: unattributed commit claims (UC12).

## peerreview (M5)

Peer Review rounds and the ratings Students give each other.

| Layer | Files |
|---|---|
| controller | [PeerReviewController.ts](../../server/src/modules/peerreview/controller/PeerReviewController.ts) · [peerReviewSchemas.ts](../../server/src/modules/peerreview/controller/peerReviewSchemas.ts) |
| service | [PeerReviewService.ts](../../server/src/modules/peerreview/service/PeerReviewService.ts) `IPeerReviewService` |
| repository | [PeerReviewRepository.ts](../../server/src/modules/peerreview/repository/PeerReviewRepository.ts) |
| domain | [PeerReview.ts](../../server/src/modules/peerreview/domain/PeerReview.ts) |

- The Instructor opens, extends and closes a round for a Project (`openRound`, `extendRound`, `closeRound`) and follows `getProgress`.
- A Student saves a draft with `saveDraft`, then `submit` once every other member is rated. Both are refused after the round closes or when the Project is closed.

## analysis (M6)

Only the pure engine exists so far, in [modules/analysis/engine](../../server/src/modules/analysis/engine/): [indicators.ts](../../server/src/modules/analysis/engine/indicators.ts) (I1–I6 as multiples of Fair Share, BR-15) and [contributionScore.ts](../../server/src/modules/analysis/engine/contributionScore.ts) (weighted score with dropped Indicators, BR-16). It has no database, HTTP or event bus access, so it is tested directly. The rules for it are in [08 AI feature](../../spec/08-ai-feature.md).

Not built yet: `ContributionAnalysisService`, flags and their review, reports, the anomaly subsystem, the worker thread.

## Domain events

| Event | Published by | Meant for |
|---|---|---|
| `TaskAssignedEvent`, `TaskReassignedEvent` | `TaskService` create / update | Notify the assignee (and the previous one) |
| `TaskSubmittedEvent` | `TaskService.submitForReview` | Notify the confirmer |
| `TaskReturnedEvent` | `TaskService.returnTask` | Notify the assignee |
| `GitSyncCompletedEvent` | `GitSyncService` | Start the analysis |
| `RepoAccessLostEvent` | `GitSyncService` | Notify the Group Leader |

No listener subscribes yet; see [05 Design §5](../../spec/05-design.md).

## Seed data

[modules/seed](../../server/src/modules/seed/) generates two Projects with Groups, Tasks, Git activity and planted free-riders from a fixed random seed, so IDs are the same after every reseed. How to run it and the sign-in accounts: [Getting started](../../README.md).
