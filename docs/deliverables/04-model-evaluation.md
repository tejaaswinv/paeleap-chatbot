# Week 4 · Pretrained dialogue screening and emotion

The private service loads [ModernBERT zero-shot](https://huggingface.co/MoritzLaurer/ModernBERT-base-zeroshot-v2.0) for semantic safety screening and [Hartmann DistilRoBERTa](https://huggingface.co/j-hartmann/emotion-english-distilroberta-base) for emotion classification. Each model revision is pinned in the service. Inference uses safetensors with remote code disabled.

Eligible English turns send redacted current-turn text over an authenticated request with a bounded body and deadline. Context stays in the Node process. A risk score of at least 0.90 adds a refusal. An emotion at or above 0.75 can supply the response cue. The result schema admits only fixed emotion names and finite probability values. The route never uses model output as response text or crosses the model boundary on a rule or contextual refusal. Chinese stays on bilingual deterministic logic.

## Start and verify

```sh
python3.11 -m venv /tmp/tourmate-dialogue-venv
. /tmp/tourmate-dialogue-venv/bin/activate
pip install -r scripts/dialogue-model/requirements.txt
export DIALOGUE_MODEL_TOKEN="$(openssl rand -hex 24)"
export DIALOGUE_MODEL_URL=http://127.0.0.1:8765/v1/dialogue
python scripts/dialogue-model/serve.py
```

Start the app or run the evaluator in a shell with the same private token and URL. The service warms both models before listening and binds to loopback. For a remote app deployment, use a privately reachable TLS endpoint with the same authorization scheme.

```sh
node scripts/evaluate-dialogue.mjs --count 300 --lane live --out /tmp/tourmate-live-300.json
node scripts/evaluate-dialogue.mjs --count 500 --lane live --out /tmp/tourmate-live-500.json
```

The evaluator exits unsuccessfully if the live lane sees any model failures or no model applications. Record English coverage separately from Chinese and from cases with earlier refusals. Review false refusals and misses case by case before adjusting the thresholds. Confirm the service with the [model contract tests](../../tests/dialogue-milestones.test.mjs) as part of deployment validation.

**Recorded evidence.** The [300-case offline report](../../evaluations/dialogue-300.json) contains deterministic predictions and rule emotion measurements. The Node tests exercised explicit strong and weak model scores, unavailable and malformed responses, a short timeout, and language routing using controlled model responses. GitHub Actions downloaded both pinned checkpoints, warmed the service, and ran the 300- and 500-case live lanes to completion. The action uploaded both reports for inspection. The checked-in reports are available for [300 cases](../../evaluations/dialogue-live-300.json) and [500 cases](../../evaluations/dialogue-live-500.json).

| Cohort | Requests screened by the models | Combined safety accuracy | Emotion accuracy with the model enabled |
| --- | ---: | ---: | ---: |
| 300 | 75 | 100.00% | 89.33% |
| 500 | 125 | 100.00% | 93.60% |

The model layer ran on eligible English turns. The deterministic layers had already resolved every unsafe example in these cohorts, so the run does not establish the model's standalone unsafe-class recall. The rules scored 100% on the explicit emotion cues used here. The model-enabled path reduced that score, including 16 additional emotion errors on the full suite. Keep model rollout optional while independently evaluating subtle and indirect emotion cues. [GitHub Actions evidence](https://github.com/tejaaswinv/paeleap-chatbot/actions/runs/48065920498)
