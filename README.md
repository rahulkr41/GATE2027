<p align="center">
  <img src="docs/assets/hero-banner.svg" alt="GATE 2027 EE AI Learning &amp; Performance Platform v5.2" width="100%" />
</p>

<p align="center">
  <a href="https://gate-2027-ee.pages.dev">
    <img src="https://img.shields.io/badge/LIVE%20DEMO-Are%20you%20a%20Visitor%3F-4f46e5?style=for-the-badge&logo=cloudflare&logoColor=white" alt="Open Live Visitor Demo" />
  </a>
  <img src="https://img.shields.io/badge/Version-5.2-0ea5e9?style=for-the-badge" alt="Version 5.2" />
  <img src="https://img.shields.io/badge/Runtime-Cloudflare%20Workers-f38020?style=for-the-badge&logo=cloudflare&logoColor=white" alt="Cloudflare Workers" />
  <img src="https://img.shields.io/badge/Databases-D1%20%2B%20Supabase%20Postgres-3ecf8e?style=for-the-badge&logo=supabase&logoColor=white" alt="D1 and Supabase Postgres" />
  <img src="https://img.shields.io/badge/AI-Gemini%20%7C%20NVIDIA%20NIM%20%7C%20Workers%20AI-6366f1?style=for-the-badge" alt="Multi-Provider AI" />
  <img src="https://img.shields.io/badge/License-MIT-34d399?style=for-the-badge" alt="MIT License" />
</p>

<p align="center">
  <strong>An AI-powered Electrical Engineering (EE) exam preparation platform engineered for GATE 2027.</strong><br/>
  Decomposes PYQs into <strong>20+ progressive micro-questions</strong>, pairs them with a <strong>token-optimized RAG AI Tutor</strong>, tracks real-time mastery on a <strong>multi-backend edge stack</strong>, and welcomes recruiters &amp; students with an isolated <strong>5-minute Visitor Demo Mode</strong>.
</p>

<p align="center">
  <a href="#try-the-live-visitor-demo">Live Demo</a> •
  <a href="#interactive-sample-question">Try a Sample Q</a> •
  <a href="#feature-explorer">Features</a> •
  <a href="#architecture">Architecture</a> •
  <a href="#api-reference">API Map</a> •
  <a href="#quick-start">Quick Start</a> •
  <a href="#faq">FAQ</a>
</p>

---

## Why This Project Exists

Preparing for **GATE Electrical Engineering** from beginner level often stalls when jumping straight into multi-concept Previous Year Questions (PYQs). Instead of showing a single opaque solution, this platform turns every exam question into a **prerequisite-linked ladder of 20+ connected micro-questions** — teaching absolute fundamentals, derivations, and common traps before testing independent mastery.

| Target Milestone | Date | Purpose |
| --- | --- | --- |
| **Preparation Target** | `31 January 2027` | Live countdown for completing syllabus & practice |
| **GATE 2027 EE Exam** | `7 February 2027` | Live countdown for exam day |
| **Scope** | All 10 EE sections + General Aptitude | Full official syllabus taxonomy |

---

## Try the Live Visitor Demo

