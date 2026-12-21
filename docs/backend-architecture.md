# Multi-Backend Architecture & Reliability

To stay fast and dependable under heavy daily study sessions on serverless free-tier quotas, the backend separates **hot reads**, **bulk catalog storage**, **write-heavy logs**, **external backups**, and **AI orchestration**.

<p align="center">
  <img src="assets/architecture-diagram.svg" alt="Multi-Backend Edge Architecture" width="100%" />
</p>

---

## 1. 4-Tier Read Cache Shield

Every read-heavy route flows through `cachedFetch(env, { domain, key, ttlSec, memTtlSec })` in `worker/backends.js`:

| Tier | Backing Store | Scope | Purpose |
| --- | --- | --- | --- |
| **L1** | Isolate RAM `Map` | Single Worker isolate | Sub-millisecond shield (max 160 hot keys) |
| **L2** | Cloudflare Edge Cache API | Regional PoP | Unlimited free HTTP reads across requests |
| **L3** | Upstash Redis REST *(optional)* | Global | Shared cross-PoP cache when configured |
| **L4** | Cloudflare Workers KV (`GATE_CACHE`) | Global persistent | Read cache & domain epochs (`bank`, `micro`, `syllabus`) |
| **Origin** | D1 Shards / Primary | Persistent SQL | Loaded only on cache miss |

### Domain-Epoch Invalidation
Instead of slow wildcard key deletes, mutations bump a numeric epoch (`bumpEpoch(env, ["bank", "micro"])`). Old keys naturally expire without scanning or issuing unnecessary KV writes. Volatile domains (`dash`, `perf`, `ai`) store epochs in D1 only to preserve daily KV write limits.

---

## 2. Database Sharding & Cross-Vendor Mirroring

| Store | Role | Failover |
| --- | --- | --- |
| **D1 Primary (`DB`)** | Auth sessions, attempts, test sessions, planner, mistakes, outbox, sync state | Authoritative core |
| **D1 Bank Shard (`DB_BANK`)** | Read-optimized syllabus, PYQs, micro-questions, dependencies | Auto-falls back to `DB` via circuit breaker |
| **D1 Logs Shard (`DB_LOGS`)** | Isolates AI usage logs & write locks | Auto-falls back to `DB` via circuit breaker |
| **Supabase Postgres** | Primary store for AI Tutor chat history & usage logs; cross-vendor backup | Auto-falls back to D1 `DB` / `DB_LOGS` |

### Conceptual Entity Groups
*(Raw production DDL migrations are intentionally omitted from this public repo.)*
- **Identity & Auth**: user profile, hashed session tokens
- **Syllabus & Bank**: subjects, chapters, topics, subtopics, PYQ questions, options, answer provenance, verification records, extraction jobs
- **Adaptive Learning**: micro-questions, concept dependencies, path sessions (with isolated drafts), question attempts, bookmarks
- **Study Tools**: mistake notebook, SM-2 revision items / formulas, study plans, tasks, performance snapshots
- **AI & Sync**: usage logs, model budgets, encrypted provider configs, conversations, messages, sync outbox, sync state, cache epochs

---

## 3. Write-Limit Protection & 1-Minute Incremental Sync

- **Delta-only micro-question writes**: Newly generated chunks copy only delta rows to `DB_BANK` using `INSERT OR IGNORE` instead of rewriting entire paths.
- **ID-diff shard sync**: `/api/system/sync-shards` compares IDs before batch-inserting only missing rows (**0 writes** when already in sync).
- **Scheduled cron (`* * * * *`)**: `runOneMinuteSync(env)` drains pending `sync_outbox` items incrementally (0 D1 writes when empty) and sends a lightweight Supabase heartbeat ping every 15 minutes so Free Tier databases do not pause from inactivity.
- **Dead-letter recovery**: Failed outbox items retry with progressive delay and transition to `dead_letter` after 5 attempts for manual inspection.

---

## 4. Circuit Breakers

Each optional backend (`kv`, `upstash`, `d1_bank`, `d1_logs`, `supabase`) has an independent circuit breaker:
- Opens after **3 consecutive failures** for a **30-second cooldown**
- Immediately routes traffic to healthy fallback tiers so UI operations remain responsive during provider outages or HTTP 429/503 spikes

---

## 5. Multi-Provider AI Router

Requests route automatically across configured backends (`worker/worker.js`):
1. **Google Gemini Key Pool** — round-robin rotation with 12-second per-key cooldown on `429`/`503`
2. **NVIDIA NIM** — fallback with thinking disabled for strict JSON tasks
3. **Custom Encrypted Providers** — user-added keys stored with AES-256-GCM encryption
4. **Cloudflare Workers AI** — native final fallback

### JSON Hardening for Structured Generation
AI responses pass through `extractJsonBlock` → `stripTrailingCommas` → `sanitizeJsonStrings` → `recoverMicroObjects` so malformed escapes or truncated arrays never silently discard valid generated questions.
