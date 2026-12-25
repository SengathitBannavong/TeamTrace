# AGENTS.md

Context for every contributor, human or AI agent. Read this file first, then the parts of `spec/` your issue touches.

## What TeamTrace is

A web app for university group projects. Instructors create a Project, Students form Groups and manage Tasks on a Kanban board, the system pulls commits, pull requests and reviews from each Group's GitHub repository (read-only), and Students rate each other in Peer Review rounds. From these three sources the system computes six Indicators and a Contribution Score per Student, and raises a **Contribution Flag** when a Student's contribution is far below their Fair Share. A flag is a request for the Instructor to look, never a verdict: only an Instructor can confirm a Student as a Free-rider.

Course: IT4490 Software Design and Construction, term 20261, Topic 01. Team of five.

## Read before you code

| You are working on | Read |
|---|---|
| Anything | `spec/00-context.md` (terms), `spec/01-scope.md` (what is in and out) |
| A user story | its GitHub issue (acceptance criteria) + the FR / BR / UC it cites in `spec/02-requirements.md`, `spec/03-use-cases.md` |
| Backend code | `spec/04-architecture.md`, `spec/05-design.md` |
| Database | `spec/06-database.md`, `db/ddl.sql` |
| An endpoint | `spec/07-api.md` |
| Indicators, rules, model, flags | `spec/08-ai-feature.md`, `docs/adr/0001`, `0004` |

If the spec and the code disagree, the spec wins; if the spec is wrong, fix the spec in the same PR and say so in the PR description. The course report (Google Doc) is written from the same content; IDs (FR, NFR, BR, UC, US) are identical.

## Scope rules (do not drift)

- Build only what an issue asks for. No issue, no code: open an issue or ask first.
- Out of scope for the MVP (`spec/01-scope.md`): automatic group assignment, chat or forums, file upload (links only), time tracking, email notifications, GitLab or other Git hosts, more than one repository per Group, LLM analysis of commit content. UC28 (LLM Complexity Points suggestion) is in scope (Should) but only suggests points; it never feeds the Indicators (BR-28).
- Do not add a dependency, service, queue, cache or framework that the spec does not name. The stack is fixed in `spec/04-architecture.md`.
- Do not rename domain terms. Use the words in `spec/00-context.md` exactly (Project, Group, Group Leader, Task, Complexity Points, Indicator, Fair Share, Contribution Score, Contribution Flag, Free-rider…).

## Architecture rules

- One backend (Express + TypeScript), one frontend (React). No microservices (ADR 0004).
- Each module in `server/src/modules/<name>/` has four layers: `controller` → `service` → `repository` → `domain`. Only `repository` calls Prisma. Controllers hold no business rules.
- A module calls another module only through the interface its `service` exports (`IProjectTeamService`, `ITaskQuery`, `IGitDataQuery`…). Never import another module's repository or domain classes.
- `analysis/engine` is pure functions: no database, no HTTP, no event bus. It runs in the backend process (a worker thread is future work, ADR 0005) and is unit-tested directly.
- External systems are reached only through a subsystem (`subsystem/github`, `subsystem/anomaly`, `subsystem/llm`): Subsystem → «control» → «boundary»; only the boundary calls Octokit, the `isolation-forest` package or the LLM API.
- Notifications are sent by publishing a domain event; the notification module listens. Services do not call the notification module directly.

## Rules that must never break

1. Server-side permission checks on every endpoint (role + relation to the Project/Group). Hiding a button is not a permission check.
2. A Group Leader never sees another member's Contribution Flag, Contribution Score or Peer Review (ADR 0003, BR-29, NFR-12).
3. A flag's explanation is generated from Indicator values, never from the model output (ADR 0001).
4. The system never changes a score or a decided flag by itself (BR-22, NFR-19). Every flag decision stores who, when, why and an Indicator snapshot.
5. No source code from Students' repositories is stored (NFR-10). Git activity is shown per day, never per hour (NFR-13).
6. No secrets in the repository. Configuration comes from environment variables; `.env.example` lists them (NFR-07).
7. If the model fails or a Project has fewer than 20 eligible Students, the analysis still completes with rules only and the report says so (NFR-17, BR-18).

