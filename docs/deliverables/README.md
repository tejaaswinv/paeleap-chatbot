# TourMate delivery and evidence

This handover covers the ten-week Paeleap chatbot brief. The baseline was the GitHub `main` commit `9d1b52e5882e23e6e9987d53ea5af182e5fa6e5a`. Evaluations use synthetic travel dialogues, a private-model integration fixture and live checkpoint run, an embedded PostgreSQL engine and an offline chat-route benchmark.

| Week | Deliverable | Result |
| --- | --- | --- |
| 1 | [Requirements and hardware](01-requirements.md) | Requirements and prototype host verified. Dedicated hardware purchase and venue commissioning are open. |
| 2 | [Ten-dialogue mini-project](02-mini-project.md) | Rule predictions and comparison with contextual decisions recorded per dialogue. |
| 3 | [One-page summary](03-one-page-summary.md) and [100-case report](../../evaluations/dialogue-100.json) | Bilingual rule screening and emotion cues implemented and evaluated. |
| 4 | [Model setup and calibration](04-model-evaluation.md) and [300-case report](../../evaluations/dialogue-300.json) | Pretrained service and Node integration implemented. Synthetic model responses exercised approval, refusal, timeout and language paths. Both pinned checkpoints ran on GitHub Actions. See the [300-case live result](../../evaluations/dialogue-live-300.json). |
| 5 | [Three-layer design](03-one-page-summary.md) and [500-case report](../../evaluations/dialogue-500.json) | Contextual checks connected and offline evidence produced. The report distinguishes rules, context and model activity. See also the [500-case live result](../../evaluations/dialogue-live-500.json). |
| 6 | [Safety evaluation and Emotion–Response Strategy v1](06-safety-and-emotion.md) | Four-way accuracy and unsafe-class recall, precision and F1, plus bilingual response mapping. |
| 7 | [Memory prototype and results](07-08-memory.md) | Bounded account-scoped preferences tested across sessions and a database reopen. |
| 8 | [Memory evaluation and participant study](07-08-memory.md) | Scripted retrieval results and a 10-person study kit. The invention disclosure was delivered privately. Participant results are pending. |
| 9 | [Dialogue quality and latency](09-quality-and-latency.md), [scorecard](09-review-scorecard.md) and [50-turn reviewer packet](../../evaluations/blind-dialogue-review.csv) | Comparison packet and measured route latency. Independent human scores and hosted latency are pending. |
| 10 | [Demo, operational handover and roadmap](10-handover.md) | Demo commands, implementation and support notes, deployment gates and ownership handoff. |

The JSON metrics and reproducible scripts are in [evaluations](../../evaluations/) and [scripts](../../scripts/). The [root deployment guide](../../DEPLOYMENT.md) covers the original Supabase and FAQ setup.
