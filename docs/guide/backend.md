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
| controller | [AuthController.ts](../../server/src/modules/identity/controller/AuthController.ts) register, login, logout, me · [UserController.ts](../../server/src/modules/identity/controller/UserController.ts) profile, password, `GET /admin/users`, admin role and lock · [NotificationController.ts](../../server/src/modules/identity/controller/NotificationController.ts) · [schemas.ts](../../server/src/modules/identity/controller/schemas.ts) |
| service | [AuthService.ts](../../server/src/modules/identity/service/AuthService.ts) `IAuthService` (also `verifyToken` for every router) · [UserService.ts](../../server/src/modules/identity/service/UserService.ts) `IUserService` · [TokenService.ts](../../server/src/modules/identity/service/TokenService.ts) JWT · [PasswordHasher.ts](../../server/src/modules/identity/service/PasswordHasher.ts) bcrypt · [NotificationService.ts](../../server/src/modules/identity/service/NotificationService.ts) `INotificationService` · [NotificationListener.ts](../../server/src/modules/identity/service/NotificationListener.ts) |
| repository | [UserRepository.ts](../../server/src/modules/identity/repository/UserRepository.ts) `app_user` · [NotificationRepository.ts](../../server/src/modules/identity/repository/NotificationRepository.ts) |
| domain | [User.ts](../../server/src/modules/identity/domain/User.ts) |

- `GET /admin/users` (`IUserService.listUsers`) lists accounts, filtered by `q` and `role`. An Admin cannot lock their own account, and a lock also stops sessions that are already open.
- `NotificationService` lists the caller's notifications with the unread count (`GET /notifications`, `?unread=true`) and marks one read. It does not create them.
- `NotificationListener` subscribes to the domain events in [Analysis and flags](./backend-analysis.md#domain-events) and writes one notification per recipient: type, Vietnamese message and a link into the web app.
- The seed creates an Admin account (`admin@seed.teamtrace.test`), the only way to get one; see [Getting started](../../README.md).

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

- A Project has a Term (`YYYYS`, S from 1 to 3, e.g. `20261`), a Course Code and a Class Code, set on create and changeable with `PATCH /projects/:projectId`, which also takes the end date.
- Project responses carry `closesAt`: the end date plus 30 days (`closingDate` in `ProjectConfig.ts`). `GET /projects` lists active Projects first, then the archive, newest Term first.
- [ProjectCloseScheduler.ts](../../server/src/infrastructure/scheduler/ProjectCloseScheduler.ts) calls `IProjectService.closeExpiredProjects` at startup and daily at 00:05 Asia/Ho_Chi_Minh. It closes active Projects whose end date is more than 30 days ago (BR-33, [ADR 0007](../adr/0007-close-projects-30-days-after-end-date.md)); running it twice changes nothing.
- Creating a Group, approving a join request and `assignStudent` all read the Student's current Group through [activeMembership.ts](../../server/src/modules/project/repository/activeMembership.ts), which locks their `project_member` row, so two requests at once cannot put them in two Groups (BR-01).
- `GET /projects/:projectId/groups` (`IGroupService.listProjectGroups`) lists a Project's Groups with their members for the Project's Instructors and Students.

## task (M3)

Tasks, the Kanban board, comments and the Complexity Points suggestion: see [Tasks and LLM](./backend-task.md).

## git (M4)

Linking a Group's repository and each Student's GitHub account, and syncing activity.

| Layer | Files |
|---|---|
| controller | [GitController.ts](../../server/src/modules/git/controller/GitController.ts) repository link and sync · [GitAccountController.ts](../../server/src/modules/git/controller/GitAccountController.ts) GitHub OAuth |
| service | [GitRepositoryService.ts](../../server/src/modules/git/service/GitRepositoryService.ts) · [GitSyncService.ts](../../server/src/modules/git/service/GitSyncService.ts) `IGitSyncService` · [GitAccountService.ts](../../server/src/modules/git/service/GitAccountService.ts) · [GitDataQuery.ts](../../server/src/modules/git/service/GitDataQuery.ts) `IGitDataQuery` for the analysis · [GitHubOAuthState.ts](../../server/src/modules/git/service/GitHubOAuthState.ts) |
| repository | [RepositoryLinkRepository.ts](../../server/src/modules/git/repository/RepositoryLinkRepository.ts) · [GitSyncRepository.ts](../../server/src/modules/git/repository/GitSyncRepository.ts) · [GitAccountRepository.ts](../../server/src/modules/git/repository/GitAccountRepository.ts) · [GitDataRepository.ts](../../server/src/modules/git/repository/GitDataRepository.ts) |
| domain | [RepositoryLink.ts](../../server/src/modules/git/domain/RepositoryLink.ts) · [SyncRun.ts](../../server/src/modules/git/domain/SyncRun.ts) · [SyncTarget.ts](../../server/src/modules/git/domain/SyncTarget.ts) · [LinkedGithubAccount.ts](../../server/src/modules/git/domain/LinkedGithubAccount.ts) · [GitSnapshots.ts](../../server/src/modules/git/domain/GitSnapshots.ts) · events |

GitHub is reached only through [subsystem/github](../../server/src/subsystem/github/). The sync is started by [SyncScheduler.ts](../../server/src/infrastructure/scheduler/SyncScheduler.ts) or `POST /groups/:groupId/repository/sync`. Without `GITHUB_APP_ID` and the key path in `.env` the module still starts, the scheduler is not started (the log says `GitHub sync disabled`) and the GitHub-backed endpoints answer 503. A server restart first recovers sync runs that were left running (`startSyncSchedulerAfterRecovery`).

Commits whose author email matches no Student are listed in `GET /groups/:groupId/unattributed-commits`. A Student claims an email with `POST /groups/:groupId/email-claims`, and the Group Leader (the Instructor, when the Leader is the one claiming) decides it through `POST /email-claims/:claimId/approve` and `/reject` (UC12, [GitClaimController.ts](../../server/src/modules/git/controller/GitClaimController.ts) · [GitClaimService.ts](../../server/src/modules/git/service/GitClaimService.ts) · [EmailClaimRepository.ts](../../server/src/modules/git/repository/EmailClaimRepository.ts) · [EmailClaim.ts](../../server/src/modules/git/domain/EmailClaim.ts)).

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

## feedback

Instructor feedback to a Group. The Instructor lists recipients (`GET /projects/:projectId/feedback/recipients`), sends feedback (`POST /groups/:groupId/feedback`) and reads what was sent (`GET /groups/:groupId/feedback`); a Student reads their own with `GET /me/feedback`. [FeedbackService.ts](../../server/src/modules/feedback/service/FeedbackService.ts) publishes `InstructorFeedbackSentEvent`, which becomes a notification.

## analysis (M6)

Analysis runs, reports and flag review have their own page: [Analysis and flags](./backend-analysis.md).

## Seed data

[modules/seed](../../server/src/modules/seed/) generates four running Projects, a new one without Groups and one archived, already analysed Project with Groups, Tasks, Git activity and planted free-riders from a fixed random seed, so IDs are the same after every reseed, plus an Admin, an Instructor and the Students as accounts. How to run it and the sign-in accounts: [Demo and sample data](./demo.md).
