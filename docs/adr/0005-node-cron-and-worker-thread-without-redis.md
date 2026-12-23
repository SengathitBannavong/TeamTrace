---
status: proposed
---

# Schedule jobs with node-cron without Redis, and compute the analysis in a worker thread

Two jobs run on a schedule: fetching data from GitHub and analysing (Indicators, Contribution Score, flags). Data is hundreds to thousands of rows per Project and the backend has one instance (ADR 0004). We schedule with node-cron in the backend process, store each run's state in PostgreSQL (`sync_run`, `analysis_run`), and add no Redis or BullMQ. The analysis computation (Indicators, rules, Isolation Forest) runs in Node.js `worker_threads` so the main thread that serves requests is never blocked.

## Considered options

- **BullMQ + Redis** — retries, job history that survives restarts, no duplicate jobs across instances; but one more service to run (against ADR 0004), limited free Redis quotas, and it does not solve a sleeping PaaS because BullMQ workers sleep too.
- **Redis as a cache** — analysis results are already stored in tables and read directly by the report pages; PostgreSQL is fast enough at this size; a cache would only add invalidation problems.
- **Compute on the main thread** — simplest, but the backend cannot answer other requests meanwhile, and the time grows with Students and model trees.
- **Separate compute service** — rejected in ADR 0004.

## Consequences

- Scheduled jobs do not run while the PaaS sleeps; the Instructor's "Re-analyse" button is required and calls the same function as cron.
- `sync_run` stores start, end, status and error of each run. Each cron tick retries failed runs. This data shows the last successful sync in reports and is usable in integration tests.
- Runs must not overlap: if a run for the same repository / Project is still `RUNNING`, skip (enforced by a partial unique index).
- The worker receives only data already read from the database and returns plain data. It never calls Prisma or GitHub; results are saved on the main thread through repositories.
- The computation code is pure functions that do not know about the worker, so unit tests call it directly.
- If the worker fails or times out, treat it as a model failure: rules only, reported (ADR 0001).
- Reconsider BullMQ + Redis when the backend needs several instances, a run takes minutes, or GitHub rate limits require backoff retries.

## Note, 2026-12-23

The node-cron part is built. The worker thread is not: the analysis runs in the backend process and has no 60 second timeout. It moves to future work. In a local measurement with random data, the Isolation Forest step alone took about 13 ms for 200 Students and 51 ms for 1,000; database reads and the Indicator computation were not measured. Build the worker when a run noticeably delays other requests.
