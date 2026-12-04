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

## Team

| GitHub | Main modules |
|---|---|
| @SengathitBannavong | Git integration (M4), notifications, architecture |
| @ounpunleu918-design | Projects and Groups (M2), Peer Review (M5) |
| @Xanggtp | Tasks (M3), Instructor report UI |
| @Kimheng99 | Accounts and auth (M1), flag lifecycle and review, seed data |
| @quangngv | Indicators, rules, anomaly model (M6) |
