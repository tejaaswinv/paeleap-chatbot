# Weeks 7–8 · Memory prototype and evaluation

The preference profile is a separate store arranged by account and category. An authenticated RPC derives the account from `auth.uid()`. The database admits four fixed categories, and an atomic upsert replaces the value within a category. The route reads only on an explicit command, presents diet and transit first, and can retrieve or delete a single field. Existing chat conversations continue to use the original recent-turn window.

| Action | Example |
| --- | --- |
| Save or replace | `Remember my pace is relaxed` |
| Retrieve one field | `What is my saved pace?` |
| Review all fields | `Show my saved travel preferences` |
| Delete one field | `Forget my pace` |
| Delete all fields | `Forget my travel preferences` |
| Read or write in Chinese | `查看我的旅行偏好` or `记住我的交通是地铁` |

| Category | Supported values |
| --- | --- |
| Diet | vegetarian, vegan |
| Transit | metro, walking, rail, taxi |
| Pace | relaxed, balanced, packed |
| Budget | low, medium, high |

Expiry is enforced during retrieval. Expired records are removed during the owner’s next preference operation. Operators with a stricter physical retention requirement should run a scheduled privileged deletion of expired rows. Each account is limited to four rows. No preference data is passed to the FAQ or generation provider.

## Retrieval evaluation

The [SQL evaluation](../../evaluations/memory-results.json) uses two synthetic accounts, a real embedded PostgreSQL database, authenticated role changes and a database reopen. All 18 retrieval checks matched exactly and all seven controls passed. Checks covered empty profiles, individual fields, full profiles, account isolation, bilingual commands, overwrite behavior and deletion. The controls included size caps, expiry cleanup, vocabulary enforcement, and role/identity checks.

```sh
node scripts/evaluate-memory.mjs --out /tmp/tourmate-memory-results.json
```

The run verifies the SQL migration on a local PostgreSQL engine. Supabase token integration, deployment grants, production concurrency and backup retention still need staging verification. The [participant study kit](08-preference-study.md) is ready for ten participants. No participant responses were collected. The invention disclosure draft is available separately from the public repo.
