---
layout: home

hero:
  name: TeamTrace
  text: Developer documentation
  tagline: How the code is organised, where each rule of the spec lives, and how to work on it.
  actions:
    - theme: brand
      text: Getting started
      link: /README
    - theme: alt
      text: Codebase map
      link: /docs/guide/codebase
    - theme: alt
      text: API endpoints
      link: /docs/guide/endpoints

features:
  - title: Spec first
    details: The spec in spec/ is the source of truth. This site renders it as it is in the repository, next to the code guide.
    link: /spec/README
  - title: Mapped to the code
    details: Every module, layer and page links to its source file on GitHub. The endpoint table is rebuilt from the routers on every deploy.
    link: /docs/guide/backend
  - title: Rules that never break
    details: Layering, permission checks, flag privacy and the Git workflow are in AGENTS.md. CI enforces most of them.
    link: /AGENTS
---
