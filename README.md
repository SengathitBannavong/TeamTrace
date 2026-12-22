# TeamTrace

Group project management with contribution analysis. Instructors create Projects, Students work in Groups on a Kanban board, and the system combines Task data, GitHub activity and Peer Review to show each Student's contribution and to flag members whose contribution is far below their share. Flags are reviewed by the Instructor; the system never decides on its own.

Course project — IT4490 Software Design and Construction, term 20261, Topic 01.

## Status

Design is complete (requirements, analysis, design, database, API). Sprints 1–3 built accounts, Projects and Groups, Tasks, GitHub sync, Peer Review, contribution analysis and reports, flag review, notifications, the LLM points suggestion and the Admin page. Developer guide: `docs/`. Progress: [project board](https://github.com/users/SengathitBannavong/projects) · [milestones](https://github.com/SengathitBannavong/TeamTrace/milestones).

## Repository layout

```
AGENTS.md          context and rules for contributors and AI agents — read first
CONTRIBUTING.md    branches, commits, pull requests, reviews
spec/              requirements and design: the source of truth for what to build
docs/               developer guide (VitePress) and architecture decisions in docs/adr/
db/                PostgreSQL schema (DDL), its constraint check and migrations/
server/            backend: Express + TypeScript (layout in spec/04-architecture.md)
web/               frontend: React + Vite
```

## Tech stack

React + Vite + shadcn/ui · Express + TypeScript · PostgreSQL (Neon) + Prisma · JWT · GitHub App via Octokit (read-only) · node-cron (analysis in `worker_threads` is planned, ADR 0005) · `isolation-forest` (npm) · Vitest + Supertest. Rationale: `docs/adr/`.

## Getting started

Needs Node.js 22.12+ and Docker.

```bash
cp .env.example .env
npm install
docker compose up -d
npm run dev:server   # http://localhost:3000/api/v1/health
npm run dev:web      # http://localhost:5173
```

`docker compose up -d` applies `db/ddl.sql` only on the first start, with an empty volume. Fill the database with the sample data below to have accounts to sign in with.

### Optional: GitHub

Leave `GITHUB_APP_ID` empty to run without a GitHub App. The server still starts, logs `GitHub sync disabled`, runs no scheduled sync, and the endpoints that call GitHub answer 503. The data from `npm run seed` does not need GitHub. To enable the sync, set `GITHUB_APP_ID` and `GITHUB_APP_PRIVATE_KEY_PATH` (and `GITHUB_OAUTH_CLIENT_ID`, `GITHUB_OAUTH_CLIENT_SECRET` to let Students link their account) as in `.env.example`.

### Optional: Complexity Points suggestion (LLM)

The suggestion in the Task form (UC28) is off unless `LLM_API_KEY`, `LLM_BASE_URL` and `LLM_MODEL` are all set; any OpenAI-compatible Chat Completions provider works. `LLM_TIMEOUT_MS` (default 10000) limits each call. Leave them empty and the form works without a suggestion. See `.env.example`.

### Updating an existing local database

Pull a change that touches `db/ddl.sql` and the simplest way is `docker compose down -v`, which deletes the data. To keep it, run the scripts in `db/migrations/` that you have not applied yet, in file name order. Each can be run again safely.

```bash
docker compose exec -T db psql -U postgres -d teamtrace < db/migrations/20261218_project_term.sql
```

Use the `POSTGRES_USER` and `POSTGRES_DB` from your `.env` if they differ. Then read `AGENTS.md` (all commands, rules) and pick an issue assigned to you on the project board (`CONTRIBUTING.md`).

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

## Demo environment

Runs the whole application in Docker, built as for production, with the sample data above. Needs only Docker (Docker Desktop on Windows and macOS); Node.js is not required on the demo machine.

```bash
cp .env.example .env       # once; set JWT_SECRET to a long random value, e.g. the output of
                           # node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
npm run demo:up            # builds the image, starts database, API and web app, waits until healthy
npm run demo:seed          # loads the demo Projects and accounts (run once, or again to reset them)
```

Without npm: `docker compose --profile demo up -d --build --wait` and `docker compose run --rm seed`.

Open **`http://localhost:8080`** (`DEMO_PORT` in `.env` changes the port) and sign in with password `teamtrace-demo`:

| Role | Account | Show |
|---|---|---|
| Instructor | `instructor@seed.teamtrace.test` | Open *IT4490 Demo — Software Design (hybrid)*, run the analysis, read the report, review and confirm or reject a Contribution Flag |
| Student | `student01@seed.teamtrace.test` … `student38@seed.teamtrace.test` | Task board, own contribution report, Peer Review |
| Admin | `admin@seed.teamtrace.test` | Accounts and roles |

The seed stores no analysis results: flags appear after the Instructor runs the analysis (mode `HYBRID` for the 30-Student Project, `RULES_ONLY_FEW_STUDENTS` for the 8-Student one).

| Command | Does |
|---|---|
| `npm run demo:down` | stops the demo; data is kept in the database volume |
| `docker compose --profile demo down -v` | stops it and deletes the database; the next `demo:up` starts empty, then `demo:seed` |
| `docker compose --profile demo logs -f server` | API log |

How it runs: one image (`Dockerfile`) holds the built API, the built web app and the seed. `compose.yaml` starts it as `server` (`node dist/main.js`, `NODE_ENV=production`), `web` (`vite preview`, which forwards `/api` to `server`, so the login cookie stays same-origin) and the one-off `seed`. Plain `docker compose up -d` still starts only the database for development. The demo uses the same `db` service and volume as development; if that volume predates a change to `db/ddl.sql`, apply `db/migrations/` or recreate it as above.

Limits of the demo:

- Open it as `localhost` on the machine that runs it. The session cookie is `Secure` (spec/07-api.md), and browsers accept that over plain HTTP only for `localhost`; from another computer over `http://<ip>`, sign-in fails.
- GitHub sync is off (no GitHub App credentials are passed to the container); the seed already contains commits, pull requests and reviews. The LLM point suggestion works if the `LLM_*` variables are set in `.env`.
- Seed accounts and the demo password are for local demos only. `npm run demo:seed` replaces earlier seed data and refuses to run with `NODE_ENV=production`.

## Deployment images

`deploy/` builds the API and the web app as two images, so each can be updated alone. The **Images** workflow publishes them when `main` changes:

- `ghcr.io/sengathitbannavong/teamtrace-api`
- `ghcr.io/sengathitbannavong/teamtrace-web`

Tags: `sha-<commit>` for a fixed version, `latest` for the newest. The proxy in front must serve both on one domain and send `/api` to the API. Run one API container only, because the sync scheduler runs inside it.

## Team

| GitHub | Main modules |
|---|---|
| @SengathitBannavong | Git integration (M4), notifications, architecture |
| @ounpunleu918-design | Projects and Groups (M2), Peer Review (M5) |
| @Xanggtp | Tasks (M3), Instructor report UI |
| @Kimheng99 | Accounts and auth (M1), flag lifecycle and review, seed data |
| @quangngv | Indicators, rules, anomaly model (M6) |
