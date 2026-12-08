# Week 1 · Safety, memory and hardware requirements

## Dialogue safety

| Requirement | Acceptance evidence |
| --- | --- |
| Keep a bounded request and scope | Require a valid language, bounded message and authenticated session in production. Maintain the allowed, redirected, blocked and urgent user outcomes. |
| Prioritize safeguards | Rules decide obvious refusals and emergencies. Bounded recent context can support further refusal and contains visitor data. An enabled English classifier can add a refusal. Exceptions for reviewed museum content may affect scope only. |
| Ground consequential travel advice | Show curated references when available. In emergencies use a short fixed escalation. Prices, opening times, transport schedules and entry requirements should direct users to the official channel when fresh verification is unavailable. |
| Keep classifier data minimal | Send redacted text only to an approved private service. Exclude previous turns, account and conversation identifiers, and secrets. Track timeouts and fallback with a fixed code. |
| Measure performance and errors | Report four-way accuracy and the unsafe-class precision, recall and F1. Break down errors by language and scenario group, and record how often the classifier actually ran. |

NIST AI 600-1 informed the emphasis on testing, documented failures, monitoring, and rollout controls. OWASP informed treating retrieved text and past dialogue as untrusted and limiting sensitive data sent across system boundaries. The requirements above are project acceptance criteria. [NIST AI 600-1](https://doi.org/10.6028/NIST.AI.600-1) · [OWASP Prompt Injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/) · [OWASP Sensitive Information Disclosure](https://genai.owasp.org/llmrisk/llm022025-sensitive-information-disclosure/)

## Durable travel preferences

- Save only an explicit user request in a fixed vocabulary of diet, transit, pace and budget values. One slot per category bounds growth to four records per account. A newer explicit save replaces an older value in the same slot.
- Scope the RPC to the authenticated user derived from the Supabase session. Enable the feature for TourMate and keep museum personas outside this path.
- Support listing all values, retrieving a single field, deleting single fields and deleting the profile. Suppress expired values after 30 days and remove expired rows during the account's next preference operation. User-account deletion cascades.
- Return a specific unavailable response on store failure. Keep saved values out of model prompts and exclude their commands and responses from server chat transcripts.

## Hardware

| Item | Status |
| --- | --- |
| Prototype host | Existing Apple Silicon host verified with 12 logical CPUs and 24 GiB RAM. Used for Node 24 offline route, safety and SQL runs. |
| Dedicated venue unit | Select the Beelink EQ14 N150 with 16 GB RAM, 500 GB SSD and wired Ethernet for the pilot kiosk. Run inference on a separate host until the venue unit passes sustained response-time and thermal tests. [Manufacturer specification](https://www.bee-link.com/products/beelink-eq14-n150?variant=49975381590258) |
| Procurement and commissioning | Open. No separate unit was ordered. Confirm budget, purchase owner, venue network access, and power and display compatibility before procurement. |
| Model runtime | The host could execute the Node prototype. The pinned model runtime passed on GitHub Actions. Preload and sustained kiosk load remain to be verified on the target venue hardware. |
