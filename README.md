# TeamTrace

Group project management with contribution analysis. Students work in Groups on a Kanban board. The system combines Task data, GitHub activity and Peer Review to show each Student's contribution, and flags members far below their share. The Instructor reviews every flag; the system never decides on its own.

![An Instructor compares the six Indicators of each Group member](docs/images/group-report.png)

Course project: IT4490 Software Design and Construction, term 20261, Topic 01.

## Demo environment

Needs only Docker.

```bash
cp .env.example .env    # once; set JWT_SECRET to 32 or more random characters
npm run demo:up         # build and start everything
npm run demo:seed       # load the sample data
```

Open `http://localhost:8080` on the same machine and sign in with an account below. No npm, or a problem? See [Demo and sample data](docs/guide/demo.md).

## Sample data

Four running demo Projects with Groups, a new one without Groups and an archived one, 62 Students and planted Free-riders. The password of every account is `teamtrace-demo`; use it for local demos only.

| Role | Account |
|---|---|
| Instructor | `instructor@seed.teamtrace.test` |
| Student | `student01@seed.teamtrace.test` … `student62@seed.teamtrace.test` |
| Admin | `admin@seed.teamtrace.test` |

In the running Projects, flags appear after the Instructor runs the analysis.

## Development

Needs Node.js 22.12+ and Docker.

```bash
cp .env.example .env
npm install
docker compose up -d    # PostgreSQL with the schema
npm run seed            # sample data
npm run dev:server      # http://localhost:3000/api/v1/health
npm run dev:web         # http://localhost:5173, in a second terminal
```

GitHub sync and the LLM suggestion are optional: [Setup options](docs/guide/setup.md).

## Tech stack

React, Vite and shadcn/ui · Express and TypeScript · PostgreSQL and Prisma · GitHub App (read-only) · Isolation Forest · Vitest

## Documentation

| Read | For |
|---|---|
| [Docs site](https://sengathitbannavong.github.io/TeamTrace/) | everything below, with search |
| [Codebase map](docs/guide/codebase.md) | where things are in the code |
| [Spec](spec/README.md) | requirements and design, the source of truth |
| [Decisions](docs/adr/README.md) | why it is built this way |
| [AGENTS.md](AGENTS.md) and [CONTRIBUTING.md](CONTRIBUTING.md) | rules, branches and pull requests |

## Team

| GitHub | Main modules |
|---|---|
| @SengathitBannavong | Git integration (M4), notifications, architecture |
| @ounpunleu918-design | Projects and Groups (M2), Peer Review (M5) |
| @Xanggtp | Tasks (M3), Instructor report UI |
| @Kimheng99 | Accounts and auth (M1), flag lifecycle and review, seed data |
| @quangngv | Indicators, rules, anomaly model (M6) |