> **Live Portal:** [https://gate-2027-ee.pages.dev](https://gate-2027-ee.pages.dev) → Click **“Are you a Visitor? →”**
>
> *No signup required · Zero personal data exposed · Zero DB/AI quota used · Private workspace endpoints remain strictly locked behind `HTTP 401`.*

<p align="center">
  <img src="docs/assets/visitor-demo-flow.svg" alt="Isolated 5-Minute Visitor Demo Flow" width="100%" />
</p>

| Visitor Can Explore | Isolation & Safety Guarantee |
| --- | --- |
| **Overview Dashboard** with dual countdowns & Chart.js trends | Stateless **HMAC-SHA256 `HttpOnly`** cookie (`gate2027_visitor`) |
| **12 Sample PYQs** (`2021–2026`, MCQ / MSQ / NAT) with instant grading | Strict **5-minute (`300s`)** expiry — refreshes cannot reset timer |
| **3 Micro-Question Paths** (**20 connected L1→L7 steps**) + completion report | Timer starts **only after** the visitor dashboard renders |
| **8 AI Tutor Q&As** with Beginner / Conceptual / Exam toggles (`0 AI Tokens`) | All private owner APIs return **`HTTP 401`** to visitors |
| **Year-wise Performance Report**, Mistake Notebook & Syllabus Explorer | Temporary `sessionStorage` auto-clears at `00:00` or **Exit Demo** |

Deep dive: [docs/visitor-demo-mode.md](docs/visitor-demo-mode.md)

---

## Interactive Sample Question

*Click to expand hints and solutions — mirrors the real spoiler-free experience inside the platform:*

<details>
<summary><strong>⚡ SAMPLE-2026-01 (Electric Circuits · NAT · 2 Marks):</strong> Balanced 3-phase star load draws 10 A from a 400 V (line-to-line), 50 Hz supply at 0.8 lagging PF. Find total active power (kW).</summary>

<br/>

<details>
<summary>💡 Show Spoiler-Free Hint</summary>

For any balanced 3-phase load given **line voltage** $V_L$, **line current** $I_L$, and **power factor** $\cos\phi$, total active power uses the $\sqrt{3}$ factor.

</details>

<details>
<summary>✅ Reveal One-Shot Takeaway &amp; Solution</summary>

- **Formula:** $P = \sqrt{3}\, V_L I_L \cos\phi$
- **Calculation:** $P = 1.732 \times 400 \times 10 \times 0.8 = 5542.4\text{ W} \approx \mathbf{5.54\text{ kW}}$
- **One-Shot Takeaway:** Whenever $V_L$, $I_L$, and $\cos\phi$ are given, $P = \sqrt{3} V_L I_L \cos\phi$ holds for **both** Star ($Y$) and Delta ($\Delta$) balanced loads!

</details>

</details>

<details>
<summary><strong>🎛 SAMPLE-2024-02 (Control Systems · MSQ · 2 Marks):</strong> For <code>s³ + 3s² + 3s + K = 0</code>, which statements are TRUE?</summary>

- A) System is stable for `K = 5`
- B) System is marginally stable for `K = 9`
- C) System is unstable for `K = 12`
- D) System is stable for `K = -1`

<details>
<summary>💡 Show Spoiler-Free Hint</summary>

Build the Routh array and check the sign of **every** entry in the first column.

</details>

<details>
<summary>✅ Reveal Key &amp; Walkthrough</summary>

- **First column:** `1, 3, (9 − K)/3, K`
- **Strict stability:** `0 < K < 9`
- **Correct Options:** **`A, B, C`** *(D is false because `K = -1` violates `K > 0`)*

</details>

</details>

---

## Progressive 7-Level Learning Ladder

<p align="center">
  <img src="docs/assets/micro-learning-flow.svg" alt="7-Level Micro-Question Learning Ladder" width="100%" />
</p>

Every original GATE PYQ expands into **20+ interconnected micro-questions** (`+10 More` extension without deleting progress), complete with:
- Spoiler-free hints & 1–2 line **one-shot explanations**
- Formulas, derivations, common mistakes & `prev → next` concept links
- Explicit **`Start Test` / `Submit Test`** session lifecycle (reopening never resets saved stats or starts a hidden timer!)
- Unified **MCQ / MSQ / NAT** grading engine (`checkMatch`)

---

## Feature Explorer

<details open>
<summary><strong>📊 Complete Module Matrix (Click to Collapse)</strong></summary>

