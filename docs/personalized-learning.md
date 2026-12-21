# Personalized Learning, Planner & SM-2 Revision

Beyond PYQs and micro-questions, the platform organizes long-term preparation toward **31 January 2027** (preparation completion) and **7 February 2027** (GATE EE exam date).

---

## Core Components

### 1. Official Syllabus Explorer
- Imports the complete GATE EE syllabus taxonomy (`POST /api/syllabus/import-official`).
- Tracks per-topic status (`not_started` → `in_progress` → `completed`) with immediate cache-epoch invalidation (`PATCH /api/syllabus/topics/:id`).
- Dual countdown timers keep preparation and exam milestones visible.

### 2. Dynamic Study Planner
- Generates structured daily plans up to `2027-01-31` based on remaining days, configured daily study hours, and incomplete chapters (`POST /api/planner/generate`).
- Balances three daily task blocks:
  - **Concept Learning** (40%)
  - **Micro-Question & PYQ Practice** (35%)
  - **SM-2 Revision / Weekly Mock & Review** (25%)
- Tasks update completion status cleanly via `PATCH /api/planner/tasks/:id`.

### 3. Spaced Repetition (SM-2) & Formula Library
- Implements the classic **SM-2 algorithm** (`worker/syllabus.js`) grading recall quality from `0–5` and adjusting ease factor (`>= 1.3`), repetitions, and next review interval.
- Stores formulas with LaTeX rendering (KaTeX) linked by subject and next review date (`GET / POST /api/formulas`).

### 4. Data-Grounded AI Recommendations
- `POST /api/ai/recommendations` summarizes:
  - Remaining days to the 31 January 2027 deadline
  - Actual subject-wise attempt/accuracy counts
  - Up to 10 unresolved mistakes from the Mistake Notebook
  - Historical PYQ weightage from the imported bank
- Returns structured JSON priorities (`summary`, `priorities[]`, `dailyTip`) strictly grounded in real records.

### 5. AI Token Usage & Budget Dashboard
- Tracks call count, success/rate-limit/error totals, average latency, prompt tokens, completion tokens, and total tokens per provider, key slot, model, and feature.
- Supports optional **user-defined token budgets** with warning (`>= 80%`) and exhaustion alerts, never fabricating fake provider remaining-balance numbers when an API does not expose a quota endpoint.
- Allows adding custom OpenAI-compatible, Google, or NVIDIA providers encrypted at rest with **AES-256-GCM**.
