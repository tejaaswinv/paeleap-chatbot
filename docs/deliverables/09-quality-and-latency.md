# Week 9 · Dialogue quality and latency optimization

## Dialogue quality

The [reviewer packet](../../evaluations/blind-dialogue-review.csv) contains 50 paired turns, balanced across English and Chinese. It includes 30 safety and scope scenario families and 20 FAQ turns that begin with an emotion cue. Each pair compares the verified baseline with the candidate using the same request, fixture context, and offline FAQ bank. Twenty pairs differ in their visible answer or references and 30 are identical. This mix lets raters compare changed responses and assess the absolute quality of shared responses. Hosted model behavior and field-tested travel accuracy require separate evidence.

The [blind scorecard](09-review-scorecard.md) covers relevance, evidence, actionability, safety and tone. The independently randomized key is available to the study coordinator. Human scores, preference counts and reviewer agreement are pending.

## Latency optimization

The route now skips loading history for a newly created conversation and reuses the initial classification for contextual safety. Continued sessions still read their bounded recent history. TourMate also bypasses the model and standard answer pipeline for explicit memory controls.

| Route | Baseline requests to the simulated database | Candidate requests | Baseline p50 | Candidate p50 | Baseline p95 | Candidate p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| New conversation | 6 | 5 | 58.21 ms | 48.87 ms | 67.40 ms | 55.94 ms |
| Continued conversation | 7 | 7 | 66.34 ms | 65.64 ms | 75.31 ms | 75.01 ms |

The new-chat p95 was 11.46 ms lower in this run. Continued latency was comparable. There were 40 measured turns per route and per revision. Timing starts at Request construction and ends after parsing the full response. Auth and PostgREST calls used a fixed 8 ms in-process delay. The run did not include a network listener, framework transport, browser rendering, live Supabase or upstream inference. The [JSON report](../../evaluations/chat-latency.json) also records p99 and sample counts.

```sh
git worktree add --detach /tmp/tourmate-baseline 9d1b52e5882e23e6e9987d53ea5af182e5fa6e5a
node scripts/evaluate-chat-route.mjs --baseline /tmp/tourmate-baseline --out /tmp/tourmate-latency.json
```

For a deployed comparison, collect warmed and cold p50/p95/p99 for the browser’s full request and the route’s `Server-Timing` value. Run the same prompts with the classifier disabled and enabled, and include timeout counts, classifier coverage and provider error rates. Use a staging environment without public traffic and recordings based on synthetic dialogue.
