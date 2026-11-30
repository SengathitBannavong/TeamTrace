---
status: accepted
---

# One Express + TypeScript backend, with an npm Isolation Forest library in the same process

The whole team can write Express and React, nobody writes Python, and only one member writes Rust. We therefore run Express + TypeScript with PostgreSQL as a single service and run Isolation Forest inside it with the npm package [`isolation-forest`](https://www.npmjs.com/package/isolation-forest) (ships TypeScript types) instead of scikit-learn, so backend work can be shared by everyone and there is no cross-service call that can fail.

The library is called from one place only, `IsolationForestBoundary` inside `AnomalyDetectionSubsystem`; the rest of the system sees only `IAnomalyDetector`. If the library causes trouble, switching to another (e.g. `ml-isolation-forest`) changes only that boundary.

## Considered options

- **Write Isolation Forest ourselves in TypeScript** — the earlier choice of this ADR. Full control, but implementing and testing the algorithm costs more than it returns; we need anomaly scores, not a tuned algorithm.
- **Separate Python + scikit-learn service** — proven library, but nobody can maintain it and two services must be deployed.
- **Separate Rust (Axum) model service** — uses an existing skill, but only one person could maintain it, which conflicts with balanced contribution, and hundreds of data points gain nothing from the speed.
- **Whole backend in Rust** — same reasons, and the design patterns in D2 would differ from the textbook forms.

## Consequences

- The package is small and rarely updated: check its repository and licence (MIT) before use and pin the version in `package-lock.json`.
- Correctness must still be checked once during evaluation by comparing results with scikit-learn on the same test data; if they differ a lot, swap the library behind `IsolationForestBoundary`.
- Scheduled jobs run in the backend process with no queue and no Redis. On a PaaS that sleeps idle apps, jobs may not run on time, so a manual re-analysis is needed (ADR 0005, FR44).
- 2026-11-30: changed from "write Isolation Forest ourselves" to using a library, to reduce team effort.
