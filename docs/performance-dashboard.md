# Performance Dashboard & Efficiency Scoring

All study activity — direct PYQ attempts and Micro-Question Path sessions — flows into one consolidated **Performance Dashboard** (`GET /api/performance`).

---

## Transparent Learning Efficiency Formula

Speed is never conflated with conceptual accuracy. The dashboard displays raw **accuracy**, **actual time**, and **combined efficiency** side by side:

$$\text{Efficiency} = 0.50 \times \text{Accuracy} + 0.25 \times \text{Time Efficiency} + 0.15 \times \text{First-Attempt Accuracy} + 0.10 \times \text{Hint Independence}$$

Where:
- **Accuracy** = `(Correct / Answered) × 100` *(skipped questions excluded from denominator)*
- **Time Efficiency** = `min(100, (Target Time / Actual Time) × 100)` averaged across answered items
- **First-Attempt Accuracy** = Accuracy across `attempt_number = 1`
- **Hint Independence** = `100 - (Answered With Hints / Total Answered) × 100`

---

## Year-Wise → PYQ-Wise Performance Report

Selecting a year (`2021`–`2026`) displays a **serial-ordered report** containing **only PYQs attempted at least once** (unattempted questions stay hidden):
- Original question number & subject
- Total, attempted, correct, incorrect, skipped & pending micro-questions
- Completion percentage
- Active solving time & average time per question
- Accuracy & composite efficiency score
- Run badge (`Initial Attempt #1` vs. `Re-attempt #2+`)

### Detailed Retake History (`GET /api/performance/pyq/:id/history`)
Opening any attempted PYQ reveals every preserved run side by side with automatic delta indicators:
- `accuracyDelta`
- `efficiencyDelta`
- `avgTimeDelta`
- `correctDelta`

---

## Mistake Notebook & Trends

- Every incorrect attempt automatically creates an entry in the **Mistake Notebook** (categorizable as `conceptual`, `formula`, `calculation`, `misreading`, or `time_management`, with notes and resolve toggle).
- Interactive Chart.js visualizations track **daily accuracy**, **daily attempt volume**, **subject comparison**, and **difficulty accuracy**.
- Unfinished `in_progress` test drafts never overwrite or zero out the last submitted dashboard stats.
