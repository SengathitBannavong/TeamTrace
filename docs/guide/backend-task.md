---
order: 2.2
---

# Tasks and LLM

The `task` module (M3): Tasks, the Kanban board, status changes, comments and the Complexity Points suggestion. Layout: [Backend modules](./backend.md).

| Layer | Files |
|---|---|
| controller | [TaskController.ts](../../server/src/modules/task/controller/TaskController.ts) |
| service | [TaskService.ts](../../server/src/modules/task/service/TaskService.ts) `ITaskService` · [TaskQuery.ts](../../server/src/modules/task/service/TaskQuery.ts) `ITaskQuery` for the analysis · [PointSuggestionService.ts](../../server/src/modules/task/service/PointSuggestionService.ts) `IPointSuggestionService` |
| repository | [TaskRepository.ts](../../server/src/modules/task/repository/TaskRepository.ts) `task`, `task_status_log`, `task_comment`, `task_comment_link` |
| domain | [Task.ts](../../server/src/modules/task/domain/Task.ts) · [TaskTransitions.ts](../../server/src/modules/task/domain/TaskTransitions.ts) state machine · [TaskRules.ts](../../server/src/modules/task/domain/TaskRules.ts) points, deadline · [TaskHistory.ts](../../server/src/modules/task/domain/TaskHistory.ts) · [TaskComment.ts](../../server/src/modules/task/domain/TaskComment.ts) · [TaskEvents.ts](../../server/src/modules/task/domain/TaskEvents.ts) |

- Transitions follow the table in [05 Design §4](../../spec/05-design.md): only the assignee starts and submits; the Leader (or another member when the assignee is the Leader) confirms or returns (BR-10). Done is final (BR-11).
- Each transition locks the row (`SELECT … FOR UPDATE`) and writes one `task_status_log` row in the same transaction, so a double click cannot apply it twice.
- Edits are stored in `task_status_log` as rows whose status does not change, with the changed fields as JSON in `reason`. `ITaskQuery` filters them out for the analysis.

**Comments (UC11).** `GET` and `POST /tasks/:taskId/comments`. A comment has text (1 to 2000 characters) and optional links; `TaskService.addComment` accepts only valid `http` or `https` URLs (`isSafeTaskCommentLink`), each at most 2048 characters. It publishes `TaskCommentCreatedEvent` for the assignee and the Group Leader, except the author.

**Complexity Points suggestion (UC28).** `POST /groups/:groupId/tasks/suggest-points` takes a title and description and returns `{ suggestion }`: points 1, 2, 3 or 5, a reason, and for an estimate above 5 `overFive` with `splitParts`. Only the Group Leader may call it, and not on a closed Project. The call is limited to 10 per user per minute, counted in memory per server process; the 11th gets 429 `RATE_LIMITED`. The suggestion is never stored (BR-28), and any LLM failure returns `suggestion: null` with a message, so the form keeps working.

The LLM is reached through [subsystem/llm](../../server/src/subsystem/llm/): `LLMBoundary` posts to `<LLM_BASE_URL>/chat/completions` with temperature 0.2. `main.ts` builds the service only when `LLM_API_KEY`, `LLM_BASE_URL` and `LLM_MODEL` are all set; otherwise the route is not mounted. `LLM_TIMEOUT_MS` (default 10000) bounds each call.
