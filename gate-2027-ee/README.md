# GATE 2027 EE — Personal AI Learning & Performance Platform

Production source code for the **GATE 2027 Electrical Engineering (EE)** preparation platform deployed on **Cloudflare Workers + D1 (SQLite) + Workers AI**.

- **Live URL**: https://gate-2027-ee.pages.dev
- **Access**: Private Secret Key authentication (public signup/login disabled).
- **UI Build**: `v4.6` (`public/index.html`, gzip+base64 served via D1 `app_assets` table with in-isolate caching).

## Architecture

```
gate-2027-ee/
├── worker/
│   ├── worker.js       # Main Worker router, AI failover pool, strict JSON recovery, dashboard/tutor/planner APIs
│   ├── pyq_api.js      # 6-year PYQ bank, filters, 20+ micro-question chunked generator, retakes, performance, sync
│   ├── ai_admin.js     # AI usage dashboard, token tracking, user budgets, AES-256-GCM custom key CRUD
│   ├── auth.js         # Private Secret Key SHA-256 verification & HttpOnly session cookies
│   ├── syllabus.js     # Official GATE 2027 EE syllabus hierarchy, answer matcher, SM-2 & metrics helpers
│   └── ui.js           # Serves cached gzip+base64 SPA from D1 app_assets
├── public/
│   └── index.html      # Single-file Tailwind + KaTeX + Chart.js UI (v4.6)
├── migrations/
│   └── 0001_schema.sql # Complete Cloudflare D1 SQLite schema (35 tables + indexes)
├── wrangler.jsonc      # Cloudflare Worker config (placeholders only — zero secrets)
├── .dev.vars.example   # Local secret variable names template
└── package.json
```

## Key Features

- Dual real-time countdowns: **31 January 2027** (Preparation Deadline) & **7 February 2027** (GATE 2027 Exam).
- **400 extracted PYQs (2021–2026)** with official key distinction (`official_verified` vs `missing` vs `ai_suggested`).
- **7-Level Micro-Question Learning Path**: Chunked `Generate 20`, `Finish (X/20)` partial-recovery, `+ Add 10 More`, spoiler-free hints, `"Yes, you got it right!"` validation, auto completion report, and **Retake** session archiving with Run #1 vs Run #2 comparison.
- **Multi-Provider AI Routing & Failover**: Round-robin Google Gemini key pool (`gemini-3.5-flash-lite`) with `responseSchema` strict JSON output, NVIDIA NIM fallback (`nvidia/nemotron-3.5-lightning-30b-a3b`), custom AES-256-GCM user keys, and native Cloudflare Workers AI fallback.
- **Real-Time Sync (`↻ Sync`)**: Reconciles `micro_questions`, `pyq_questions`, `micro_path_sessions`, `extraction_jobs`, and invalidates cached dashboard views on every mutation.
- **Settings & Token Usage Dashboard**: Measured input/output/total tokens, daily stacked chart, optional user-defined budgets with 80%/exhausted warnings, and custom encrypted API keys.

## Setup & Deployment (Cloudflare)

1. Install dependencies:
   ```bash
   npm install
   ```
2. Create a D1 database and update `database_id` in `wrangler.jsonc`:
   ```bash
   npx wrangler d1 create gate-2027-ee-db
   npm run db:init
   ```
3. Configure encrypted secrets (never commit keys):
   ```bash
   npx wrangler secret put GEMINI_API_KEY
   npx wrangler secret put GEMINI_KEY_POOL
   npx wrangler secret put NVIDIA_API_KEY
   npx wrangler secret put CONFIG_ENC_KEY
   ```
4. Deploy Worker:
   ```bash
   npm run deploy
   ```
5. Upload `public/index.html` (gzip+base64) to D1 `app_assets` via `POST /api/admin/ui-asset` after unlocking with your access key.

## Security Notes

- No API keys, tokens, `.env`, `.dev.vars`, or raw uploaded PDFs/CSVs are committed to this repository.
- All credentials belong strictly in Cloudflare Worker Secrets or encrypted D1 rows (`ai_provider_configs`).
