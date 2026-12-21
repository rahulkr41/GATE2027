<p align="center">
  <img src="docs/assets/hero-banner.svg" alt="GATE 2027 EE AI Learning &amp; Performance Platform" width="100%" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Version-5.1-0ea5e9?style=for-the-badge" alt="Version 5.1" />
  <img src="https://img.shields.io/badge/Visitor%20Demo-5--Min%20Isolated%20Tour-8b5cf6?style=for-the-badge" alt="Visitor Demo Mode" />
  <img src="https://img.shields.io/badge/Runtime-Cloudflare%20Workers-f38020?style=for-the-badge&logo=cloudflare&logoColor=white" alt="Cloudflare Workers" />
  <img src="https://img.shields.io/badge/Databases-D1%20%2B%20Supabase%20Postgres-3ecf8e?style=for-the-badge&logo=supabase&logoColor=white" alt="D1 and Supabase Postgres" />
  <img src="https://img.shields.io/badge/AI-Gemini%20%7C%20NVIDIA%20NIM%20%7C%20Workers%20AI-6366f1?style=for-the-badge" alt="Multi-Provider AI" />
  <img src="https://img.shields.io/badge/License-MIT-34d399?style=for-the-badge" alt="MIT License" />
</p>

<p align="center">
  <strong>An AI-powered Electrical Engineering (EE) exam preparation platform built for GATE 2027 — featuring an isolated 5-minute Visitor Demo Mode, progressive 20+ micro-question learning paths, multi-year PYQ analytics, a token-optimized RAG AI Tutor with persistent chat history, and a resilient multi-backend edge architecture.</strong>
</p>

<p align="center">
  <a href="#visitor-demo-mode">Visitor Demo</a> •
  <a href="#key-features">Features</a> •
  <a href="#architecture">Architecture</a> •
  <a href="#documentation">Module Docs</a> •
  <a href="#quick-start">Quick Start</a> •
  <a href="#security-model">Security</a> •
  <a href="#future-scope">Roadmap</a>
</p>

---

## Purpose

Preparing for **GATE Electrical Engineering** from beginner level often breaks down when jumping straight into multi-concept Previous Year Questions (PYQs). This platform bridges that gap by turning every GATE question into a **prerequisite-linked sequence of 20+ progressive micro-questions** — teaching fundamentals, derivations, and problem-solving speed before measuring independent mastery.

### Target Milestones
- **Preparation Deadline**: `31 January 2027` (live countdown)
- **GATE 2027 Examination**: `7 February 2027` (live countdown)
- **Branch**: Electrical Engineering (EE) — all 10 official technical sections + General Aptitude

---

## Visitor Demo Mode

Anyone visiting a deployed instance can click **“Are you a Visitor? Try 5-Min Demo”** right beneath the private unlock form to explore the platform safely — **no account, zero DB reads/writes, and zero AI token consumption**.

| Capability | Included in 5-Min Guest Demo |
| --- | --- |
| **Overview Dashboard** | Dual countdowns, KPI cards, interactive Chart.js charts, study plan & AI recommendations |
| **PYQ Question Bank** | **12** original-style GATE EE sample questions (`2021–2026`, MCQ / MSQ / NAT) with live filters, grading & solutions |
| **Micro-Question Paths** | **3** interactive L1→L7 concept ladders (**20 total steps**) with Start/Submit timer & completion report |
| **AI Tutor Demo** | **8** predefined EE Q&As with **Beginner / Conceptual / Exam** mode toggle (`0 AI Tokens Used`) |
| **Performance & Syllabus** | Year-wise → PYQ-wise sample report, Mistake Notebook, interactive syllabus & KaTeX formulas |
| **Strict Isolation** | Stateless HMAC-signed 5-min cookie (`gate2027_visitor`); refreshes cannot extend timer; all private `/api/*` routes return **`401`** |

> Full security & endpoint breakdown: [docs/visitor-demo-mode.md](docs/visitor-demo-mode.md)

---

## Key Features