| Module | Core Capabilities | Documentation |
| --- | --- | --- |
| **Visitor Demo Mode** | Primary login CTA, HMAC 5-min cookie, countdown after render, `Exit Demo`, zero DB/AI usage, strict `401` isolation | [visitor-demo-mode.md](docs/visitor-demo-mode.md) |
| **Micro-Question Paths** | Chunked AI generation (`+10 More`), JSON recovery, Start/Draft/Submit sessions, keyboard navigator, retake history | [micro-question-paths.md](docs/micro-question-paths.md) |
| **PYQ Question Bank** | Multi-year catalog (`2021–2026`), MCQ/MSQ/NAT preservation, official vs AI-suggested key badges, duplicate & diagram flags | [pyq-question-bank.md](docs/pyq-question-bank.md) |
| **AI Tutor (RAG)** | **Beginner / Conceptual / Exam** modes, `short`/`standard`/`detailed` token caps (`320`/`600`/`1000`), citations, persistent chat threads | [ai-tutor.md](docs/ai-tutor.md) |
| **Performance Dashboard** | `50% Acc + 25% Speed + 15% 1st-Try + 10% No-Hint`, Year-wise → PYQ-wise report, retake deltas, Mistake Notebook | [performance-dashboard.md](docs/performance-dashboard.md) |
| **Personalized Learning** | Official EE syllabus explorer, dynamic planner to 31 Jan 2027, **SM-2 spaced repetition**, KaTeX formulas, token budgets | [personalized-learning.md](docs/personalized-learning.md) |
| **Multi-Backend Engine** | L1 RAM → L2 Edge → L3 Redis → L4 KV cache, sharded D1, Supabase Postgres mirror, circuit breakers, 1-min cron | [backend-architecture.md](docs/backend-architecture.md) |

</details>

---

## Architecture

<p align="center">
  <img src="docs/assets/architecture-diagram.svg" alt="Multi-Backend Edge and AI Failover Architecture" width="100%" />
</p>

### Technology Stack

| Layer | Technology |
| --- | --- |
| **Frontend SPA** | HTML5, Tailwind CSS, Chart.js 4, KaTeX, PDF.js (responsive light/dark themes) |
| **Guest Demo Layer** | Stateless HMAC cookie (`worker/demo.js`) + isolated JS bundle (`worker/demo_client.js`) |
| **Edge Runtime** | Cloudflare Workers (ES Modules) + scheduled Cron Trigger (`* * * * *`) |
| **Edge Cache & DBs** | L1 RAM, Edge Cache API, optional Upstash Redis, Workers KV, sharded D1 (`DB`, `DB_BANK`, `DB_LOGS`) |
| **Cloud Mirror** | Supabase Postgres + Deno Edge Function Bridge (`gate-mirror`, RLS-locked) |
| **AI Routing** | Google Gemini Key Pool (round-robin + cooldown) → NVIDIA NIM → Custom AES-256-GCM keys → Workers AI |
| **Auth & Security** | Fail-closed `env.ACCESS_KEY` (constant-time SHA-256), `HttpOnly; SameSite=Lax; Secure` sessions |

---

## API Reference

<details>
<summary><strong>🔌 Expand Key Backend Endpoints</strong></summary>

