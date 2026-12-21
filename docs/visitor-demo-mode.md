# Visitor Demo Mode (Isolated 5-Minute Guest Tour — v5.2)

**Visitor Demo Mode** is the primary public entry experience (`Are you a Visitor? →`) so recruiters, developers, and fellow students can explore every major feature of the **GATE 2027 EE Platform** without an account or access to private owner data.

<p align="center">
  <img src="assets/visitor-demo-flow.svg" alt="Isolated 5-Minute Visitor Demo Flow" width="100%" />
</p>

---

## v5.2 Entry & Launch Flow Improvements

- **Prominent Primary CTA:** Entry screen highlights **`Are you a Visitor? →`** at the top, keeping **`Unlock Private Workspace`** as a compact secondary owner section below.
- **Deterministic Script Loading:** `/demo-client.js?v=5.2` loads inside `<head>` before `renderGate()` and includes an on-demand dynamic retry loader so slow connections never leave the button stuck.
- **Zero Stale Cache:** Worker serves `/demo-client.js` with `Cache-Control: no-cache, max-age=0, must-revalidate` and `/` with `Cache-Control: no-store`.
- **Countdown Starts After Load:** The visible top-right **`Time Left`** (`MM:SS`) timer starts automatically **only after** the visitor dashboard DOM (`#demo-main`) mounts successfully.

---

## Security & Isolation Guarantees

| Guarantee | Implementation |
| --- | --- |
| **Strict 5-Minute Expiry** | `POST /api/demo/start` issues a stateless **HMAC-SHA256–signed `HttpOnly; SameSite=Lax; Secure` cookie** (`gate2027_visitor`) expiring in exactly `300` seconds. |
| **Refresh & Direct-URL Proof** | Calling `/api/demo/start` while a valid cookie exists **reuses the existing expiry timestamp** (`reused: true`) instead of resetting to `05:00`. Direct URL navigation checks `GET /api/demo/status` first. |
| **Zero Private API Access** | Private `/api/*` routes verify **only** `gate2027_session` (owner D1 session cookie). Every private endpoint returns **HTTP `401`** when called with a visitor cookie. |
| **Fail-Closed Owner Auth** | `worker/auth.js` verifies strictly against the server-side `ACCESS_KEY` secret (`env.ACCESS_KEY`) via constant-time SHA-256 comparison — zero hardcoded keys or fallback hashes. |
| **Zero DB / Zero AI Token Cost** | Demo data lives inside `worker/demo_client.js` (`GET /demo-client.js`). Zero D1 reads, zero D1 writes, zero KV ops, and zero live AI calls. |
| **Automatic Cleanup** | Ephemeral state lives in browser `sessionStorage` and clears immediately on expiry (`00:00`) or **`Exit Demo`** (`POST /api/demo/exit`). |

---

## Preloaded Interactive Guest Modules

1. **Overview Dashboard** — Dual countdowns (`31 Jan 2027` & `7 Feb 2027`), KPIs, two interactive **Chart.js** charts, study checklist, and sample AI recommendations.
2. **PYQ Question Bank (12 Sample Questions)** — Multi-year (`2021–2026`), MCQ / MSQ / NAT, 1M & 2M questions with live search, multi-filter dropdowns, instant grading, spoiler-free hints, and worked solutions.
3. **Micro-Question Learning Paths (3 Paths, 20 Steps)** — *Balanced 3-Phase Power* (10 L1→L7 steps), *Routh-Hurwitz Stability* (5 steps), and *Transformer Efficiency* (5 steps) with **Start Test / Submit Path**, active timer, palette, and completion report.
4. **AI Tutor Demo (8 Sample Q&As)** — **Beginner / Conceptual / GATE Exam** modes with sample citations and **`0 AI Tokens Used`** badge.
5. **Performance Analytics** — `50/25/15/10` Efficiency Formula, **Year-wise → PYQ-wise** report with retake deltas, and interactive Mistake Notebook.
6. **Syllabus Explorer & Formula Library** — Click-to-cycle topic status badges and KaTeX-rendered formulas.
7. **Protected Scope Notice** — Transparent breakdown of owner-only locked features.

---

## Endpoints

| Method & Route | Purpose | DB / AI Ops |
| --- | --- | --- |
| `POST /api/demo/start` | Issue signed 5-min visitor cookie (or reuse remaining time) | `0` |
| `GET /api/demo/status` | Validate signature & remaining seconds; clear expired/tampered cookies | `0` |
| `POST /api/demo/exit` | Immediately clear `gate2027_visitor` cookie | `0` |
| `GET /demo-client.js` | Serve isolated guest demo UI bundle (`no-cache`) | `0` |
