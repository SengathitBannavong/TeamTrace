---
status: proposed
---

# LLM Suggested Points through an LLM subsystem, for reference only

UC28 lets a Group Leader press "Suggest points" in the Task form and get Complexity Points recommended by an LLM with a reason. It is post-MVP (FR45, Could). The LLM is called only through `ILLMService`, implemented by `LLMSubsystem`, with the same structure as the GitHub subsystem (Subsystem → «control» → «boundary»); only `LLMBoundary` makes HTTPS calls to the provider.

- Send only the Task title and description; no names, emails or Group data.
- The answer must be JSON with points ∈ {1, 2, 3, 5} or `overFive`; anything else is a failure (`InvalidSuggestionException`).
- 10-second timeout. Timeout, quota or 5xx → `LLMUnavailableException`. `PointSuggestionService` catches every exception and returns "no suggestion"; the form keeps working.
- Suggested Points are never stored and never used for Indicators (BR-28); what is stored is the Complexity Points the Leader chose.
- The API key lives only in a server environment variable, never in code or the browser.

## Considered options

- **Call the provider API directly from the service** — less code, but the service is tied to one provider and cannot be tested without a key.
- **Call the LLM from the frontend** — leaks the API key to the browser; unacceptable.
- **Use the LLM to assess contribution as well** — conflicts with ADR 0001: flag explanations must come from Indicators only.

## Consequences

- Changing provider means changing only `LLMBoundary` and the prompt in `LLMSubsystemController`.
- `FakeLLMService` is used in tests and when the feature is off.
- If the LLM is unavailable, every core feature still works; no other use case depends on UC28.
- Provider and model: see Note 2026-12-18.

## Note 2026-12-15

UC28 / FR45 moved from post-MVP into scope (Should, sprint S3). The decision above is unchanged; the provider and model are still to be recorded here when US-45 starts.

## Note 2026-12-18

Provider: any OpenAI-compatible Chat Completions endpoint, chosen by environment, so whoever holds the API key can pick any compatible provider. `LLMBoundary` calls `POST ${LLM_BASE_URL}/chat/completions` with plain `fetch` (no new dependency), `Authorization: Bearer ${LLM_API_KEY}`, `response_format: json_object`, a low temperature and `AbortSignal.timeout(LLM_TIMEOUT_MS)`. The model is set by `LLM_MODEL`. The feature is off unless `LLM_API_KEY`, `LLM_BASE_URL` and `LLM_MODEL` are all set: the endpoint answers 404 and the web hides the button.
