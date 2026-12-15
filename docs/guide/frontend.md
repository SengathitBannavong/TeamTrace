---
order: 3
---

# Frontend

React 19 + Vite + Tailwind 4 + shadcn/ui, in [web/src](../../web/src/). UI text is in Vietnamese.

## Layout

| Path | What it holds |
|---|---|
| [main.tsx](../../web/src/main.tsx) | All routes. Routes inside `RequireAuth roles={[…]}` are limited to that role |
| [api/](../../web/src/api/) | One file per backend area (`auth`, `users`, `projects`, `git`, `task`, `peerReview`). Every call goes through [api/client.ts](../../web/src/api/client.ts); `fetch` anywhere else fails lint |
| [auth/](../../web/src/auth/) | `AuthContext` (current user from `GET /auth/me`), `RequireAuth`, role → home page |
| [pages/](../../web/src/pages/) | One folder per area: `student/`, `instructor/`, `admin/`, `group/`, `task/`, `dev/` |
| [components/](../../web/src/components/) | Shared TeamTrace components and the app shell |
| [components/ui/](../../web/src/components/ui/) | shadcn/ui primitives. Add more with `npx shadcn@latest add <name>` in `web/` |
| [lib/](../../web/src/lib/) | Pure helpers with unit tests: `date`, `task`, `flag`, `indicator` |

## Routes

| Route | Page | Who |
|---|---|---|
| `/login` | [LoginPage.tsx](../../web/src/pages/LoginPage.tsx) | Everyone |
| `/` | redirects to the role's home | Signed in |
| `/profile` | [ProfilePage.tsx](../../web/src/pages/ProfilePage.tsx) | Signed in |
| `/student` | [StudentHomePage.tsx](../../web/src/pages/student/StudentHomePage.tsx): join a Project with a Join Code, my Projects | Student |
| `/instructor` | [InstructorHomePage.tsx](../../web/src/pages/instructor/InstructorHomePage.tsx): my Projects, close and delete a Project | Instructor |
| `/admin` | [AdminHomePage.tsx](../../web/src/pages/admin/AdminHomePage.tsx) (placeholder) | Admin |
| `/groups/:groupId/repository` | [GroupRepositoryPage.tsx](../../web/src/pages/group/GroupRepositoryPage.tsx) | Group members, Instructors (server decides) |
| `/groups/:groupId/tasks` | [TaskBoardPage.tsx](../../web/src/pages/task/TaskBoardPage.tsx): Kanban, create, edit, delete, status buttons | Group members, Instructors (server decides) |
| `/dev/ui` | [UiKitPage.tsx](../../web/src/pages/dev/UiKitPage.tsx): every shared component | Development only |

The Group pages sit outside the role guards on purpose: Instructors and Students both open them, and the server answers 403 / 404 for anyone else. Several sidebar links in [AppLayout.tsx](../../web/src/components/AppLayout.tsx) point at pages that are not built yet. Peer Review has an API client ([api/peerReview.ts](../../web/src/api/peerReview.ts)) but no page yet.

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

- Dates are shown with `formatDate` from [lib/date.ts](../../web/src/lib/date.ts) (dd/MM/yyyy). Deadlines are the end of the chosen day in Asia/Ho_Chi_Minh.
- Errors from the server arrive as `ApiError` (`status`, `code`, `details`). Turn them into a sentence that says what happened and what to do; see `explainTaskError` in [lib/task.ts](../../web/src/lib/task.ts).
- Toasts use `sonner`. After an action, replace the item in state with the one the server returns rather than reloading the page.
- Never decide permissions in the UI alone: hide buttons for clarity, and rely on the server's 403.
- `VITE_API_BASE_URL` in `.env` must stay `/api/v1` for local development, so requests go through the Vite proxy and the session cookie is sent.
