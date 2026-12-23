---
order: 6
---

# Demo and sample data

How to run the whole application in Docker, what the sample data contains, and what the demo cannot do.

## Run the demo

Needs only Docker (Docker Desktop on Windows and macOS). Node.js is not required.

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
| Student | `student01@seed.teamtrace.test` … `student62@seed.teamtrace.test` | Task board, own contribution report, Peer Review |
| Admin | `admin@seed.teamtrace.test` | Accounts and roles |

The two running Projects with Groups start without analysis results: flags appear after the Instructor runs the analysis (mode `HYBRID` for the 30-Student Project, `RULES_ONLY_FEW_STUDENTS` for the 8-Student one).

| Command | Does |
|---|---|
| `npm run demo:down` | stops the demo; data is kept in the database volume |
| `docker compose --profile demo down -v` | stops it and deletes the database; the next `demo:up` starts empty, then `demo:seed` |
| `docker compose --profile demo logs -f server` | API log |

## How it runs

One image (`Dockerfile`) holds the built API, the built web app and the seed. `compose.yaml` starts it three times:

| Service | Runs |
|---|---|
| `server` | the API, with `NODE_ENV=production` |
| `web` | `vite preview`, which forwards `/api` to `server` so the login cookie stays same-origin |
| `seed` | the sample data, once |

Plain `docker compose up -d` still starts only the database. The demo shares the `db` service and volume with development. If that volume is older than a change to `db/ddl.sql`, [update it](./setup.md#updating-an-existing-local-database).

## Limits

- Open it as `localhost` on the machine that runs it. The session cookie is `Secure` (spec/07-api.md), and browsers accept that over plain HTTP only for `localhost`; from another computer over `http://<ip>`, sign-in fails.
- GitHub sync is off (no GitHub App credentials are passed to the container); the seed already contains commits, pull requests and reviews. The LLM point suggestion works if the `LLM_*` variables are set in `.env`.
- Seed accounts and the demo password are for local demos only. `npm run demo:seed` replaces earlier seed data and refuses to run with `NODE_ENV=production`.

## Sample data

Four running demo Projects with Groups (three courses), a new one without Groups to try grouping on, and an archived one. Every Student is in at least 2 Projects, and `student01`–`student08` are in 3. The Students follow the behaviour types of [ADR 0002](../adr/0002-synthetic-evaluation-dataset.md), including Free-riders. For development, load them without the Docker demo:

```bash
docker compose up -d     # or any PostgreSQL with db/ddl.sql applied; DATABASE_URL in .env
npm run seed             # same data every time; another dataset: npm run seed -- --seed=42
```

| Project | Students | Groups | Analysis mode expected |
|---|---|---|---|
| IT4490 Demo — Software Design (hybrid) | 30 | 7: code-centric ×2, with a non-code role ×2, frontend/backend split, small topic, large topic | `HYBRID` (≥ 20 Students, BR-18) |
| IT4490 Demo — Small class (rules only) | 8 | 2: code-centric, with a non-code role | `RULES_ONLY_FEW_STUDENTS` |
| IT4490 Demo — Web Project (archived) | 12 | 3: with a non-code role, code-centric, frontend/backend split | already analysed (`RULES_ONLY_FEW_STUDENTS`), flags decided, closed; Term 20252 |
| IT4490 Demo — New class (no Groups yet) | 12 (`student51`–`student62`) | none; grouping is open | nothing to analyse yet |
| IT3090 Demo — Databases | 35 (`student01`–`student35`) | 7 of 5 Students | `HYBRID` |
| IT4409 Demo — Web Technology | 35 (`student36`–`student62`, `student01`–`student08`) | 7 of 5 Students | `HYBRID` |

What the seed does:

- **Writes** accounts, Projects (the running ones with Groups are 7 to 10 weeks in, so past warm-up), Groups, Tasks with their history, linked GitHub accounts, commits, pull requests, reviews, two closed Peer Review rounds and Instructor feedback (one message per Group, one private to its Leader).
- **Does not write** Indicators, Contribution Scores, analysis runs or flags of the running Projects. Those come only from the analysis (UC16).
- **Finishes the archived Project**: a closed Project accepts no analysis (BR-27), so the seed runs the same engine on it, confirms the flags of its Free-riders, rejects the others and closes it.
- **Running it again** replaces the earlier seed data and touches nothing else.
- **Refuses to run** with `NODE_ENV=production`.

## Behaviours

Each Student's behaviour goes to `server/seed-labels.json` (git-ignored), never to the database (except as the decided flags of the archived Project), so an Instructor reviewing flags is not biased by it. The command also prints each Student's Indicators and Contribution Score as a preview; nothing of it is stored.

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
