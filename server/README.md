# server

Express + TypeScript backend. Layout (from `spec/04-architecture.md`):

```
src/
├── common/          domain/ (BaseEntity, enums) · http/ (BaseController, AuthMiddleware) · persistence/ (BaseRepository) · event/ (EventBus)
├── modules/         identity · project · task · git · peerreview · analysis (+ analysis/engine)
│   └── <module>/    controller/ · service/ · repository/ · domain/
├── subsystem/       github · anomaly · llm
└── infrastructure/  scheduler (node-cron) · worker (worker_threads)
```

Toolchain (package.json, tsconfig, ESLint, Prettier, Vitest) is set up in issue T15.
