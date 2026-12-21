# Micro-Question Learning Paths & Session Lifecycle

Every original GATE PYQ can be decomposed into **20 or more connected micro-questions** progressing from absolute beginner concepts up to the original exam problem.

<p align="center">
  <img src="assets/micro-learning-flow.svg" alt="7-Level Micro-Question Progression" width="100%" />
</p>

---

## 7-Level Decomposition Structure

| Level | Label | Focus |
| --- | --- | --- |
| **L1** | Absolute Basics | Definitions, physical quantities, units |
| **L2** | Fundamental Concepts | Core laws & qualitative relationships |
| **L3** | Mathematical Understanding | Formula rearrangement & equation setup |
| **L4** | Concept Application | Direct single-step numerical application |
| **L5** | Intermediate Problems | Multi-step reasoning & sub-problems |
| **L6** | Advanced Applications | Edge cases, twists & exam traps |
| **L7** | Original GATE PYQ | Guided variant leading into the full GATE problem |

Every generated micro-question contains:
- Question statement, type (`MCQ`/`MSQ`/`NAT`), options, and difficulty
- **Spoiler-free hint** (never reveals the correct answer)
- **One-shot explanation** (1–2 line core takeaway)
- Relevant formula, derivation, and step-by-step solution
- Common mistakes + prerequisite link (`connection_previous` / `connection_next`)
- Time target in seconds

---

## Reliable Chunked Generation & Extension

To avoid AI timeouts or lost work on large responses:
- **Chunked endpoint (`POST /api/pyqs/:id/generate-micro-chunk`)**: Requests small batches (e.g., 5 questions) with strict JSON schema guidance (`MICRO_RESPONSE_SCHEMA`), JSON sanitization, and object-level recovery (`recoverMicroObjects`).
- **Partial-save guarantee**: If an AI call returns 7 valid questions out of 20 requested, all 7 are immediately persisted and displayed; remaining items resume without duplicating existing questions.
- **Extend paths (`+10 More`)**: Appends unique follow-up questions (30, 40, …) linked to the previous tail node without deleting existing questions or resetting progress.
- **Delta shard writes**: Only newly inserted rows are copied to `DB_BANK` via `INSERT OR IGNORE`, cutting write consumption dramatically.

---

## Explicit Session Lifecycle (Zero Phantom Runs)

Reopening a learning path **never** resets progress or starts a hidden timer:

```mermaid
stateDiagram-v2
    [*] --> ReadOnly: Open Path (GET /api/micro/:pyqId)
    ReadOnly --> InProgress: Click "Start Test" (POST /start)
    InProgress --> InProgress: Draft answers & active timer (POST /draft)
    InProgress --> Submitted: Click "Submit Test" (POST /submit)
    Submitted --> ReadOnly: Dashboard updates with submitted run
    Submitted --> InProgress: Start Re-attempt (Run #2, #3...)
```

- **Read-only on open**: Displays last saved submitted results, answers, accuracy, time, and efficiency.
- **Isolated drafts**: While a test is `in_progress`, answers and elapsed active timer stay isolated from the Performance Dashboard.
- **Explicit submission**: Clicking **Submit** grades every item with unified `checkMatch`, persists permanent `question_attempts` rows, creates a `submitted` session snapshot, and preserves all prior runs for retake comparison.

---

## Unified Answer Validation (`checkMatch`)

All grading flows share one deterministic matcher (`worker/syllabus.js`):
- **MCQ**: Normalizes option labels (`"A"`, `"A) 0.01 s"`, `"Option A"`) **and** compares option text fallback when needed.
- **MSQ**: Extracts all selected option labels, deduplicates, sorts, and requires exact set equality.
- **NAT**: Supports `OR` alternatives, numeric ranges (`"1.2 to 1.4"`), and safe relative/absolute tolerance (`max(0.02, 2%)`).