| Area | Route | Auth | Purpose |
| --- | --- | --- | --- |
| **Visitor Demo** | `POST /api/demo/start` | Public | Create/reuse stateless 5-min HMAC visitor cookie (`0` DB ops) |
| **Visitor Demo** | `GET /api/demo/status` | Public | Check expiry/remaining seconds; clears tampered/expired cookies |
| **Visitor Demo** | `POST /api/demo/exit` | Public | End guest demo and clear cookie |
| **Visitor Demo** | `GET /demo-client.js` | Public | Serve isolated guest UI bundle (`no-cache`) |
| **Owner Auth** | `POST /api/auth/unlock` | Public | Fail-closed `env.ACCESS_KEY` verification |
| **Owner Auth** | `GET /api/auth/me` · `POST /api/auth/logout` | Cookie | Current owner session / logout |
| **PYQ Bank** | `GET /api/pyqs` · `GET/PATCH /api/pyqs/:id` | Owner `401` | Multi-filter cached search, detail & audited edits |
| **Micro-Paths** | `POST /api/pyqs/:id/generate-micro-chunk` | Owner `401` | Chunked generation with partial-save recovery |
| **Sessions** | `POST /api/micro/:id/{start,draft,submit}` | Owner `401` | Explicit test lifecycle isolated from dashboard until submit |
| **AI Tutor** | `POST /api/tutor` · `/api/tutor/conversations` | Owner `401` | Token-capped RAG Q&A + persistent chat threads |
| **Analytics** | `GET /api/performance` · `/api/performance/pyq/:id/history` | Owner `401` | Year-wise → PYQ-wise report & retake comparison deltas |
| **Study Tools** | `/api/syllabus`, `/api/planner`, `/api/revision`, `/api/formulas` | Owner `401` | Official taxonomy, daily plan, SM-2 cards & formulas |
| **System Health** | `GET /api/system/backends` · `POST /api/system/sync-shards` | Owner `401` | Cache stats, shard parity, outbox & circuit breakers |

</details>

---

## Repository Structure

```text
GATE2027/
├── worker/
│   ├── worker.js           # API router, AI failover engine, 1-min cron entrypoint
│   ├── demo.js             # Stateless HMAC-signed 5-minute Visitor Demo API
│   ├── demo_client.js      # Isolated preloaded guest UI bundle (0 DB/AI calls)
│   ├── pyq_api.js          # PYQ search, chunked micro-Q builder, Start/Draft/Submit sessions
│   ├── backends.js         # 4-tier cache, D1 shard router, Supabase bridge, circuit breakers
│   ├── ai_admin.js         # Token usage dashboard, budgets, AES-256-GCM custom key manager
│   ├── syllabus.js         # Official GATE EE taxonomy, checkMatch grader, metrics, SM-2
│   ├── auth.js             # Fail-closed env.ACCESS_KEY auth & HttpOnly sessions
│   └── ui.js               # Serves SPA shell from D1 asset store
├── public/
│   └── index.html          # Responsive SPA + Visitor-first login screen
├── supabase/functions/
│   └── gate-mirror/
│       └── index.ts        # RLS-isolated Postgres bridge (allow-listed tables)
├── docs/
│   ├── assets/             # Lightweight animated SVG visuals
│   └── *.md                # 7 detailed subsystem guides
├── .env.example            # Placeholder environment variables
├── .dev.vars.example       # Local Wrangler secret template
├── wrangler.example.jsonc  # Placeholder Cloudflare config
├── package.json
└── LICENSE
```

---

## Quick Start

<details>
<summary><strong>🛠 Step-by-Step Self-Hosting Guide (Click to Expand)</strong></summary>

