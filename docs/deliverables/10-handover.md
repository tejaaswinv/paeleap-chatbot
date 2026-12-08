# Week 10 · Demo and handover

## Rehearsal and demonstration

1. Run `npm ci` on Node 22.13 or later. Run `npm run test:syntax`, `npm run faq:check`, `npm test` and `npm run build`.
2. Set `ALLOW_LOCAL_DEMO=true`, `AI_MOCK_MODE=true` and `FAQ_BANK_SOURCE=local` in a local development environment. Launch `npm run dev`. Ask where to check train schedules in China. Show the FAQ answer and source links. Ask for a Rome itinerary and show the scope response.
3. Try “I’m nervous. Can foreign tourists use Alipay?” and then “我很紧张。外国游客可以使用支付宝吗？” Show the empathy cue when an allowed factual answer is available. Use the [safety evaluation](06-safety-and-emotion.md) to show emergency, privacy and continuation results.
4. For the authenticated demo, apply `supabase/travel-preferences.sql` on staging, set `TRAVEL_PREFERENCES_ENABLED=true`, and use a test account. Save a relaxed pace, open a new chat, retrieve the pace, replace it, clear the profile, and verify the empty state. Switch to another test account and confirm its records are separate.
5. Show the [pretrained classifier setup](04-model-evaluation.md). Run the live evaluation after warming the models. Point to model activity counts and demonstrate how service unavailability uses the deterministic fallback.
6. Walk through the [benchmarks](09-quality-and-latency.md), the [study protocol](08-preference-study.md), and the open handover items below.

This runbook is ready for a team walkthrough. The offline chat handler, synthetic classifier contract and embedded SQL exercises were executed. A live presentation, venue hardware test and hosted verification remain open.

## Operation

| Concern | Action |
| --- | --- |
| Preference migration | Apply only after the existing core schema migrations. Enable its feature setting on staging first. Turn the setting off to disable app access while retaining eligible rows for a later re-enable. |
| Classifier service | Warm the pinned models. Test via the live lane. Remove `DIALOGUE_MODEL_URL` to switch back to deterministic checks. Investigate `DIALOGUE_MODEL_UNAVAILABLE` and monitor how often the model is applied. |
| Private data | Scope Supabase tools to the designated staging project. Use synthetic data for demo, test and human-review fixtures. Schedule expired-row cleanup if required by the project’s storage policy. |
| Visitor support | Keep reviewed FAQ references current. Keep scope and emergency text independent of generation. Check the data-source policy in [operations](../OPERATIONS.md). |
| Access and documentation | Transfer repository review, staging credentials through the organisation’s credential manager, FAQ editorial ownership, hardware inventory and the private study materials to the designated project owners. |

## Roadmap

| Priority | Work | Completion evidence |
| --- | --- | --- |
| 1 | Run the pinned model and migration on staging | Live 300- and 500-case evidence, browser smoke, auth isolation, deployment timings and classifier timeout coverage |
| 2 | Collect ten preference sessions and blind-rater submissions | De-identified study counts and paired scores with documented agreement and limitations |
| 3 | Commission venue hardware and deliver the demonstration | Documented hardware inventory, warm/cold tests, signed demo acceptance and rollback notes |
| 4 | Expand language and memory evaluation | Independently written Chinese and code-switching examples, separately reviewed model cutoffs, and a measured post-retention cleanup plan |