| Module | Highlights | Docs |
| --- | --- | --- |
| **Visitor Demo Mode** | Strict 5-minute isolated guest experience with live `MM:SS` countdown, Exit Demo button, HMAC expiry enforcement, and zero private data/AI exposure. | [docs/visitor-demo-mode.md](docs/visitor-demo-mode.md) |
| **Micro-Question Learning Paths** | Breaks each PYQ into **20+ connected questions** across **Levels 1–7** (`+10 More` extension), spoiler-free hints, one-shot takeaways, keyboard navigator, explicit **Start Test / Submit Test** lifecycle, and full retake history. | [docs/micro-question-paths.md](docs/micro-question-paths.md) |
| **PYQ Question Bank & Explorer** | Multi-year catalog organized by **Year**, **Subject → Chapter → Topic**, question type (**MCQ / MSQ / NAT**), marks, difficulty, diagram flags, verification status, and duplicate detection. | [docs/pyq-question-bank.md](docs/pyq-question-bank.md) |
| **AI Tutor (Token-Optimized RAG)** | Three explanation modes (**Beginner / Conceptual / Exam**), three length presets (`short` / `standard` / `detailed`), PDF document citation lookup, and **persistent multi-thread Chat History** with `+ New Chat`. | [docs/ai-tutor.md](docs/ai-tutor.md) |
| **Performance Dashboard** | Consolidated analytics with **Year-wise → PYQ-wise** serial reports, retake comparison deltas, accuracy vs. speed breakdown, mistake notebook, and transparent efficiency formula. | [docs/performance-dashboard.md](docs/performance-dashboard.md) |
| **Personalized Learning System** | Official GATE EE syllabus tracker, adaptive study planner to 31 Jan 2027, **SM-2 spaced repetition** revision center, formula library, and data-grounded AI recommendations. | [docs/personalized-learning.md](docs/personalized-learning.md) |
| **Multi-Backend Architecture** | 4-layer read cache (`L1 RAM → L2 Edge → L3 Redis → L4 KV`), sharded D1 databases, **Supabase Postgres mirror**, circuit breakers, outbox retries, **1-min incremental sync**, and round-robin AI failover. | [docs/backend-architecture.md](docs/backend-architecture.md) |

---

## Progressive Learning Concept

<p align="center">
  <img src="docs/assets/micro-learning-flow.svg" alt="7-Level Micro-Question Learning Ladder" width="100%" />
</p>

Every question attempt uses a unified grader supporting **MCQ** (label & option text normalization), **MSQ** (sorted multi-label match), and **NAT** (range & tolerance matching).

---

## Architecture

<p align="center">
  <img src="docs/assets/architecture-diagram.svg" alt="Multi-Backend Edge and AI Failover Architecture" width="100%" />
</p>

### Technology Stack

| Layer | Technology |
| --- | --- |
| **Frontend UI** | Single-page responsive app — HTML5, Tailwind CSS, Chart.js 4, KaTeX, PDF.js (light/dark theme) |
| **Guest Demo Layer** | Stateless HMAC cookie (`worker/demo.js`) + edge-cached client bundle (`worker/demo_client.js`, 0 DB/AI cost) |
| **Edge Backend** | Cloudflare Workers (ES Modules) + Cron Trigger (`* * * * *`) |
| **Edge Databases & Cache** | Cloudflare D1 (Primary + Bank Shard + Logs Shard), Workers KV, Edge Cache API, optional Upstash Redis |
| **External Cloud Mirror** | Supabase Postgres + Deno Edge Function Bridge (`gate-mirror`, RLS-locked) |
| **AI Orchestration** | Google Gemini Key Pool (round-robin + cooldown) → NVIDIA NIM → Custom AES-256-GCM keys → Workers AI |
| **Authentication** | Fail-closed server-side `ACCESS_KEY` verification (SHA-256 constant-time comparison + `HttpOnly` session cookies) |

---

## Documentation

1. [Visitor Demo Mode & Security Isolation](docs/visitor-demo-mode.md)
2. [AI Tutor & Persistent Chat History](docs/ai-tutor.md)
3. [PYQ Question Bank & Syllabus Analytics](docs/pyq-question-bank.md)
4. [Micro-Question Learning Paths & Session Lifecycle](docs/micro-question-paths.md)
5. [Performance Dashboard & Efficiency Scoring](docs/performance-dashboard.md)
6. [Personalized Learning, Planner & SM-2 Revision](docs/personalized-learning.md)
7. [Multi-Backend Architecture & Reliability](docs/backend-architecture.md)

---

## Repository Structure

