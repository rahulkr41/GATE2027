import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const ALLOWED_TABLES = new Set([
  "subjects",
  "chapters",
  "topics",
  "pyq_questions",
  "micro_questions",
  "question_attempts",
  "micro_path_sessions",
  "concept_dependencies",
  "extraction_jobs",
  "ai_usage_logs",
  "ai_conversations",
  "ai_messages"
]);

async function sha256Bytes(str: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str)));
}

async function constantTimeEqual(a: string, b: string): Promise<boolean> {
  const ha = await sha256Bytes(a);
  const hb = await sha256Bytes(b);
  let diff = 0;
  for (let i = 0; i < ha.length; i++) diff |= ha[i] ^ hb[i];
  return diff === 0;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Connection": "keep-alive" }
  });

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const expected = Deno.env.get("GATE_BRIDGE_SECRET") || "";
  if (expected.length < 16) return json({ error: "GATE_BRIDGE_SECRET not configured" }, 503);
  const provided = req.headers.get("x-gate-bridge-secret") || "";
  if (!provided || !(await constantTimeEqual(provided, expected))) {
    return json({ error: "Unauthorized bridge request" }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!supabaseUrl || !serviceKey) return json({ error: "Supabase internal env missing" }, 500);

  const sb = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const body = await req.json().catch(() => ({}));
  const op = String(body.op || "health");

  try {
    if (op === "ping") {
      return json({ ok: true, region: "ap-south-1", ts: new Date().toISOString() });
    }

    if (op === "health" || op === "counts") {
      const counts: Record<string, number> = {};
      for (const tbl of ALLOWED_TABLES) {
        const { count, error } = await sb.from(tbl).select("id", { count: "exact", head: true });
        if (error) throw error;
        counts[tbl] = count || 0;
      }
      return json({ ok: true, region: "ap-south-1", counts, checkedAt: new Date().toISOString() });
    }

    if (op === "upsert") {
      const table = String(body.table || "");
      if (!ALLOWED_TABLES.has(table)) return json({ error: "Table not allowed" }, 400);
      const rows = Array.isArray(body.rows) ? body.rows : [];
      if (!rows.length) return json({ ok: true, table, upserted: 0 });
      if (rows.length > 200) return json({ error: "Max 200 rows per batch" }, 400);
      const { error } = await sb.from(table).upsert(rows, { onConflict: "id" });
      if (error) return json({ ok: false, error: error.message }, 500);
      return json({ ok: true, table, upserted: rows.length });
    }

    if (op === "select") {
      const table = String(body.table || "");
      if (!ALLOWED_TABLES.has(table)) return json({ error: "Table not allowed" }, 400);
      const limit = Math.min(500, Math.max(1, parseInt(String(body.limit || "100"), 10) || 100));
      const offset = Math.max(0, parseInt(String(body.offset || "0"), 10) || 0);
      let q = sb.from(table).select("*").range(offset, offset + limit - 1);
      if (body.filters && typeof body.filters === "object") {
        for (const [k, v] of Object.entries(body.filters)) {
          if (/^[a-z_]+$/.test(k) && v !== null && v !== undefined) q = q.eq(k, v);
        }
      }
      if (body.orderBy && /^[a-z_]+$/.test(String(body.orderBy))) {
        q = q.order(String(body.orderBy), { ascending: body.ascending !== false });
      }
      const { data, error } = await q;
      if (error) return json({ ok: false, error: error.message }, 500);
      return json({ ok: true, table, rows: data || [] });
    }

    if (op === "delete") {
      const table = String(body.table || "");
      if (table !== "ai_conversations" && table !== "ai_messages") {
        return json({ error: "Delete only allowed on chat history tables" }, 403);
      }
      if (!body.filters || typeof body.filters !== "object" || !body.filters.user_id) {
        return json({ error: "user_id filter required for delete" }, 400);
      }
      let q = sb.from(table).delete();
      for (const [k, v] of Object.entries(body.filters)) {
        if (/^[a-z_]+$/.test(k) && v !== null && v !== undefined) q = q.eq(k, v);
      }
      const { error } = await q;
      if (error) return json({ ok: false, error: error.message }, 500);
      return json({ ok: true, table, deleted: true });
    }

    return json({ error: "Unknown op" }, 400);
  } catch (err) {
    return json({ ok: false, error: err instanceof Error ? err.message : String(err) }, 500);
  }
});
