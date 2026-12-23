---
order: 3
---

# Frontend

React 19 + Vite + Tailwind 4 + shadcn/ui, in [web/src](../../web/src/). UI text is in Vietnamese.

## Layout

| Path | What it holds |
|---|---|
| [main.tsx](../../web/src/main.tsx) | All routes. Routes inside `RequireAuth roles={[…]}` are limited to that role |
| [api/](../../web/src/api/) | One file per backend area (see below). Every call goes through [api/client.ts](../../web/src/api/client.ts); `fetch` anywhere else fails lint |
| [auth/](../../web/src/auth/) | `AuthContext` (current user from `GET /auth/me`), `RequireAuth`, role → home page |
| [pages/](../../web/src/pages/) | One folder per area: `student/`, `instructor/`, `admin/`, `group/`, `task/`, `dev/` |
| [components/](../../web/src/components/) | Shared TeamTrace components and the app shell |
| [components/ui/](../../web/src/components/ui/) | shadcn/ui primitives. Add more with `npx shadcn@latest add <name>` in `web/` |
| [lib/](../../web/src/lib/) | Pure helpers with unit tests: `date`, `task`, `flag`, `indicator`, `report`, `project`, `peerReview`… |

## API clients

| File | Backend area |
|---|---|
| [auth.ts](../../web/src/api/auth.ts), [users.ts](../../web/src/api/users.ts) | Sign-in, profile, password |
| [admin.ts](../../web/src/api/admin.ts) | `GET /admin/users`, role and lock |
| [projects.ts](../../web/src/api/projects.ts) | Projects: list, create, update, join, close, delete, grouping lock, assign Student, leave Group |
| [groups.ts](../../web/src/api/groups.ts) | `GET /projects/:projectId/groups`, create Group, join requests |
| [git.ts](../../web/src/api/git.ts) | Repository link and sync; `githubAccountApi` for the GitHub account link |
| [task.ts](../../web/src/api/task.ts) | Tasks, status changes, comments, `suggestPoints` |
| [peerReview.ts](../../web/src/api/peerReview.ts) | Rounds, progress, my submission |
| [feedback.ts](../../web/src/api/feedback.ts) | Instructor feedback |
| [report.ts](../../web/src/api/report.ts) | Analysis runs, Project, Group and member reports, activity, `/me/reports` |
| [flags.ts](../../web/src/api/flags.ts) | Flag list, detail, decisions, explanations, `/me/flags` |
| [notifications.ts](../../web/src/api/notifications.ts) | List with unread count, mark read |

The server answers errors in English. `api()` in [client.ts](../../web/src/api/client.ts) replaces the text with the Vietnamese one from [errorMessage.ts](../../web/src/api/errorMessage.ts), chosen by `reason`, field or code. Add a line there when the server gets a new `reason`.

## Routes

Everyone signed in:

| Route | Page | Shows |
|---|---|---|
| `/login` | [LoginPage.tsx](../../web/src/pages/LoginPage.tsx) | Sign-in (no session needed) |
| `/register` | [RegisterPage.tsx](../../web/src/pages/RegisterPage.tsx) | Create a Student account (no session needed) |
| `/` | `RoleHomeRedirect` | Redirects to the role's home |
| `/notifications` | [NotificationsPage.tsx](../../web/src/pages/NotificationsPage.tsx) | Notifications, mark as read |
| `/profile` | [ProfilePage.tsx](../../web/src/pages/ProfilePage.tsx) | Profile, password, GitHub account link |
| `/groups/:groupId/repository` | [GroupRepositoryPage.tsx](../../web/src/pages/group/GroupRepositoryPage.tsx) | Link or unlink the repository, sync now, sync status |
| `/groups/:groupId/tasks` | [TaskBoardPage.tsx](../../web/src/pages/task/TaskBoardPage.tsx) | Kanban, task form with points suggestion, detail, comments, return with reason |
| `/dev/ui` | [UiKitPage.tsx](../../web/src/pages/dev/UiKitPage.tsx) | Every shared component; development builds only |
| `*` | [NotFoundPage.tsx](../../web/src/pages/NotFoundPage.tsx) | Not found, with a link home |

The Group pages sit outside the role guards on purpose: Instructors and Students both open them, and the server answers 403 / 404 for anyone else.

Student (`RequireAuth roles={['STUDENT']}`):

| Route | Page | Shows |
|---|---|---|
| `/student` | [StudentHomePage.tsx](../../web/src/pages/student/StudentHomePage.tsx) | Join a Project with a Join Code, my Projects |
| `/student/groups` | [StudentGroupsPage.tsx](../../web/src/pages/student/StudentGroupsPage.tsx) | My Projects and Groups |
| `/student/projects/:projectId/groups` | [ProjectGroupsPage.tsx](../../web/src/pages/group/ProjectGroupsPage.tsx) | Groups of a Project, join requests, create a Group |
| `/student/feedback` | [StudentFeedbackPage.tsx](../../web/src/pages/student/StudentFeedbackPage.tsx) | Feedback from Instructors |
| `/student/peer-review` | [StudentPeerReviewPage.tsx](../../web/src/pages/student/StudentPeerReviewPage.tsx) | Open rounds, draft and submit ratings |
| `/student/indicators` | [StudentIndicatorsPage.tsx](../../web/src/pages/student/StudentIndicatorsPage.tsx) | My Indicators, score and flags |
| `/student/groups/:groupId/indicators` | [LeaderGroupIndicatorsPage.tsx](../../web/src/pages/student/LeaderGroupIndicatorsPage.tsx) | Group Leader: objective Indicators of the Group |
| `/student/flags` | [StudentFlagsPage.tsx](../../web/src/pages/student/StudentFlagsPage.tsx) | My flags |
| `/student/flags/:flagId` | [StudentFlagPage.tsx](../../web/src/pages/student/StudentFlagPage.tsx) | A flag, the Instructor's request, my explanations, send an explanation |

