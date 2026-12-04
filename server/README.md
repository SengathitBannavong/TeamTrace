# server

Express + TypeScript backend. Layout from `spec/04-architecture.md`:

```
src/
├── app.ts           createApp(services): routes + error handler (tests build it with fakes)
├── main.ts          composition root: wires Prisma → repositories → services → app
├── config.ts        environment variables (zod)
├── common/          http/ (AppError, error handler) · persistence/ (Prisma client) · later: domain/, event/
├── modules/         health (reference) · identity · project · task · git · peerreview · analysis
│   └── <module>/    controller/ · service/ · repository/ · domain/ · <module>.test.ts
├── subsystem/       github · anomaly · llm
├── infrastructure/  scheduler (node-cron) · worker (worker_threads)
└── generated/       Prisma client (git-ignored, made by npm install)
```

`prisma/schema.prisma` is pulled from the database (`npm run db:pull`), never edited by hand, except one rename kept on re-pull: `contribution_flag.explanations` (the relation; the column is `explanation`).

Throw `new AppError('CONFLICT', '…', { reason })` from services; the handler returns the format in `spec/07-api.md`. A thrown `ZodError` becomes `400 VALIDATION_ERROR`.
