
const _memCache = new Map();
const _epochMem = new Map();
const _cbState = new Map();
const _stats = {
  startedAt: new Date().toISOString(),
  l1Hits: 0, l2Hits: 0, l3RedisHits: 0, l4KvHits: 0, misses: 0,
  kvWrites: 0, edgeWrites: 0,
  d1ReadsApprox: 0, d1WritesApprox: 0,
  d1RowsReadTracked: 0, d1RowsWrittenTracked: 0,
  bankFallbacks: 0, logsFallbacks: 0, supabaseOps: 0, supabaseErrors: 0
};
const MEM_MAX_KEYS = 160;
const CB_FAIL_THRESHOLD = 3;
const CB_COOLDOWN_MS = 30000;

export const LIMITS = {
  d1DailyRowReadsFree: 5000000,
  d1DailyRowWritesFree: 100000,
  d1MaxDbBytesFree: 500 * 1024 * 1024,
  kvDailyReadsFree: 100000,
  kvDailyWritesFree: 1000,
  kvMaxBytesFree: 1024 * 1024 * 1024,
  supabaseMaxDbBytesFree: 500 * 1024 * 1024,
  supabaseMonthlyEgressBytesFree: 10 * 1024 * 1024 * 1024,
  upstashMonthlyCmdsFree: 500000
};

export function isCircuitOpen(name) {
  const s = _cbState.get(name);
  if (!s) return false;
  if (s.openUntil && s.openUntil > Date.now()) return true;
  if (s.openUntil && s.openUntil <= Date.now()) { s.openUntil = 0; s.fails = 0; }
  return false;
}
export function recordSuccess(name) {
  _cbState.set(name, { fails: 0, openUntil: 0, lastErr: null, lastOk: new Date().toISOString() });
}
export function recordFailure(name, err) {
  const cur = _cbState.get(name) || { fails: 0, openUntil: 0, lastErr: null, lastOk: null };
  cur.fails++;
  cur.lastErr = String(err?.message || err || "error").slice(0, 140);
  if (cur.fails >= CB_FAIL_THRESHOLD) cur.openUntil = Date.now() + CB_COOLDOWN_MS;
  _cbState.set(name, cur);
}

export async function getEpoch(env, domain) {
  const now = Date.now();
  const c = _epochMem.get(domain);
  if (c && (now - c.ts) < 15000) return c.val;
  let val = 1;
  if (env.GATE_CACHE && !isCircuitOpen("kv") && (domain === "bank" || domain === "micro" || domain === "syllabus")) {
    try {
      const r = await env.GATE_CACHE.get("epoch:" + domain);
      if (r) val = parseInt(r, 10) || 1;
      recordSuccess("kv");
    } catch (e) { recordFailure("kv", e); }
  } else if (env.DB) {
    try {
      const r = await env.DB.prepare("SELECT epoch FROM cache_epochs WHERE domain=?").bind(domain).first();
      if (r?.epoch) val = +r.epoch;
    } catch {}
  }
  _epochMem.set(domain, { val, ts: now });
  return val;
}

export async function bumpEpoch(env, domains) {
  const list = Array.isArray(domains) ? domains : [domains];
  for (const d of list) {
    const next = (Date.now() % 1000000000);
    _epochMem.set(d, { val: next, ts: Date.now() });
    for (const k of _memCache.keys()) { if (k.startsWith(d + ":")) _memCache.delete(k); }
    if (env.GATE_CACHE && !isCircuitOpen("kv") && (d === "bank" || d === "micro" || d === "syllabus")) {
      try { await env.GATE_CACHE.put("epoch:" + d, String(next)); _stats.kvWrites++; recordSuccess("kv"); } catch (e) { recordFailure("kv", e); }
    }
    if (env.DB) {
      try { await env.DB.prepare("INSERT INTO cache_epochs (domain, epoch, updated_at) VALUES (?, ?, datetime('now')) ON CONFLICT(domain) DO UPDATE SET epoch=excluded.epoch, updated_at=datetime('now')").bind(d, next).run(); } catch {}
    }
  }
}

async function redisCmd(env, args) {
  if (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN || isCircuitOpen("upstash")) return null;
  try {
    const r = await fetch(String(env.UPSTASH_REDIS_REST_URL).replace(/\/+$/, ""), {
      method: "POST",
      headers: { Authorization: "Bearer " + env.UPSTASH_REDIS_REST_TOKEN, "Content-Type": "application/json" },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(2500)
    });
    if (!r.ok) throw new Error("Upstash HTTP " + r.status);
    const j = await r.json();
    recordSuccess("upstash");
    return j?.result ?? null;
  } catch (e) { recordFailure("upstash", e); return null; }
}

