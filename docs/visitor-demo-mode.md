# Visitor Demo Mode (Isolated 5-Minute Guest Tour)

**Visitor Demo Mode** lets recruiters, developers, and fellow students explore every core workflow of the GATE 2027 EE Platform **without** creating an account or accessing any private owner data.

---

## Security & Isolation Guarantees

| Guarantee | Implementation |
| --- | --- |
| **Strict 5-Minute Expiry** | `POST /api/demo/start` issues a stateless **HMAC-SHA256–signed `HttpOnly; SameSite=Lax; Secure` cookie** (`gate2027_visitor`) expiring in exactly `300` seconds. |
| **Refresh & Direct-URL Proof** | Calling `/api/demo/start` while a valid cookie exists **reuses the existing expiry timestamp** (`reused: true`) instead of resetting to `05:00`. Direct URL navigation checks `GET /api/demo/status` first. |
| **Zero Private API Access** | Private `/api/*` routes verify **only** `gate2027_session` (owner D1 session cookie). Every private endpoint returns **HTTP `401`** when called with a visitor cookie. |
| **Zero DB / Zero AI Token Cost** | Demo data is preloaded client-side inside `worker/demo_client.js` (served at `GET /demo-client.js` with `Cache-Control: public, max-age=3600`). Zero D1 reads, zero D1 writes, zero KV ops, and zero live AI calls. |
| **Automatic Cleanup** | Ephemeral interaction state lives solely in browser `sessionStorage` and is wiped automatically when the countdown hits `00:00` or when clicking **Exit Demo** (`POST /api/demo/exit` clears the cookie). |

---

## What Visitors Can Explore

1. **Overview Dashboard** — Dual countdown timers (`31 Jan 2027` & `7 Feb 2027`), KPI cards, interactive **Chart.js** accuracy/trend charts, sample study checklist, and sample AI recommendations.
2. **PYQ Question Bank (12 Sample Questions)** — Multi-year (`2021–2026`), MCQ / MSQ / NAT, 1M & 2M questions with live search, filters, instant local grading, spoiler-free hints, and full worked solutions.
3. **Micro-Question Learning Paths (3 Paths, 20 Steps)** — Flagship **3-Phase Balanced Power** (10 L1→L7 steps), **Routh-Hurwitz Stability** (5 steps), and **Transformer Efficiency** (5 steps) with **Start Test / Submit Path**, live timer, question palette, and completion report.
4. **AI Tutor Demo (8 Sample Q&As)** — Predefined EE questions with **Beginner / Conceptual / GATE Exam** mode toggle and simulated citations (`0 AI Tokens Used`).
5. **Performance Analytics** — Transparent `50/25/15/10` efficiency formula, **Year-wise → PYQ-wise** sample serial report with retake deltas, and interactive Mistake Notebook.
6. **Syllabus Explorer & Formula Library** — Interactive topic status cycling and KaTeX-rendered formulas.
7. **Protected Scope Page** — Clearly summarizes which owner features (private records, real Supabase chat history, encrypted API keys, PDF uploads, backend admin) remain locked.

---

## Endpoints

| Method & Route | Purpose | DB / AI Ops |
| --- | --- | --- |
| `POST /api/demo/start` | Start a 5-min signed demo cookie (or return remaining time if already active) | `0` |
| `GET /api/demo/status` | Validate cookie signature & remaining seconds; clears expired/tampered cookies | `0` |
| `POST /api/demo/exit` | Clear `gate2027_visitor` cookie immediately | `0` |
| `GET /demo-client.js` | Serve lightweight isolated demo UI bundle (edge-cached) | `0` |
