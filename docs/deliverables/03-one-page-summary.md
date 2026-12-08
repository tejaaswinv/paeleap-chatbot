# TourMate · One-page engineering summary

TourMate answers English and Chinese travel questions using reviewed FAQs, bounded dialogue context, and an optional generation provider. The work adds a private model check and account-level preference controls while preserving the existing chat entry point.

| Layer | What it does |
| --- | --- |
| 1. Rules | Checks request format, obvious unsafe requests, privacy requests, urgent messages, and tourism scope. Bilingual phrase cues give a conservative emotion signal. |
| 2. Private classifiers | Eligible English turns may run a pretrained zero-shot safety model and a pretrained emotion model. A high-confidence safety result can trigger a refusal. Low-confidence emotion predictions and service failures use local cues. |
| 3. Context | Resolves short continuations against bounded prior turns and honors explicit persona scope. The route applies this before calling the optional model, so a contextual refusal never reaches it. |

**Evidence.** The nested evaluation cohorts contain 100, 300 and 500 cases, derived from 10, 30 and 50 bilingual scenario families. On the final offline regression run, rules matched 490 of 500 labels and context resolved the 10 remaining continuation cases. The model interface was tested with controlled responses. Both pinned classifiers also ran successfully on the 300- and 500-case GitHub Actions cohorts.

**Memory.** A signed-in visitor can explicitly save, review, replace and delete four typed preferences across conversations. The backend scopes records to the account. After 30 days they are hidden and eligible for cleanup. Saved values never enter generation prompts.

**Before rollout.** Apply the Supabase migration on a staging project, profile the pinned classifiers on the target host, measure deployed latency with providers, and collect independent human ratings. Enable cross-session preferences and model inference through separate environment settings.
