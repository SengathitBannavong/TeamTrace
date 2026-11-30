---
status: accepted
---

# Flag contribution with statistical rules plus an anomaly-detection model

A Group has only 4–5 members, too few for a model to detect anomalies inside one Group, yet the course requires the AI feature to sit in the real workflow. We use both: three statistical rules that compare Indicators with Fair Share, and an Isolation Forest model run on the Indicators of every Student in the same Project. A flag is raised when either one fires, and its source is always recorded. A model result becomes a flag only when the Student's Contribution Score is below Fair Share.

## Considered options

- **Rules only** — every flag is explainable and the topic allows it, but it risks not being seen as an AI feature.
- **Model only** — says who is abnormal but not why, while the topic asks for Indicator explanations; unusable for small Projects.

## Consequences

- A flag's explanation always comes from the Indicators, never from the model.
- The model never removes a rule flag.
- The model finds what differs from the others regardless of direction. The first test (`experiments/if_first_test.py`, team-internal) showed the raw model flagged more than half of the members who carried their Group. We therefore keep only the below-Fair-Share side; high-side anomalies become the Group "work concentration" label.
- With fewer than 20 eligible Students, or when the model fails, the system uses rules only and says so in the report.
- Every Indicator must be a multiple of Fair Share so that Students in different Groups are comparable.

## One model across Groups with different topics

Groups in one Project may work on different topics, so project size, commit counts and Complexity Point scales differ a lot. The model can still run on all Students together because it never sees raw values, only how many times their Fair Share each Student achieved within their own Group. Someone with 40 of 400 commits in a group of five and someone with 8 of 80 in a group of five both get 0.5. Topic size, difficulty, Group size and each Group's own point scale cancel out; what is compared across Groups is "is work evenly spread inside the Group", which does not depend on the topic.

What normalisation does not remove is the division of labour a topic causes: in a design- or documentation-heavy Group, a member who commits little but really works has low I3 and I4. This is mitigated:

- The model can flag only Students whose Contribution Score over all six Indicators is below Fair Share, not just low Git Indicators.
- A flag is a request for review; the Instructor decides and can ask for an explanation, and the explanation says which Indicators are low.
- The evaluation dataset must contain Groups with different divisions of labour (ADR 0002). If the model often flags real workers in such Groups, consider lowering the Git Indicator weights for that Project or running the model per topic type.
