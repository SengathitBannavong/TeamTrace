# TeamTrace

Developer documentation for TeamTrace: how the code is organised, where each rule of the spec lives, and how to work on it.

TeamTrace is a web app for university group projects. Instructors create Projects, Students work in Groups on a Kanban board, and the system combines Task data, GitHub activity and Peer Review to show each Student's contribution. It flags members whose contribution is far below their share; the Instructor reviews every flag.

## Start here

- [Getting started](../README.md): run the app and the sample data locally.
- [Demo and sample data](./guide/demo.md) and [Setup options](./guide/setup.md): the Docker demo, seed accounts, GitHub sync, LLM and deployment images.
- [Rules for contributors](../AGENTS.md): layering, permission checks, flag privacy and the Git workflow. CI enforces most of them.
- [Contributing](../CONTRIBUTING.md): branches, commits and pull requests.

## Codebase guide

- [Codebase map](./guide/codebase.md): where things are and how a request travels.
- [Backend modules](./guide/backend.md), [Tasks and LLM](./guide/backend-task.md) and [Analysis and flags](./guide/backend-analysis.md): each module's layers, services and endpoints.
- [Frontend](./guide/frontend.md): routes, shared components and conventions.
- [API endpoints](./guide/endpoints.md): every endpoint of the spec and the code that serves it.

## Spec and decisions

- [Spec](../spec/README.md): requirements and design, the source of truth.
- [Architecture decisions](./adr/README.md): why the system is built the way it is.
