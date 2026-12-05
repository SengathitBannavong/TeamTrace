# Contributing

The course grades each member from Git history and the project board, so the rules below are about traceability as much as quality.

## 1. Pick work

- Work only on an issue assigned to you. Move it to **In Progress** on the board when you start.
- Need something that has no issue? Open one (story, task or bug template) and agree on it in the team chat first.
- Out-of-scope features (`spec/01-scope.md`) are not accepted, even if small.

## 2. Branch

```
<issue-code>-<short-name>
US-15-create-task
T33-unit-tests
bug-112-flag-visible-to-leader
```

Branch from the latest `main`. One issue per branch.

## 3. Commit

[Conventional Commits](https://www.conventionalcommits.org/) with the issue number:

```
feat(task): create task form (#15)
fix(analysis): exclude members who left from Fair Share (#29)
test(analysis): boundary cases for rule 2 (#31)
docs(spec): clarify I2 when no task is due (#29)
```

Types: `feat`, `fix`, `test`, `docs`, `refactor`, `chore`, `ci`. Scope: module name (`identity`, `project`, `task`, `git`, `peerreview`, `analysis`, `web`, `db`, `spec`).

- Commit as yourself with your own GitHub account. Never commit someone else's work.
- Small commits, one idea each. No generated files, no `.env`, no `node_modules`.

## 4. Pull request

- Title: same style as a commit. Body: `Closes #<issue>` and the PR template checklist.
- Tick each acceptance criterion the PR satisfies. New logic needs tests (Vitest; API with Supertest).
- One approving review from another member is required. Rotate reviewers so everyone reads every module.
- Changes to `spec/`, `docs/adr/`, `AGENTS.md`, `CONTRIBUTING.md` and `.github/` also need the code owner's approval (`.github/CODEOWNERS`).
- Merge with **merge commit or rebase, never squash** (AS-08).
- Delete the branch after merging. The merge closes the issue and moves it to **Done** automatically.

### Board status rules

- You move only **Todo → In Progress**, when you start.
- **In Review** and **Done** are set by the project workflows (PR linked, PR merged). Never drag a card to Done yourself.
- An issue closed or marked Done without a merged PR is reopened, except non-code tasks below. Status changes are recorded in the issue timeline.

### Tasks with no code (diagrams, report chapters, Doc edits)

1. Comment on the issue with the evidence: link to the Google Doc section, image, or Drive file, and one line on what was done.
2. Ask another member to check it. They reply "Reviewed ✅" in the issue.
3. The reviewer (not the author) closes the issue as **completed**. The board moves it to Done.

If the output is a file the repo should keep (diagram source, exported PNG), commit it under `docs/` through a normal PR instead.

## 5. Review checklist

- Does it do what the issue asks and nothing more?
- Layer rules respected (`AGENTS.md` → Architecture rules)? No cross-module imports of repositories or domain classes?
- Permission check on the server for every new endpoint? Group Leader cannot reach flags, scores or Peer Review of others?
- Input validated with a schema? Errors return the format in `spec/07-api.md`?
- Tests cover the acceptance criteria and the edge cases in the BR it implements?

## 6. Changing the spec

`spec/` changes go through a PR like code, with a reason. If a code PR needs a spec change, put both in the same PR and mention it in the description.