```text
gate-2027-ee-platform/
├── worker/
│   ├── worker.js           # Main API router, AI failover engine, 1-min cron entrypoint
│   ├── demo.js             # Stateless HMAC-signed 5-minute Visitor Demo session API
│   ├── demo_client.js      # Isolated preloaded guest demo UI bundle (0 DB/AI calls)
│   ├── pyq_api.js          # PYQ search, chunked micro-Q generator, Start/Draft/Submit sessions
│   ├── backends.js         # 4-tier cache, D1 shard router, Supabase bridge, circuit breakers
│   ├── ai_admin.js         # Token usage dashboard, budgets, AES-256-GCM custom key manager
│   ├── syllabus.js         # Official GATE EE syllabus taxonomy, checkMatch grader, SM-2
│   ├── auth.js             # Fail-closed access-key auth & HttpOnly session cookies
│   └── ui.js               # Serves SPA shell (from D1 asset store or fallback)
├── public/
│   └── index.html          # Complete responsive SPA dashboard + login & visitor entry
├── supabase/
│   └── functions/
│       └── gate-mirror/
│           └── index.ts    # RLS-isolated Postgres bridge (allow-listed tables & constant-time auth)
├── docs/
│   ├── assets/             # Lightweight animated vector diagrams
│   └── *.md                # Module-level architecture & usage guides
├── .env.example            # Placeholder environment variable template
├── .dev.vars.example       # Local Wrangler secret template
├── wrangler.example.jsonc  # Placeholder Cloudflare Workers configuration
├── package.json
└── LICENSE
```

> **Note:** Private database migration dumps, personal PYQ PDFs, handwritten notes, live deployment IDs, and user records are intentionally excluded from this public repository.

---

## Quick Start

### Prerequisites
- Node.js `>= 20`
- A [Cloudflare](https://dash.cloudflare.com/) account (`wrangler` CLI)
- At least one AI provider key (**Google Gemini** or **NVIDIA NIM**, or native Workers AI)
- *(Optional)* A [Supabase](https://supabase.com/) project for external Postgres mirroring and chat history

### 1. Clone & Install

```bash
git clone https://github.com/rahulkr41/GATE2027.git
cd GATE2027
npm install
```

### 2. Configure Bindings

```bash
cp wrangler.example.jsonc wrangler.jsonc
cp .dev.vars.example .dev.vars
```

Create your own Cloudflare D1 databases and KV namespace, then update the placeholder IDs in `wrangler.jsonc` (gitignored):

```bash
npx wrangler d1 create gate-primary-db
npx wrangler d1 create gate-bank-shard
npx wrangler d1 create gate-logs-shard
npx wrangler kv namespace create GATE_CACHE
```

### 3. Set Production Secrets (Never Commit Keys)

```bash
npx wrangler secret put ACCESS_KEY          # Required passphrase for private owner login
npx wrangler secret put GEMINI_API_KEY      # Primary AI provider
npx wrangler secret put NVIDIA_API_KEY      # Optional fallback
npx wrangler secret put CONFIG_ENC_KEY      # Optional 32-byte base64 AES-256-GCM key (+ demo HMAC)
npx wrangler secret put GATE_BRIDGE_SECRET  # Optional Supabase mirror secret
```

### 4. Verify Syntax, Run Locally & Deploy

```bash
npm run check:worker
npm run dev
npm run deploy
```

*(Initialize your own D1 and Supabase tables before first private login — raw production DDL dumps are omitted; see [docs/backend-architecture.md](docs/backend-architecture.md) for the entity model.)*

---

## Security Model

- **Zero hardcoded credentials** — `worker/auth.js` fails closed (`false`) if `ACCESS_KEY` is unset.
- **Strict visitor isolation** — Guest Demo cookie (`gate2027_visitor`) is rejected (`401`) on every private API endpoint and expires server-side after exactly 5 minutes.
- **Encrypted custom provider keys** — User-added API keys are encrypted at rest with **AES-256-GCM** (`CONFIG_ENC_KEY`) and masked in responses.
- **Isolated external mirror** — Supabase tables stay locked behind Row Level Security with `anon` / `authenticated` revoked; `gate-mirror` enforces table allow-listing and constant-time SHA-256 secret checks.
- **Comprehensive `.gitignore`** — Blocks `.env*`, `.dev.vars*`, `wrangler.jsonc`, `*.csv`, `*.pdf`, `*.sql`, `*.db`, backups, and personal notes.

---

## Future Scope

- Vector embeddings (pgvector / Cloudflare Vectorize) for semantic RAG over formula sheets and personal notes
- Automated SVG/Canvas circuit diagram rendering inside micro-questions
- Full-length timed mock exam simulator with virtual calculator UX
- Shareable topic decks without exposing personal progress
- Automated regression tests for answer-matching and multi-backend failover

---

## License

Released under the [MIT License](LICENSE).
