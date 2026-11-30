# spec

The source of truth for what TeamTrace does and how it is built. IDs match the course report exactly.

| File | Contents | Report chapter |
|---|---|---|
| [00-context.md](00-context.md) | Glossary and domain terms | Ch. 1 §V |
| [01-scope.md](01-scope.md) | Goals, modules, actors, in / out of scope, assumptions, constraints | Ch. 1 §I, §6.3–6.4 |
| [02-requirements.md](02-requirements.md) | FR01–FR45, NFR-01–NFR-24, BR-01–BR-32 | Ch. 1 §4.3, §6.1–6.2 |
| [03-use-cases.md](03-use-cases.md) | 34 use cases, core flows, user story map | Ch. 1 §4.2–4.4 |
| [04-architecture.md](04-architecture.md) | Stack, layers, packages, module rules, where AI sits | Ch. 3 §I–II |
| [05-design.md](05-design.md) | Interfaces, subsystems, state machines, events | Ch. 3 §III–V |
| 06-database.md | Tables, keys, constraints, indexes — *added by the DB owner* | Ch. 4 |
| 07-api.md | REST endpoints for all use cases — *added by the API owner* | Ch. 5 |
| 08-ai-feature.md | Indicators, rules, model, fallback, evaluation — *added by the AI owner* | AI Feature Report |

Reading order for a new member: `00` → `01` → the parts of `02`/`03` your issue cites → `04` → `05`.

ID prefixes: **FR** functional requirement · **NFR** non-functional · **BR** business rule · **UC** use case · **US** user story (GitHub issue) · **AS** assumption · **ADR** architecture decision (`docs/adr/`).
