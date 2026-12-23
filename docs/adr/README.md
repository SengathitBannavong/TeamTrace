# Architecture decision records

Why the system is built the way it is. A new decision that changes the stack, a module boundary or AI behaviour gets a new ADR (next number), reviewed in a PR. Do not rewrite an accepted ADR; add a dated note or supersede it.

| ADR | Decision | Status |
|---|---|---|
| [0001](0001-hybrid-contribution-flagging.md) | Flag with statistical rules plus an anomaly model | accepted |
| [0002](0002-synthetic-evaluation-dataset.md) | Evaluate flagging on event-level simulated data | proposed |
| [0003](0003-flags-hidden-from-group-leader.md) | Group Leaders do not see flags and cannot request explanations | accepted |
| [0004](0004-typescript-monolith-with-in-process-model.md) | One Express + TypeScript backend; Isolation Forest from npm in process | accepted |
| [0005](0005-node-cron-and-worker-thread-without-redis.md) | node-cron scheduling without Redis; analysis in a worker thread (worker not built, future work) | proposed |
| [0006](0006-llm-point-suggestion-behind-subsystem.md) | LLM Suggested Points behind a subsystem, reference only | proposed |
| [0007](0007-close-projects-30-days-after-end-date.md) | Term on the Project; close Projects 30 days after the end date | proposed |

Format: status, a context-and-decision paragraph, considered options, consequences.