## How we work

- One issue → one branch: `US-15-create-task`, `T33-unit-tests`.
- Conventional Commits with the issue number: `feat(task): create task form (#15)`, `fix(analysis): …`, `docs(spec): …`, `test: …`.
- Every PR: `Closes #<issue>`, ticks the acceptance criteria it satisfies, has tests for new logic, and gets one review from another member. Rotate reviewers.
- Do not push to `main` directly. Do not merge with squash (AS-08: squash merges hide authorship from the contribution analysis our own system performs).
- Commit as yourself. Never commit work on someone else's behalf; the course grades individual contribution from Git and the project board.

## Commands

```bash
# once
cp .env.example .env
npm install              # also generates the Prisma client
docker compose up -d     # PostgreSQL 17 with db/ddl.sql applied on first start

# every day (two terminals)
npm run dev:server       # API  http://localhost:3000/api/v1  (GET /health)
npm run dev:web          # web  http://localhost:5173  (proxies /api to the server)

# before every PR (CI runs the same)
npm run lint             # ESLint + Prettier   ·  npm run format fixes formatting
npm run typecheck
npm test                 # Vitest + Supertest
npm run build

# when needed
npm run test:db          # repositories on real PostgreSQL, in a new database that is dropped afterwards (Docker)
docker compose down -v                   # reset the database (needed after editing db/ddl.sql)
npm run db:pull -w server                # re-read the schema into Prisma after db/ddl.sql changes
cd web && npx shadcn@latest add button   # add a shadcn/ui component
```

New backend module: copy the layout of `server/src/modules/health/` (controller → service → repository → domain, test next to it with a fake repository), then wire it in `server/src/main.ts` and `server/src/app.ts`. Demo data: `npm run seed` (README → Sample data).

## Code style

- Comments explain **why**, never **what**. Good names and small functions make the "what" obvious.
- Write a comment only for: a business rule with its ID (`// BR-21: …`), a non-obvious decision or workaround, or a spec reference the reader needs. Most functions need none.
- No comments that repeat the code, narrate steps (`// loop over members`), mark sections, describe the change history, or are left over from an AI prompt. No commented-out code; Git keeps history.
- No JSDoc on obvious functions. Types are the documentation.
- The `health` module is the model: copy its structure, not more comments.

## What CI checks (a PR cannot merge until all pass)

| Check | Catches |
|---|---|
| `npm run lint` | Layer rules above: cross-module imports, Prisma outside `repository/`, `express` outside `controller/`, Octokit / `isolation-forest` / LLM SDK outside `subsystem/*/*Boundary.ts`, impure `analysis/engine`, direct calls to the notification service; in `web/`: `fetch` outside `src/api/client.ts`, `localStorage`. `eslint-disable` comments are ignored in `server/`. |
| `check-deps.mjs` | A package not in the allowed stack (`.github/scripts/check-deps.mjs`) |
| `check-pr.sh` | Branch name, `Closes #N`, commit message format with `(#N)`, committed `.env` / `.pem` / `dist/` / generated files |
| `db` job | `db/ddl.sql` fails or breaks `db/ddl-check.sql`; a repository fails on PostgreSQL (`npm run test:db`); `server/prisma/schema.prisma` not re-pulled after a DDL change |
| gitleaks | Secrets (NFR-07) |
| typecheck, test, build | The usual |

If a check blocks something the issue really needs, say so in the PR; do not weaken `eslint.config.js` or the scripts (code-owned).

## For AI agents

- State which issue you are working on before you change code. If none is given, ask.
- Prefer the smallest change that satisfies the acceptance criteria. Do not refactor unrelated code.
- When a requirement is unclear, quote the FR/BR/AC you are unsure about and ask; do not invent behaviour.
- Never edit `spec/` silently to make code pass. Spec changes need a human reviewer.
