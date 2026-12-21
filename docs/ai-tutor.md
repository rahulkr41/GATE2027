# AI Tutor & Persistent Chat History

The **AI Tutor** is a GATE Electrical Engineering assistant built for concise, accurate, token-efficient explanations grounded in uploaded study resources.

---

## Core Design Goals

1. **Minimal Token Usage** — System prompts enforce direct, filler-free answers with strict output token caps so learners can study for hours without exhausting AI quotas.
2. **Beginner-to-Exam Flexibility** — Switch instantly between explanation styles without changing threads.
3. **Cross-Session Continuity** — Every conversation and message pair persists automatically in **Supabase Postgres** (primary) with automatic failover to **Cloudflare D1**.

---

## Explanation Modes & Length Controls

| Dimension | Option | Behavior | Max Output Tokens |
| --- | --- | --- | --- |
| **Mode** | `beginner` | Simple intuition first, plain language | Controlled by length |
| **Mode** | `conceptual` | Physical meaning + core governing equation | Controlled by length |
| **Mode** | `exam` | GATE shortcuts, approximations, and common traps | Controlled by length |
| **Length** | `short` *(default)* | 2–5 tight lines or bullets | `320` |
| **Length** | `standard` | Essential steps and formulas only | `600` |
| **Length** | `detailed` | Full derivation & worked calculation, no filler | `1,000` |

---

## Request & RAG Flow

```mermaid
sequenceDiagram
    participant U as Student UI
    participant W as Cloudflare Worker (/api/tutor)
    participant S as Supabase Postgres (Primary)
    participant D as D1 Fallback (DB / DB_BANK)
    participant AI as Multi-Provider AI Router

    U->>W: POST /api/tutor { message, mode, length, conversationId }
    W->>S: Load last 4–6 messages (auto-fallback to D1)
    W->>D: Keyword lookup across uploaded document chunks (max 2 refs)
    W->>AI: Compact system prompt + trimmed context + question
    AI-->>W: Concise LaTeX response + token usage metadata
    W->>S: Save conversation + user/assistant message pair (failover D1)
    W-->>U: Answer, citations, provider slot & missing-context flag
```

### Citation Honesty
- Whenever matching uploaded document chunks exist, the tutor attaches `{ documentTitle, pageNumber }` citations.
- When no matching local context is found, `missingContextNotice: true` is returned so the UI can distinguish general EE knowledge from uploaded source material.

---

## Chat History API

| Method & Route | Purpose |
| --- | --- |
| `GET /api/tutor/conversations` | List saved threads ordered by `updated_at DESC` |
| `POST /api/tutor/conversations` | Create a new empty chat thread (`+ New Chat`) |
| `GET /api/tutor/conversations/:id/messages` | Load up to 60 messages for a selected thread |
| `DELETE /api/tutor/conversations/:id` | Delete a thread and its messages scoped by `user_id` |
| `POST /api/tutor` | Send a prompt, persist both messages, and return answer + citations |

> **Security Note:** On the Supabase bridge (`gate-mirror`), `delete` operations are strictly restricted to `ai_conversations` and `ai_messages` and require an explicit `user_id` filter.
