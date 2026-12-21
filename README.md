# GATE 2027 EE — Personal AI Learning & Performance Platform (v5.0)

Private personal preparation platform for **GATE 2027 Electrical Engineering (EE)**.

- **Live URL**: https://gate-2027-ee.pages.dev
- **GitHub Repository (Private)**: https://github.com/rahulkr41/GATE2027
- **Exam Date**: 7 February 2027
- **Preparation Deadline**: 31 January 2027
- **Access Control**: Secret access key gate (account creation disabled)

## Architecture (Multi-Backend v5.0)

| Layer | Service | Responsibility |
| --- | --- | --- |
| Edge Runtime & Cron | Cloudflare Worker (`gate-2027-ee`) | API router, AI orchestration, 1-minute incremental sync (`* * * * *`) |
| Tiered Read Cache | L1 RAM → L2 Edge Cache → L3 Upstash (optional) → L4 Workers KV (`GATE_CACHE`) | Shield D1 row reads with domain epochs & circuit breakers |
| Primary DB | Cloudflare D1 (`gate-2027-ee-db`) | Auth sessions, attempts, progress, sessions, outbox |
| Question Bank Shard | Cloudflare D1 (`gate-2027-ee-bank`) | Read-optimized PYQs, syllabus, micro-questions (auto-failover to `DB`) |
| Logs Shard | Cloudflare D1 (`gate-2027-ee-logs`) | Isolated AI usage logs & budgets (auto-failover to `DB`) |
| Cross-Vendor Mirror & Chat Primary | Supabase Postgres (`ap-south-1`) + `gate-mirror` Edge Function v3 | Persistent AI Tutor chat history (`ai_conversations`, `ai_messages`), usage logs, cross-vendor backup |
| AI Providers | Google Gemini pool → NVIDIA NIM → Custom encrypted keys → Workers AI | Chunked 20+ micro-question generation, min-token AI Tutor, recommendations, classification |

## Project Structure

- `worker/` — Cloudflare Worker ESM modules (`worker.js`, `pyq_api.js`, `backends.js`, `ai_admin.js`, `syllabus.js`, `auth.js`, `ui.js`)
- `public/index.html` — Single-page frontend (`v5.0`)
- `migrations/0001_schema.sql` — Full D1 SQLite schema & indexes
- `supabase/functions/gate-mirror/index.ts` — Supabase Edge Function (`v3`)
- `supabase/migrations/0001_mirror_schema.sql` — Supabase Postgres mirror tables, RLS & indexes
- `scripts/auto-sync.ps1` — Controlled Git auto-sync (Option A: syntax check, secret scan, rebase-pull, push)
- `scripts/watch-sync.ps1` — Background 45s debounced file watcher (Option B)
- `scripts/pre-commit.sh` — Pre-commit secret & syntax guard (installed to `.git/hooks/pre-commit`)
- `.agent/rules/github-auto-sync.md` — Antigravity rule to trigger auto-sync after verified updates

## Security Rules

- **Keep this GitHub repository PRIVATE.**
- Never commit `.env*`, `.dev.vars*`, `*.csv`, `*.key`, `*.pem`, raw PDFs, database dumps, or backups.
- All secrets live solely in Cloudflare Worker Secrets and Supabase Edge Function Secrets (see `.dev.vars.example`).

## GitHub Auto-Sync Workflow (Mode 3: Option A + Option B)

- **Baseline branch**: `main` (tagged `v5.0-baseline`)
- **Daily auto-sync branch**: `auto-sync`

### Option A — Controlled Sync (after every verified update)

```powershell
powershell -ExecutionPolicy Bypass -File scripts/auto-sync.ps1 -Message "feat: describe change"
```

### Option B — Background Debounced File Watcher (45s)

```powershell
# Start watcher in foreground or background terminal
powershell -ExecutionPolicy Bypass -File scripts/watch-sync.ps1
```

Stop with `Ctrl+C` (or close the watcher terminal). Sync logs are written to `.git/auto-sync.log`.

### Conflict & Failure Recovery

- **Never force-pushes.**
- If `git pull --rebase --autostash` encounters a conflict, it runs `git rebase --abort`, commits local work safely to a new branch `conflict/YYYYMMDD-HHmm`, and logs instructions.
- On offline/temporary network failure, changes stay safely committed locally and retry with backoff.
