---
status: proposed
---

# Evaluate contribution flagging on event-level simulated data

There is no real data labelled with who is a Free-rider. We start from simulated event-level data (Tasks, commits, PR reviews, Peer Review) generated from behaviour models of members, split by Project into a validation set of 20 Projects and a test set of 20 Projects, supplemented by the team's own real Git data.

## Groups with different divisions of labour

Groups in one Project may work on different topics (ADR 0001), so the behaviour model must mix several kinds of Groups in each Project, at least:

- **Code-centric** — everyone commits similarly.
- **With a non-code role** — one member does design or documentation, finishes Tasks on time, gets good Peer Review, but commits little.
- **Frontend / backend split** — lines changed differ a lot although everyone works fully.
- **Very small vs very large topics** — checks that Fair Share multiples really cancel topic size.

In each Group kind, include both real Free-riders and real workers whose role differs from the others, and measure per Group kind:

- **False-flag rate** for real workers who commit little, split by source (rules / model / both).
- **Recall** of real Free-riders in each Group kind, not only overall.

If the false-flag rate in Groups with a non-code role is clearly higher, try lowering the I3 and I4 weights or running the model per topic type, and record the result in ADR 0001.

**Not final.** Use this plan as the starting point and review it after the first test round: are the number of Projects and the Free-rider ratio right, are the behaviour models complete, and should the defaults (0.5 × Fair Share, at least 20 Students for the model) change? Target: NFR-24.
