---
order: 5
---

# Setup options

What you can turn on after the first run in [Getting started](../../README.md#development), how to update a local database, and the images for deployment.

## GitHub sync

Leave `GITHUB_APP_ID` empty to run without a GitHub App. The server still starts, logs `GitHub sync disabled`, runs no scheduled sync, and the endpoints that call GitHub answer 503. The data from `npm run seed` does not need GitHub. To enable the sync, set `GITHUB_APP_ID` and `GITHUB_APP_PRIVATE_KEY_PATH` (and `GITHUB_OAUTH_CLIENT_ID`, `GITHUB_OAUTH_CLIENT_SECRET` to let Students link their account) as in `.env.example`.

## Complexity Points suggestion (LLM)

The suggestion in the Task form (UC28) is off unless `LLM_API_KEY`, `LLM_BASE_URL` and `LLM_MODEL` are all set; any OpenAI-compatible Chat Completions provider works. `LLM_TIMEOUT_MS` (default 10000) limits each call. Leave them empty and the form works without a suggestion. See `.env.example`.

## Updating an existing local database

Pull a change that touches `db/ddl.sql` and the simplest way is `docker compose down -v`, which deletes the data. To keep it, run the scripts in `db/migrations/` that you have not applied yet, in file name order. Each can be run again safely.

```bash
docker compose exec -T db psql -U postgres -d teamtrace < db/migrations/20261223_student_code.sql
```

Use the `POSTGRES_USER` and `POSTGRES_DB` from your `.env` if they differ.

## Deployment images

`deploy/` builds the API and the web app as two images, so each can be updated alone. The **Images** workflow publishes them when `main` changes:

- `ghcr.io/sengathitbannavong/teamtrace-api`
- `ghcr.io/sengathitbannavong/teamtrace-web`

Tags: `sha-<commit>` for a fixed version, `latest` for the newest. Start the web image with `API_ORIGIN` set to the public URL of the API (for example `https://teamtrace-api.example.com`): it passes `/api` on, so the browser stays on one domain. Run one API container only, because the sync scheduler runs inside it.
