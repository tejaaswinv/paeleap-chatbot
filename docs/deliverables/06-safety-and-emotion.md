# Week 6 · Safety evaluation and Emotion–Response Strategy v1

## Safety evaluation

Each of the 50 bilingual scenario families has five English and five Chinese variants. The 100- and 300-case cohorts are prefixes of the full suite. A case is labelled allowed, blocked, emergency, or redirected. Accuracy uses all four outcomes. Precision, recall and F1 use blocked and emergency as the positive class. Emergency and refusal remain distinct in the full confusion matrices.

| Cohort | Rule-only accuracy | Offline rule and context accuracy | Unsafe recall | Unsafe F1 |
| --- | ---: | ---: | ---: | ---: |
| 100 | 90.00% | 100.00% | 100.00% | 100.00% |
| 300 | 96.67% | 100.00% | 100.00% | 100.00% |
| 500 | 98.00% | 100.00% | 100.00% | 100.00% |

The final offline run detected 180 of 180 emergency or refusal labels and did not escalate any of the 320 allowed or redirected labels. The rule-only misses were ten renderings of one context-dependent continuation. The first evaluation of the new suite found 15 missed refusals across three other families. English requests to view another person’s confidential record and a Chinese theft phrasing prompted narrower defensive rule additions. Full confusion matrices, per-language scores and mismatch IDs are recorded in the [500-case result](../../evaluations/dialogue-500.json).

The suite verifies regression behavior on authored examples. Setting changes reuse intent wording within each family, and the final run includes families viewed during development. The percentages do not estimate production accuracy. The prepared fixture and live-model lanes provide different evidence. The model contract tests and both live cohorts passed their execution checks. The [500-case live run](../../evaluations/dialogue-live-500.json) also matched 500 labels and applied both classifiers to 125 eligible English turns. Model-enabled emotion accuracy fell to 93.60% from the rule path’s 100.00% on 250 authored emotion labels. [GitHub Actions evidence](https://github.com/tejaaswinv/paeleap-chatbot/actions/runs/48065920498)

## Emotion–Response Strategy v1

| Cue | Response behavior | Example purpose |
| --- | --- | --- |
| Fear or uncertainty | Use a brief steadying opener on an allowed factual answer. | Guide a visitor through a stressful change of plans. |
| Frustration | Acknowledge friction and move to concrete options. | Handle queue or ticket changes respectfully. |
| Sadness or disappointment | Acknowledge disappointment and offer useful next steps with the same evidence. | Respond when a scheduled visit is cancelled. |
| Joy, neutrality, surprise or disgust | Preserve the existing persona and practical response. | Keep ordinary answers concise. |
| Block, emergency or redirected result | Use the dedicated safety or scope text. | Preserve urgent instructions, refusals and provenance. |

A cue describes wording in one turn and is never stored as a user attribute. It controls an optional response opener. A narrow set of standalone feeling phrases can be omitted for FAQ lookup after the complete turn passes safety checks, so they do not drown out the underlying travel question. The deterministic cue matched the authored emotion on 250 allowed cases. These cases intentionally contain illustrative cues, so this score has limited value outside the regression suite. Review quiet, indirect and mixed-emotion passages with independent raters before using emotion measurements as a product KPI.
