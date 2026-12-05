#!/usr/bin/env bash
# CONTRIBUTING.md conventions for a pull request. Env: BRANCH, BASE_SHA, HEAD_SHA, PR_BODY.
set -u
fail=0
err() { echo "✗ $*"; fail=1; }

# 1. One issue → one branch: US-15-create-task, T33-unit-tests, bug-112-flag-visible
[[ "$BRANCH" =~ ^(US-[0-9]+|T[0-9]+|bug-[0-9]+)-[a-z0-9-]+$ ]] ||
  err "branch '$BRANCH' must look like US-15-create-task, T33-unit-tests or bug-112-short-name"

# 2. PR body links the issue
grep -qiE '(closes|fixes|resolves) #[0-9]+' <<<"$PR_BODY" ||
  err "PR description needs 'Closes #<issue number>'"

# 3. Conventional Commits with the issue number: feat(task): create task form (#15)
re='^(feat|fix|test|docs|refactor|chore|ci)(\([a-z0-9-]+\))?!?: .+ \(#[0-9]+\)$'
while IFS= read -r msg; do
  [[ "$msg" =~ $re || "$msg" =~ ^Revert\  ]] || err "commit '$msg' must look like 'feat(task): create task form (#15)'"
done < <(git log --no-merges --format=%s "$BASE_SHA..$HEAD_SHA")

# 4. Never commit generated or secret files
git diff --name-only --diff-filter=AM "$BASE_SHA...$HEAD_SHA" |
  grep -E '(^|/)(\.env(\..+)?$|node_modules/|dist/|generated/)|\.pem$' | grep -vx '.env.example' |
  while read -r f; do echo "✗ '$f' must not be committed"; done | grep . && fail=1

((fail)) && { echo; echo "See CONTRIBUTING.md. Fix the branch name or PR text, or reword commits (git rebase)."; exit 1; }
echo "check-pr: OK"