Instructor (`RequireAuth roles={['INSTRUCTOR']}`):

| Route | Page | Shows |
|---|---|---|
| `/instructor` | [InstructorHomePage.tsx](../../web/src/pages/instructor/InstructorHomePage.tsx) | My Projects (create, edit, close, delete) |
| `/instructor/archive` | [InstructorHomePage.tsx](../../web/src/pages/instructor/InstructorHomePage.tsx) | Closed Projects by Term (FR46), read-only |
| `/instructor/flags` | [InstructorPendingFlagsPage.tsx](../../web/src/pages/instructor/InstructorPendingFlagsPage.tsx) | Undecided flags of every active Project |
| `/instructor/projects/:projectId` | [InstructorProjectPage.tsx](../../web/src/pages/instructor/InstructorProjectPage.tsx) | Project report, run an analysis |
| `/instructor/projects/:projectId/groups/:groupId` | [InstructorGroupPage.tsx](../../web/src/pages/instructor/InstructorGroupPage.tsx) | Indicator comparison and activity per day |
| `/instructor/projects/:projectId/groups/:groupId/members/:memberId` | [InstructorStudentPage.tsx](../../web/src/pages/instructor/InstructorStudentPage.tsx) | Score, Indicators, flag and received Peer Review |
| `/instructor/projects/:projectId/flags` | [InstructorFlagsPage.tsx](../../web/src/pages/instructor/InstructorFlagsPage.tsx) | Flags of the Project |
| `/instructor/projects/:projectId/flags/:flagId` | [InstructorFlagPage.tsx](../../web/src/pages/instructor/InstructorFlagPage.tsx) | Review: confirm, reject, reopen, request an explanation; history |
| `/instructor/projects/:projectId/feedback` | [InstructorFeedbackPage.tsx](../../web/src/pages/instructor/InstructorFeedbackPage.tsx) | Send feedback to a Group, sent feedback |
| `/instructor/projects/:projectId/grouping` | [InstructorGroupingPage.tsx](../../web/src/pages/instructor/InstructorGroupingPage.tsx) | Grouping lock, move Students |
| `/instructor/projects/:projectId/peer-review` | [InstructorPeerReviewPage.tsx](../../web/src/pages/instructor/InstructorPeerReviewPage.tsx) | Open, extend and close rounds, progress |

Admin (`RequireAuth roles={['ADMIN']}`): `/admin`, [AdminHomePage.tsx](../../web/src/pages/admin/AdminHomePage.tsx), searches accounts and changes role or lock.

## Sidebar menu

[AppLayout.tsx](../../web/src/components/AppLayout.tsx) builds the sidebar from one `NAV` table per role. Rule from #151: it lists only screens that exist, and whoever builds a new screen adds its entry in the same pull request. Routes that need an id (flags, member reports) are reached from a page, not from the menu. For an Instructor the menu also lists the first five active Projects, and everything inside one is a tab: [InstructorProjectLayout.tsx](../../web/src/pages/instructor/InstructorProjectLayout.tsx) shows the Project header and its tabs (overview, flags, grouping, Peer Review, feedback). The sidebar also holds the notification link with the unread count (refreshed on each route change, no polling), the profile link and sign-out. An unknown path shows the not-found page.

## Shared components

Use these instead of new markup; `/dev/ui` shows each one.

| Component | Use |
|---|---|
| [AppLayout](../../web/src/components/AppLayout.tsx) | Sidebar per role; a menu button and sheet below the `md` breakpoint |
| [TaskCard](../../web/src/components/TaskCard.tsx), [TaskStatusBadge](../../web/src/components/TaskStatusBadge.tsx) | Task on the board; `action` slot for buttons, `overdue` styling |
| [ConfirmDialog](../../web/src/components/ConfirmDialog.tsx) | Every destructive action |
| [EmptyState](../../web/src/components/EmptyState.tsx) | Empty lists |
| [FlagBadge](../../web/src/components/FlagBadge.tsx), [IndicatorBar](../../web/src/components/IndicatorBar.tsx), [StatCard](../../web/src/components/StatCard.tsx), [AiNotice](../../web/src/components/AiNotice.tsx) | Contribution reports (M6) |
| [SyncStatus](../../web/src/components/SyncStatus.tsx) | Last GitHub sync of a repository |

## Conventions

- UI-R1: show Git activity by day only (`formatDate`, dd/MM/yyyy), never a time.
- UI-R2: every screen that shows a flag keeps the `AiNotice` callout, and it cannot be dismissed.
- UI-R5: red and the word "Free-rider" only for a flag an Instructor confirmed; Students get `FlagStatusBadge viewer="student"`, which names the decision in neutral words.
- Dates are shown with `formatDate` from [lib/date.ts](../../web/src/lib/date.ts) (dd/MM/yyyy). Deadlines are the end of the chosen day in Asia/Ho_Chi_Minh.
- Errors from the server arrive as `ApiError` (`status`, `code`, `details`). Turn them into a sentence that says what happened and what to do; see `explainTaskError` in [lib/task.ts](../../web/src/lib/task.ts).
- Toasts use `sonner`. After an action, replace the item in state with the one the server returns rather than reloading the page.
- Never decide permissions in the UI alone: hide buttons for clarity, and rely on the server's 403.
- `VITE_API_BASE_URL` in `.env` must stay `/api/v1` for local development, so requests go through the Vite proxy and the session cookie is sent.