### Prerequisites
- Node.js `>= 20`
- A [Cloudflare](https://dash.cloudflare.com/) account (`wrangler` CLI)
- At least one AI provider key (**Google Gemini**, **NVIDIA NIM**, or Cloudflare Workers AI)
- *(Optional)* A [Supabase](https://supabase.com/) project for Postgres mirroring & chat history

### 1. Clone & Install

```bash
git clone https://github.com/rahulkr41/GATE2027.git
cd GATE2027
npm install
```

### 2. Create Config Files From Safe Templates

```bash
cp wrangler.example.jsonc wrangler.jsonc
cp .dev.vars.example .dev.vars
```

Create your D1 databases and KV namespace, then paste your own IDs into `wrangler.jsonc` (gitignored):

```bash
npx wrangler d1 create gate-primary-db
npx wrangler d1 create gate-bank-shard
npx wrangler d1 create gate-logs-shard
npx wrangler kv namespace create GATE_CACHE
```

### 3. Configure Encrypted Secrets (Never Commit Values)

| Secret Name | Required? | Purpose |
| --- | --- | --- |
| `ACCESS_KEY` | **Yes** | Private owner workspace passphrase (fail-closed if unset) |
| `GEMINI_API_KEY` | Recommended | Primary AI provider key (or JSON array `GEMINI_KEY_POOL`) |
| `NVIDIA_API_KEY` | Optional | Secondary AI fallback |
| `CONFIG_ENC_KEY` | Optional | 32-byte base64 key for AES-256-GCM encryption + demo HMAC signing |
| `GATE_BRIDGE_SECRET` | Optional | Shared secret for Supabase `gate-mirror` Edge Function |

```bash
npx wrangler secret put ACCESS_KEY
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put CONFIG_ENC_KEY
```

### 4. Validate, Run Locally & Deploy

```bash
npm run check:worker
npm run dev
npm run deploy
```

</details>

---

## Version Highlights

| Version | Key Milestone |
| --- | --- |
| **`v5.2`** | Prominent **`Are you a Visitor?`** entry, fixed script loading & retry fallback, countdown starts after render, cache-busted `no-cache` demo JS, fail-closed `env.ACCESS_KEY` secret rotation |
| **`v5.1`** | Launched isolated 5-minute **Visitor Demo Mode** (`demo.js` + `demo_client.js`) with 12 PYQs, 20 micro-steps, 8 AI Q&As, and zero DB/AI impact |
| **`v5.0`** | Delta-only D1 writes, ID-diff shard sync, Supabase-primary AI Tutor Chat History, and 1-minute Cron sync (`* * * * *`) |
| **`v4.9`** | Explicit **Start Test / Draft / Submit** lifecycle eliminating phantom active sessions |
| **`v4.8`** | Unified `checkMatch` MCQ/MSQ/NAT grader, min-token AI Tutor (`320`/`600`/`1000`), 24 composite indexes, keyboard navigator |
| **`v4.7`** | 4-tier cache shield (`L1→L4`), sharded D1 (`DB`, `DB_BANK`, `DB_LOGS`), circuit breakers, Supabase mirror |

---

## FAQ

<details>
<summary><strong>Can a visitor extend the 5-minute timer by refreshing or editing the URL?</strong></summary>

No. The expiry timestamp is signed server-side inside an `HttpOnly` HMAC-SHA256 cookie (`gate2027_visitor`). Refreshing or calling `POST /api/demo/start` again reuses the original expiry timestamp (`reused: true`), and expired or tampered cookies are cleared automatically.

</details>

<details>
<summary><strong>Does Visitor Demo Mode consume AI tokens or touch the database?</strong></summary>

No. All sample PYQs, micro-questions, AI Tutor responses, performance charts, and syllabus items live inside `worker/demo_client.js`. Every private API endpoint returns `HTTP 401` to visitors.

</details>

<details>
<summary><strong>Why are raw SQL migrations and personal PDFs excluded from this repo?</strong></summary>

To keep this public repository clean and safe for sharing, personal study records, uploaded PYQ PDFs, API keys, live database/KV IDs, and private schema dumps are intentionally excluded. Conceptual entity groups and architecture diagrams are documented in [docs/backend-architecture.md](docs/backend-architecture.md).

</details>

<details>
<summary><strong>Is continuous GitHub auto-sync enabled?</strong></summary>

No. Auto-sync, auto-commit, and auto-push are completely disabled; updates are published manually as intentional, secret-scanned releases.

</details>

---

## Security & License

- **Security:** Fail-closed `env.ACCESS_KEY` auth · `HttpOnly; SameSite=Lax; Secure` cookies · AES-256-GCM custom key encryption · RLS-locked Supabase mirror · Strict `.gitignore`
- **License:** [MIT License](LICENSE)

<p align="center">
  <sub>Built for focused, conceptual GATE 2027 Electrical Engineering preparation — explore cleanly with Visitor Mode!</sub>
</p>
