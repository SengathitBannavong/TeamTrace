# 08 · AI feature

Main AI feature: **detecting abnormally low contribution** (UC16, UC31) with three statistical rules plus an Isolation Forest model. Secondary: **Complexity Points suggestion with an LLM** (UC28). Decisions: ADR 0001, 0002, 0004, 0006.

## Problem

| | Low-contribution detection (MVP) | Point suggestion |
|---|---|---|
| Input | Six Indicators per Student as multiples of Fair Share in their Group (BR-15) | Task title and description |
| Output | Contribution Flag with source (rule / model / both) and an Indicator-based explanation; Group labels "not enough data", "too early", "work concentration" | Points ∈ {1, 2, 3, 5} or "over 5", reason, split suggestion |
| Value | Instructors stop reading every repository and board of dozens of Groups; they review only cases with signals | More consistent estimates by Group Leaders |

Why rules and a model: a Group of 4–5 is too small for a model inside one Group. The model runs over every eligible Student in the Project (≥ 20) to catch patterns simple thresholds miss, such as many tiny commits. Rules guarantee every flag can be explained.

## Pipeline (UC16)

1. Indicators I1–I6 per active member, cumulative from Project start (BR-15, BR-24).
2. Drop Indicators with no data for the whole Group, redistribute weights; < 3 left → "not enough data" (BR-16).
3. Contribution Score = weighted mean (default weights 25/15/15/15/10/20, BR-20).
4. Group eligible for flags only after warm-up (2 weeks) and with ≥ 5 Done Tasks (BR-19); otherwise "too early".
5. Rules (BR-17, k = 0.5): score < k; or ≥ 3 of I1–I4 < k; or score < 1.0 and |I6 − mean(I1–I4)| ≥ 0.5. Score ≥ 1.0 is never flagged.
6. Model (BR-18): Isolation Forest (npm `isolation-forest`, 100 trees, sample 256) on eligible Students when there are ≥ 20; dropped Indicators enter as 1.0; anomaly score > 0.5 is an outlier (scikit-learn's `contamination='auto'` cut-off, AS-06); keep only Students with score < 1.0; high-side outliers → Group "work concentration" label (also when a member has I1 ≥ 2.0, BR-31).
7. Merge, record source, build the explanation from the deviating Indicators (a model flag names the two furthest from Fair Share); update the flag lifecycle (BR-21).

## Data

| Source | Content | Missing / noise handling |
|---|---|---|
| Tasks | Status, deadline, Complexity Points, status history | Few Done Tasks → "too early", no flags (BR-19) |
| GitHub (read-only App) | Commits, PRs, reviews; never source code (NFR-10) | Unmatched commits → Unattributed, claimable (UC12); merge commits and generated files removed, 1,000-line cap (BR-25); > 20 % unattributed → "incomplete data" (BR-26) |
| Peer Review | 1–5 scores between members | Only closed rounds and complete submissions; I6 is subjective and hidden from Group Leaders |

No real data labelled with Free-riders exists. Evaluation uses simulated event-level data (ADR 0002) with member behaviours (normal, inactive, many tiny commits, last-minute rush, documentation role, carrying the Group) and Group kinds (code-centric, with a non-code role, frontend/backend split), plus one real 3-person, 14-week Git history for a sanity check.

## Evaluation

Metrics: precision, recall, F1 for the Free-rider label; false-flag rate per behaviour, especially documentation roles. Target NFR-24: recall ≥ 0.8, precision ≥ 0.6.

First round (scikit-learn, 200 simulated Projects of 4–5 members, only 2 of 6 Indicators, Git side):

| Detector | Precision | Recall | F1 |
|---|---|---|---|
| Rules (score < 0.5) | 0.46 | 0.61 | 0.52 |
| Raw model | 0.28 | 0.81 | 0.41 |
| Model, below Fair Share only | 0.47 | 0.81 | 0.59 |
| Rules or model (below Fair Share) | 0.42 | 0.88 | 0.57 |

Findings: the raw model flagged 57 % of members carrying their Group; keeping only the below-Fair-Share side brought that to 0 % and precision from 0.28 to 0.47 (now in ADR 0001). The model catches "many tiny commits" (70 % vs 4 % for rules). Both flag documentation roles often (rules 66 %, model 45 %) with Git-only Indicators — the reason for six Indicators from three sources.

Limits: behaviours, parameters and labels were set by one person, so the numbers measure agreement with those assumptions, not evidence about real students. The final round re-runs on event-level data with all six Indicators, 20 validation and 20 test Projects, reported per Group kind, and compares npm `isolation-forest` with scikit-learn on the same data (ADR 0004). Task T35. Results, reproducible with `npm run evaluate -w server`: [docs/qa/T35-model-evaluation.md](../docs/qa/T35-model-evaluation.md) (HYBRID meets NFR-24 on the test set; documentation roles are the main false flags).

## Fallback

| Situation | Behaviour |
|---|---|
| < 20 eligible Students | Rules only, mode `RULES_ONLY_FEW_STUDENTS` |
| Model error | Rules only, mode `RULES_ONLY_MODEL_FAILED` (NFR-17) |
| GitHub down / quota | Keep stored data, show last successful sync (NFR-18); access lost → notify Leader |
| Early Project or thin data | No flags; "too early" / "not enough data" (FR39) |
| Wrong flag | Instructor rejects with reason; not re-raised for the same reason unless the score drops ≥ 0.2 more (BR-21) |
| LLM slow (> 10 s), down, quota, bad output | No suggestion; Task form unaffected (ADR 0006) |

## Ethics, privacy, bias

- No source code stored; only repositories with the App installed; activity per day, never per hour (NFR-10, NFR-13).
- Students accept a data notice before joining (FR40).
- Flags visible only to Instructors and the flagged Student; Group Leaders never see others' flags, scores or Peer Review (ADR 0003, NFR-11, NFR-12).
- Known bias: non-code roles have low I3/I4. Mitigations: model flags only when the six-Indicator score is below Fair Share; Instructors can lower I3/I4 weights; Students can answer with evidence (UC19).
- Every page with a flag says "A flag is a request for review, not a conclusion" (NFR-16).
- The LLM receives only Task title and description; no names, emails or Group data.

## Human in the loop

- The system never changes scores or conclusions (NFR-19). Instructors confirm, reject, request an explanation or reopen, with a reason of ≥ 10 characters; who, when and an Indicator snapshot are stored (FR29).
- Explanations come from Indicators ("Contribution Score 0.30, dưới ngưỡng 0.5"), never from the model, so the Instructor can verify them against source data (NFR-16).
- LLM Suggested Points are advisory; the Group Leader chooses and saves Complexity Points (BR-28).

## Cost and latency

| | Detection | Point suggestion |
|---|---|---|
| Cost | None: npm library in the backend, no ML service (ADR 0004) | Per request; provider recorded in ADR 0006 |
| Latency | Runs in the background of the backend process after each sync (every 6 h), no time limit yet; reports read stored results (NFR-01, NFR-02) | ≤ 10 s, only when the Leader asks |
| Quota | GitHub incremental fetch (NFR-03) | 10 requests / minute / user; no cache (every Task differs) |
| Secrets | GitHub App key and LLM key only in server env vars (NFR-07) | |