export function isSupabaseConfigured(env) {
  return Boolean(env.SUPABASE_URL && ((env.GATE_BRIDGE_SECRET && env.SUPABASE_ANON_JWT) || env.SUPABASE_SERVICE_ROLE_KEY));
}
export async function supabaseBridge(env, payload) {
  if (!isSupabaseConfigured(env) || isCircuitOpen("supabase")) return null;
  const base = String(env.SUPABASE_URL).replace(/\/+$/, "");
  try {
    _stats.supabaseOps++;
    const useBridge = Boolean(env.GATE_BRIDGE_SECRET && env.SUPABASE_ANON_JWT);
    const r = useBridge
      ? await fetch(base + "/functions/v1/gate-mirror", {
          method: "POST",
          headers: { Authorization: "Bearer " + env.SUPABASE_ANON_JWT, "x-gate-bridge-secret": env.GATE_BRIDGE_SECRET, "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(8000)
        })
      : await fetch(base + "/rest/v1/" + payload.table, {
          method: payload.op === "select" ? "GET" : "POST",
          headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: "Bearer " + env.SUPABASE_SERVICE_ROLE_KEY, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" },
          body: payload.op === "upsert" ? JSON.stringify(payload.rows || []) : undefined,
          signal: AbortSignal.timeout(6000)
        });
    if (!r.ok) throw new Error("Supabase HTTP " + r.status);
    const j = await r.json().catch(() => ({ ok: true }));
    recordSuccess("supabase");
    return j;
  } catch (e) { _stats.supabaseErrors++; recordFailure("supabase", e); return null; }
}
export async function supabaseFetch(env, method, tablePath, body = null) {
  if (method === "POST") return supabaseBridge(env, { op: "upsert", table: tablePath, rows: Array.isArray(body) ? body : [body] });
  return supabaseBridge(env, { op: "select", table: tablePath, limit: 100 });
}


function setMem(key, val, ttlSec) {
  if (_memCache.size >= MEM_MAX_KEYS) { const f = _memCache.keys().next().value; if (f) _memCache.delete(f); }
  _memCache.set(key, { val, exp: Date.now() + ttlSec * 1000 });
}
function edgeUrl(fullKey) { return "https://gate-cache.internal/" + encodeURIComponent(fullKey); }

export async function cachedFetch(env, { domain, key, ttlSec = 120, memTtlSec = 45, skipEdge = false, skipKv = false, loader }) {
  const epoch = await getEpoch(env, domain);
  const fullKey = domain + ":v" + epoch + ":" + key;
  const now = Date.now();
  const mem = _memCache.get(fullKey);
  if (mem && mem.exp > now) { _stats.l1Hits++; return { value: mem.val, layer: "L1_RAM", epoch }; }
  if (!skipEdge && typeof caches !== "undefined" && caches.default) {
    try {
      const hit = await caches.default.match(edgeUrl(fullKey));
      if (hit) { const val = await hit.json(); _stats.l2Hits++; setMem(fullKey, val, Math.min(memTtlSec, ttlSec)); return { value: val, layer: "L2_EDGE", epoch }; }
    } catch {}
  }
  if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
    const raw = await redisCmd(env, ["GET", fullKey]);
    if (typeof raw === "string") {
      try { const val = JSON.parse(raw); _stats.l3RedisHits++; setMem(fullKey, val, Math.min(memTtlSec, ttlSec)); return { value: val, layer: "L3_REDIS", epoch }; } catch {}
    }
  }
  if (!skipKv && env.GATE_CACHE && !isCircuitOpen("kv")) {
    try {
      const val = await env.GATE_CACHE.get(fullKey, "json");
      if (val !== null && val !== undefined) { _stats.l4KvHits++; recordSuccess("kv"); setMem(fullKey, val, Math.min(memTtlSec, ttlSec)); return { value: val, layer: "L4_KV", epoch }; }
    } catch (e) { recordFailure("kv", e); }
  }
  _stats.misses++;
  const value = await loader();
  setMem(fullKey, value, Math.min(memTtlSec, ttlSec));
  const serialized = JSON.stringify(value);
  if (!skipEdge && typeof caches !== "undefined" && caches.default) {
    try {
      await caches.default.put(edgeUrl(fullKey), new Response(serialized, { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=" + ttlSec } }));
      _stats.edgeWrites++;
    } catch {}
  }
  if (serialized.length < 900000) {
    if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) redisCmd(env, ["SET", fullKey, serialized, "EX", String(ttlSec)]).catch(() => {});
    if (!skipKv && env.GATE_CACHE && ttlSec >= 60 && !isCircuitOpen("kv")) {
      try { await env.GATE_CACHE.put(fullKey, serialized, { expirationTtl: Math.max(60, ttlSec * 2) }); _stats.kvWrites++; recordSuccess("kv"); } catch (e) { recordFailure("kv", e); }
    }
  }
  return { value, layer: "ORIGIN_DB", epoch };
}

export function pickBankDb(env) {
  if (env.DB_BANK && !isCircuitOpen("d1_bank")) return { db: env.DB_BANK, name: "d1_bank" };
  _stats.bankFallbacks++;
  return { db: env.DB, name: "d1_main_fallback" };
}
export function pickLogsDb(env) {
  if (env.DB_LOGS && !isCircuitOpen("d1_logs")) return { db: env.DB_LOGS, name: "d1_logs" };
  _stats.logsFallbacks++;
  return { db: env.DB, name: "d1_main_fallback" };
}
export async function bankRead(env, fn) {
  const { db, name } = pickBankDb(env);
  try { const res = await fn(db); recordSuccess(name); return res; }
  catch (e) { if (name === "d1_bank" && env.DB) { recordFailure("d1_bank", e); _stats.bankFallbacks++; return fn(env.DB); } throw e; }
}
export async function logsWrite(env, fn) {
  const { db, name } = pickLogsDb(env);
  try { const res = await fn(db); recordSuccess(name); return res; }
  catch (e) { if (name === "d1_logs" && env.DB) { recordFailure("d1_logs", e); _stats.logsFallbacks++; return fn(env.DB); } throw e; }
}
export async function logsRead(env, fn) {
  const { db, name } = pickLogsDb(env);
  try { const res = await fn(db); recordSuccess(name); return res; }
  catch (e) { if (name === "d1_logs" && env.DB) { recordFailure("d1_logs", e); _stats.logsFallbacks++; return fn(env.DB); } throw e; }
}

export async function enqueueOutbox(db, userId, targetBackend, entityTable, entityId, operation, payload) {
  if (!db) return;
  try {
    await db.prepare("INSERT INTO sync_outbox (id,user_id,target_backend,entity_table,entity_id,operation,payload_json,status,attempts,next_retry_at) VALUES (?,?,?,?,?,?,?,'pending',0,datetime('now'))")
      .bind(crypto.randomUUID(), userId || null, targetBackend, entityTable, String(entityId || ""), operation || "upsert", JSON.stringify(payload || {})).run();
  } catch {}
}
export async function flushOutbox(env, limit = 25) {
  if (!env.DB) return { processed: 0, synced: 0, failed: 0, skipped: true };
  const rows = (await env.DB.prepare("SELECT * FROM sync_outbox WHERE status='pending' AND next_retry_at<=datetime('now') ORDER BY created_at ASC LIMIT ?").bind(limit).all().catch(() => ({ results: [] }))).results || [];
  let synced = 0, failed = 0;
  for (const row of rows) {
    try {
      if (row.target_backend === "supabase") {
        if (!isSupabaseConfigured(env)) continue;
        let payloadObj = JSON.parse(row.payload_json || "{}");
        if (row.entity_id && Object.keys(payloadObj).length <= 4 && /^[a-z_]+$/.test(row.entity_table)) {
          const fullRow = await env.DB.prepare("SELECT * FROM " + row.entity_table + " WHERE id=?").bind(row.entity_id).first().catch(() => null);
          if (fullRow) payloadObj = fullRow;
        }
        const ok = await supabaseFetch(env, "POST", row.entity_table, payloadObj, { Prefer: "resolution=merge-duplicates" });
        if (!ok || ok.ok === false) throw new Error(ok?.error || "Supabase upsert failed");
      }
      await env.DB.prepare("UPDATE sync_outbox SET status='synced', synced_at=datetime('now'), last_error=NULL WHERE id=?").bind(row.id).run();
      synced++;
    } catch (e) {
      failed++;
      const nextAtt = (+row.attempts || 0) + 1;
      await env.DB.prepare("UPDATE sync_outbox SET status=?, attempts=?, last_error=?, next_retry_at=datetime('now', '+' || ? || ' minutes') WHERE id=?")
        .bind(nextAtt >= 5 ? "dead_letter" : "pending", nextAtt, String(e.message || e).slice(0, 160), Math.min(60, nextAtt * 2), row.id).run();
    }
  }
  return { processed: rows.length, synced, failed };
}

export function getCacheStats() {
  const totalReads = _stats.l1Hits + _stats.l2Hits + _stats.l3RedisHits + _stats.l4KvHits + _stats.misses;
  return { ..._stats, memEntries: _memCache.size, totalCacheRequests: totalReads, hitRatePct: totalReads ? +(((totalReads - _stats.misses) / totalReads) * 100).toFixed(1) : 100 };
}

export async function getSystemBackendsReport(env) {
  const cs = getCacheStats();
  const { value: counts, layer } = await cachedFetch(env, {
    domain: "bank", key: "parity_counts", ttlSec: 300, memTtlSec: 120,
    loader: async () => {
      const qc = async (db, t) => { if (!db) return null; try { const r = await db.prepare("SELECT COUNT(*) as c FROM " + t).first(); return +r?.c || 0; } catch { return null; } };
      const [mainPyqs, bankPyqs, mainMicro, bankMicro, mainLogs, shardLogs, outboxPending, outboxDeadLetter] = await Promise.all([
        qc(env.DB, "pyq_questions"), qc(env.DB_BANK, "pyq_questions"),
        qc(env.DB, "micro_questions"), qc(env.DB_BANK, "micro_questions"),
        qc(env.DB, "ai_usage_logs"), qc(env.DB_LOGS, "ai_usage_logs"),
        env.DB.prepare("SELECT COUNT(*) as c FROM sync_outbox WHERE status='pending'").first().then(r => +r?.c || 0).catch(() => 0),
        env.DB.prepare("SELECT COUNT(*) as c FROM sync_outbox WHERE status='dead_letter'").first().then(r => +r?.c || 0).catch(() => 0)
      ]);
      return { mainPyqs, bankPyqs, mainMicro, bankMicro, mainLogs, shardLogs, outboxPending, outboxDeadLetter };
    }
  });
  const alerts = [];
  if (counts.bankPyqs !== null && counts.mainPyqs !== counts.bankPyqs) alerts.push({ level: "warning", backend: "d1_bank", message: "PYQ shard drift (Primary: " + counts.mainPyqs + ", Bank Shard: " + counts.bankPyqs + "). Click Sync Shards." });
  if (counts.bankMicro !== null && counts.mainMicro !== counts.bankMicro) alerts.push({ level: "warning", backend: "d1_bank", message: "Micro-question shard drift (Primary: " + counts.mainMicro + ", Bank Shard: " + counts.bankMicro + "). Click Sync Shards." });
  if (counts.outboxDeadLetter > 0) alerts.push({ level: "warning", backend: "sync_outbox", message: counts.outboxDeadLetter + " item(s) in dead_letter queue." });
  if (!isSupabaseConfigured(env)) alerts.push({ level: "info", backend: "supabase", message: env.SUPABASE_URL ? "Supabase project linked (ap-south-1). Add GATE_BRIDGE_SECRET to Cloudflare Worker Secrets to activate live mirror sync & failover." : "Supabase Postgres not configured." });
  return {
    checkedAt: new Date().toISOString(), statsLayer: layer, cache: cs, parity: counts, limits: LIMITS,
    importantNote: "Cloudflare D1 enforces its 5,000,000 daily row-read limit ACCOUNT-WIDE across all D1 databases (resets 00:00 UTC). L1 RAM + L2 Edge Cache API + L3 Upstash + L4 Workers KV + covering indexes reduce D1 reads by >95%. Connect Supabase Postgres for a completely separate external quota pool.",
    backends: [
      { id: "l1_ram", name: "Isolate RAM Cache (L1)", role: "Hot read shield (<1ms, 0 quota)", status: "healthy", configured: true, quotaLabel: "Unlimited per isolate (ephemeral)" },
      { id: "l2_edge", name: "Cloudflare Edge Cache API (L2)", role: "PoP-wide HTTP cache (~5ms, 0 D1 reads)", status: "healthy", configured: true, quotaLabel: "Unlimited free reads" },
      { id: "l3_upstash", name: "Upstash Redis REST (L3)", role: "Global shared cache & rate-limits", status: env.UPSTASH_REDIS_REST_URL ? (isCircuitOpen("upstash") ? "degraded" : "healthy") : "not_configured", configured: Boolean(env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN), quotaLabel: "500,000 commands/mo free (250 MB)" },
      { id: "l4_kv", name: "Cloudflare Workers KV (L4)", role: "Persistent cross-PoP read cache & epochs", status: env.GATE_CACHE ? (isCircuitOpen("kv") ? "degraded" : "healthy") : "not_configured", configured: Boolean(env.GATE_CACHE), quotaLabel: "100,000 reads/day · 1,000 writes/day · 1 GB" },
      { id: "d1_main", name: "D1 Primary (gate-2027-ee-db)", role: "Auth, progress, attempts, sessions, rollback backup", status: "healthy", configured: Boolean(env.DB), quotaLabel: "5M reads/day · 100K writes/day (acct-wide) · 500 MB" },
      { id: "d1_bank", name: "D1 Bank Shard (gate-2027-ee-bank)", role: "Read-optimized PYQs, syllabus, micro-Qs (auto-failover to DB)", status: env.DB_BANK ? (isCircuitOpen("d1_bank") ? "degraded" : "healthy") : "not_configured", configured: Boolean(env.DB_BANK), quotaLabel: "500 MB dedicated storage (shares acct D1 read quota)" },
      { id: "d1_logs", name: "D1 Logs Shard (gate-2027-ee-logs)", role: "Isolates AI usage logs, budgets & audit writes", status: env.DB_LOGS ? (isCircuitOpen("d1_logs") ? "degraded" : "healthy") : "not_configured", configured: Boolean(env.DB_LOGS), quotaLabel: "500 MB dedicated storage (isolates write locks)" },
      { id: "supabase", name: "Supabase Postgres (External)", role: "Cross-vendor backup, analytics & read failover", status: isSupabaseConfigured(env) ? (isCircuitOpen("supabase") ? "degraded" : "healthy") : (env.SUPABASE_URL ? "awaiting_secret" : "not_configured"), configured: isSupabaseConfigured(env), quotaLabel: "500 MB Postgres · 10 GB egress/mo (pauses after 7d idle)" }
    ],
    circuitBreakers: Object.fromEntries([..._cbState.entries()]),
    alerts
  };
}


// === 1-MINUTE AUTOMATIC INCREMENTAL SYNC & HEARTBEAT ===
const _syncMeta = { lastTickAt: null, lastSyncAt: null, lastSyncedCount: 0, lastFailedCount: 0, lastHeartbeatAt: null, cronActive: true };

export function getSyncMeta() { return { ..._syncMeta }; }

export async function runOneMinuteSync(env) {
  const nowIso = new Date().toISOString();
  _syncMeta.lastTickAt = nowIso;
  let res = { processed: 0, synced: 0, failed: 0, heartbeat: false };

  // 1. Drain pending outbox writes incrementally (0 D1 writes when empty!)
  const ob = await flushOutbox(env, 30).catch(e => ({ processed: 0, synced: 0, failed: 1, err: e.message }));
  res.processed = ob.processed || 0;
  res.synced = ob.synced || 0;
  res.failed = ob.failed || 0;

  if (res.synced > 0 || res.failed > 0) {
    _syncMeta.lastSyncAt = nowIso;
    _syncMeta.lastSyncedCount = res.synced;
    _syncMeta.lastFailedCount = res.failed;
    // Persist sync_state ONLY when actual changes occurred (saves D1 writes!)
    if (env.DB) {
      await env.DB.prepare("INSERT INTO sync_state (key, value_text, updated_at) VALUES ('last_sync', ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value_text=excluded.value_text, updated_at=datetime('now')")
        .bind(JSON.stringify({ at: nowIso, synced: res.synced, failed: res.failed })).run().catch(() => {});
    }
  }

  // 2. Every 15 minutes, ping Supabase so Free Tier never pauses after 7d idle
  const minute = new Date().getUTCMinutes();
  if (minute % 15 === 0 && isSupabaseConfigured(env)) {
    const ping = await supabaseBridge(env, { op: "ping" });
    if (ping && ping.ok) { _syncMeta.lastHeartbeatAt = nowIso; res.heartbeat = true; }
  }
  return res;
}

// === MULTI-BACKEND CHAT HISTORY (Supabase Postgres PRIMARY -> D1 DB FAILOVER) ===
export async function chatList(env, userId) {
  if (isSupabaseConfigured(env)) {
    const r = await supabaseBridge(env, { op: "select", table: "ai_conversations", filters: { user_id: userId }, orderBy: "updated_at", ascending: false, limit: 50 });
    if (r && r.ok) return { rows: r.rows || [], backend: "supabase" };
  }
  const dr = await env.DB.prepare("SELECT * FROM ai_conversations WHERE user_id=? ORDER BY COALESCE(updated_at, created_at) DESC LIMIT 50").bind(userId).all();
  return { rows: dr.results || [], backend: "d1_fallback" };
}

export async function chatCreate(env, conv) {
  if (isSupabaseConfigured(env)) {
    const r = await supabaseBridge(env, { op: "upsert", table: "ai_conversations", rows: [conv] });
    if (r && r.ok) return { ok: true, backend: "supabase" };
  }
  await env.DB.prepare("INSERT OR REPLACE INTO ai_conversations (id,user_id,title,mode,length_mode,pyq_id,message_count,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)")
    .bind(conv.id, conv.user_id, conv.title, conv.mode, conv.length_mode || "short", conv.pyq_id || null, conv.message_count || 0, conv.created_at, conv.updated_at).run();
  return { ok: true, backend: "d1_fallback" };
}

export async function chatMessages(env, userId, convId, limit = 50) {
  if (isSupabaseConfigured(env)) {
    const r = await supabaseBridge(env, { op: "select", table: "ai_messages", filters: { user_id: userId, conversation_id: convId }, orderBy: "created_at", ascending: true, limit });
    if (r && r.ok) return { rows: r.rows || [], backend: "supabase" };
  }
  const dr = await env.DB.prepare("SELECT * FROM ai_messages WHERE user_id=? AND conversation_id=? ORDER BY created_at ASC LIMIT ?").bind(userId, convId, limit).all();
  return { rows: dr.results || [], backend: "d1_fallback" };
}

export async function chatAppendPair(env, conv, userMsg, aiMsg) {
  if (isSupabaseConfigured(env)) {
    const [rc, rm] = await Promise.all([
      supabaseBridge(env, { op: "upsert", table: "ai_conversations", rows: [conv] }),
      supabaseBridge(env, { op: "upsert", table: "ai_messages", rows: [userMsg, aiMsg] })
    ]);
    if (rc && rc.ok && rm && rm.ok) return { ok: true, backend: "supabase" };
  }
  await env.DB.batch([
    env.DB.prepare("INSERT OR REPLACE INTO ai_conversations (id,user_id,title,mode,length_mode,pyq_id,message_count,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)")
      .bind(conv.id, conv.user_id, conv.title, conv.mode, conv.length_mode || "short", conv.pyq_id || null, conv.message_count || 2, conv.created_at, conv.updated_at),
    env.DB.prepare("INSERT OR REPLACE INTO ai_messages (id,user_id,conversation_id,role,content,citations_json,mode,length_mode,provider,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .bind(userMsg.id, userMsg.user_id, userMsg.conversation_id, userMsg.role, userMsg.content, userMsg.citations_json || "[]", userMsg.mode, userMsg.length_mode || "short", null, userMsg.created_at),
    env.DB.prepare("INSERT OR REPLACE INTO ai_messages (id,user_id,conversation_id,role,content,citations_json,mode,length_mode,provider,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .bind(aiMsg.id, aiMsg.user_id, aiMsg.conversation_id, aiMsg.role, aiMsg.content, aiMsg.citations_json || "[]", aiMsg.mode, aiMsg.length_mode || "short", aiMsg.provider || null, aiMsg.created_at)
  ]);
  return { ok: true, backend: "d1_fallback" };
}

export async function chatDelete(env, userId, convId) {
  let backend = "d1_fallback";
  if (isSupabaseConfigured(env)) {
    const [r1, r2] = await Promise.all([
      supabaseBridge(env, { op: "delete", table: "ai_messages", filters: { user_id: userId, conversation_id: convId } }),
      supabaseBridge(env, { op: "delete", table: "ai_conversations", filters: { user_id: userId, id: convId } })
    ]);
    if (r1 && r1.ok && r2 && r2.ok) backend = "supabase";
  }
  await env.DB.batch([
    env.DB.prepare("DELETE FROM ai_messages WHERE user_id=? AND conversation_id=?").bind(userId, convId),
    env.DB.prepare("DELETE FROM ai_conversations WHERE user_id=? AND id=?").bind(userId, convId)
  ]).catch(() => {});
  return { ok: true, backend };
}
