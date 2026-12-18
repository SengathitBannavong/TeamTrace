# TeamTrace

Group project management with contribution analysis. Instructors create Projects, Students work in Groups on a Kanban board, and the system combines Task data, GitHub activity and Peer Review to show each Student's contribution and to flag members whose contribution is far below their share. Flags are reviewed by the Instructor; the system never decides on its own.

Course project — IT4490 Software Design and Construction, term 20261, Topic 01.

## Status

Design is complete (requirements, analysis, design, database, API). Implementation runs in Sprint 2–4. Progress: [project board](https://github.com/users/SengathitBannavong/projects) · [milestones](https://github.com/SengathitBannavong/TeamTrace/milestones).

## Repository layout

```
AGENTS.md          context and rules for contributors and AI agents — read first
CONTRIBUTING.md    branches, commits, pull requests, reviews
spec/              requirements and design: the source of truth for what to build
docs/adr/          architecture decisions and why they were made
db/                PostgreSQL schema (DDL) and its constraint check
server/            backend: Express + TypeScript (layout in spec/04-architecture.md)
web/               frontend: React + Vite
```

## Tech stack

React + Vite + shadcn/ui · Express + TypeScript · PostgreSQL (Neon) + Prisma · JWT · GitHub App via Octokit (read-only) · node-cron + worker_threads · `isolation-forest` (npm) · Vitest + Supertest. Rationale: `docs/adr/`.

## Getting started

Needs Node.js 22.12+ and Docker.

```bash
cp .env.example .env
npm install
docker compose up -d
npm run dev:server   # http://localhost:3000/api/v1/health
npm run dev:web      # http://localhost:5173
```

Then read `AGENTS.md` (all commands, rules) and pick an issue assigned to you on the project board (`CONTRIBUTING.md`).

## UI components

- Use the ready-made components from `web/src/components` (TeamTrace: `FlagBadge`, `TaskCard`, `IndicatorBar`, `AiNotice`, `ConfirmDialog`…) and `web/src/components/ui` (shadcn/ui). Do not re-create them.
- Run `npm run dev:web` and open `/dev/ui` (dev only) to see every component in every state.
- UI-R1: show Git activity by day only (`formatDate`, dd/MM/yyyy), never a time.
- UI-R2: every screen that shows a flag keeps the `AiNotice` callout, and it cannot be dismissed.
- UI-R5: red and the word "Free-rider" only for a flag an Instructor confirmed; Students get `FlagBadge viewer="student"`.

## Sample data

One command fills the local database with two demo Projects whose Students follow the behaviour types of ADR 0002, including Free-riders, to demonstrate and evaluate Contribution Flags.

```bash
docker compose up -d     # or any PostgreSQL with db/ddl.sql applied; DATABASE_URL in .env
npm run seed             # same data every time; another dataset: npm run seed -- --seed=42
```

| Project | Students | Groups | Analysis mode expected |
|---|---|---|---|
| IT4490 Demo — Software Design (hybrid) | 30 | 7: code-centric ×2, with a non-code role ×2, frontend/backend split, small topic, large topic | `HYBRID` (≥ 20 Students, BR-18) |
| IT4490 Demo — Small class (rules only) | 8 | 2: code-centric, with a non-code role | `RULES_ONLY_FEW_STUDENTS` |

What it writes: accounts, Projects (10 and 8 weeks in, so past warm-up), Groups with a Group Leader, Tasks with their status history, Linked GitHub Accounts, commits, pull requests and reviews as the sync would store them, and two closed Peer Review rounds. It writes **no** Indicators, Contribution Scores, analysis runs or flags: those come only from the analysis (UC16) reading these events. Running it again replaces the earlier seed data (accounts on `@seed.teamtrace.test` and their Projects); other data is not touched. It refuses to run with `NODE_ENV=production`.

Sign in with password `teamtrace-demo` as `admin@seed.teamtrace.test` (Admin), `instructor@seed.teamtrace.test` (Instructor of both Projects) or `student01@seed.teamtrace.test` … `student38@seed.teamtrace.test`.

**Labels.** Each Student's behaviour is written to `server/seed-labels.json` (git-ignored), never to the database, so an Instructor reviewing flags in a demo is not biased by them. The command also prints, per Student, the Indicators and Contribution Score computed by `analysis/engine` from the generated events, as a preview; nothing of it is stored.

| Behaviour | Free-rider | Signal it should give |
|---|---|---|
| `NORMAL` | no | about 1.0 × Fair Share everywhere |
| `FRONTEND` / `BACKEND` | no | full work; I4 differs a lot between the two |
| `DOC_ROLE` | no | low I3, I4; good I2 and I6 (known bias, spec/08) |
| `CARRIES_GROUP` | no | far above Fair Share (work concentration) |
| `INACTIVE` | yes | Contribution Score < 0.5 |
| `TINY_COMMITS` | yes | many commit days (I3) but very few lines (I4): the case for the model |
| `LAST_MINUTE_RUSH` | yes | small share, all late (I2 ≈ 0) |

The behaviours, their parameters and these labels are assumptions to review after the first evaluation round (ADR 0002). Change them in `server/src/modules/seed/domain/Behaviour.ts`.

## Team

| GitHub | Main modules |
|---|---|
| @SengathitBannavong | Git integration (M4), notifications, architecture |
| @ounpunleu918-design | Projects and Groups (M2), Peer Review (M5) |
| @Xanggtp | Tasks (M3), Instructor report UI |
| @Kimheng99 | Accounts and auth (M1), flag lifecycle and review, seed data |
| @quangngv | Indicators, rules, anomaly model (M6) |
