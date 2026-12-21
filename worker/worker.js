import { handleDemoRoute } from "./demo.js";
import { DEMO_CLIENT_JS } from "./demo_client.js";
import { handleAiAdmin, getCustomAiEntries } from "./ai_admin.js";
import { cachedFetch, bumpEpoch, bankRead, logsRead, logsWrite, flushOutbox, getSystemBackendsReport, getCacheStats, supabaseBridge, isSupabaseConfigured, runOneMinuteSync, getSyncMeta, chatList, chatCreate, chatMessages, chatAppendPair, chatDelete } from "./backends.js";
import { handlePyqApi } from "./pyq_api.js";

import { clearSessionCookie, createSessionCookie, deleteSession, ensureOwnerUser, getSessionUser, verifyAccessKey } from "./auth.js";
import { OFFICIAL_SYLLABUS, slugify, calcMetrics, checkMatch, gateMarks, jaccard, sm2 } from "./syllabus.js";
import { renderApp } from "./ui.js";

const json = (data, status=200, headers={}) => new Response(JSON.stringify(data), { status, headers: { "Content-Type":"application/json", ...headers } });

function extractJsonBlock(raw) {
  const t = String(raw || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  const s = t.search(/[\[{]/);
  if (s === -1) return t;
  const e = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
  return e > s ? t.slice(s, e + 1) : t.slice(s);
}
function stripTrailingCommas(str) {
  let out = '', inStr = false, esc = false;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (esc) { out += ch; esc = false; continue; }
    if (inStr && ch === '\\') { out += ch; esc = true; continue; }
    if (ch === '"') { inStr = !inStr; out += ch; continue; }
    if (!inStr && ch === ',') {
      let j = i + 1; while (j < str.length && /\s/.test(str[j])) j++;
      if (str[j] === '}' || str[j] === ']') continue;
    }
    out += ch;
  }
  return out;
}
function sanitizeJsonStrings(base) {
  const BS = String.fromCharCode(92);
  let out = '', inStr = false;
  for (let i = 0; i < base.length; i++) {
    const ch = base[i];
    if (!inStr) { if (ch === '"') inStr = true; out += ch; continue; }
    if (ch === BS) {
      const nx = base[i + 1] || '';
      const isEsc = (nx === '"' || nx === BS || nx === '/') || ((nx === 'n' || nx === 't' || nx === 'r') && !/[a-zA-Z]/.test(base[i+2]||'')) || (nx === 'u' && /^[0-9a-fA-F]{4}/.test(base.slice(i+2,i+6)));
      if (isEsc) { out += BS + nx; i++; } else { out += BS + BS; }
      continue;
    }
    if (ch === '"') { inStr = false; out += ch; continue; }
    const code = ch.charCodeAt(0);
    if (code === 10) { out += BS + 'n'; continue; }
    if (code === 13 || code === 9) { out += ' '; continue; }
    out += ch;
  }
  return stripTrailingCommas(out);
}
function recoverMicroObjects(raw) {
  const src = sanitizeJsonStrings(String(raw || ''));
  const items = [];
  let depth = 0, start = -1, inStr = false, esc = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (esc) { esc = false; continue; }
    if (inStr && ch === '\\') { esc = true; continue; }
    if (ch === '"') { inStr = !inStr; continue; }
    if (inStr) continue;
    if (ch === '{') { if (depth === 0) start = i; depth++; }
    else if (ch === '}') { depth--; if (depth === 0 && start >= 0) {
      try { const o = JSON.parse(src.slice(start, i + 1)); if (o && o.questionStatement) items.push(o); } catch {}
      start = -1;
    } }
  }
  if (!items.length) {
    // Also scan depth-1 objects inside { "microQuestions": [ {...}, {...} ] }
    depth = 0; start = -1; inStr = false; esc = false;
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (esc) { esc = false; continue; }
      if (inStr && ch === '\\') { esc = true; continue; }
      if (ch === '"') { inStr = !inStr; continue; }
      if (inStr) continue;
      if (ch === '{') { if (depth === 1) start = i; depth++; }
      else if (ch === '}') { depth--; if (depth === 1 && start >= 0) {
        try { const o = JSON.parse(src.slice(start, i + 1)); if (o && o.questionStatement) items.push(o); } catch {}
        start = -1;
      } }
    }
  }
  return items;
}
function safeParseAiJson(raw) {
  const base = extractJsonBlock(raw);
  try { return JSON.parse(base); } catch (_) {}
  try { return JSON.parse(stripTrailingCommas(base)); } catch (_) {}
  try { return JSON.parse(sanitizeJsonStrings(base)); } catch (e) {
    const rec = recoverMicroObjects(raw);
    if (rec.length) return { microQuestions: rec, recovered: true };
    throw e;
  }
}
let _rrIdx = 0;
const _cooldown = new Map();

function getGoogleKeyPool(env) {
  let list = [];
  if (env.GEMINI_KEY_POOL) {
    try {
      const arr = JSON.parse(env.GEMINI_KEY_POOL);
      if (Array.isArray(arr)) list = arr.filter(k => typeof k === "string" && k.length > 10);
    } catch {}
  }
  if (!list.length && env.GEMINI_API_KEY && env.GEMINI_API_KEY.length > 10) list = [env.GEMINI_API_KEY];
  return list.map((key, i) => ({ slot: "google-" + (i + 1), key }));
}

async function logAiUsage(envOrDb, userId, feature, provider, keySlot, model, status, latencyMs, errSummary, usage) {
  const isEnv = envOrDb && (envOrDb.DB || envOrDb.DB_LOGS);
  const row = { id: crypto.randomUUID(), user_id: userId || null, feature: feature || "general", provider, key_slot: keySlot, model, status, latency_ms: Math.round(latencyMs || 0), error_summary: errSummary ? String(errSummary).slice(0, 180) : null, prompt_tokens: usage?.prompt ?? null, completion_tokens: usage?.completion ?? null, total_tokens: usage?.total ?? null, created_at: new Date().toISOString().replace("T", " ").slice(0, 19) };
  try {
    if (isEnv && isSupabaseConfigured(envOrDb)) {
      const sbOk = await supabaseBridge(envOrDb, { op: "upsert", table: "ai_usage_logs", rows: [row] });
      if (sbOk && sbOk.ok) return;
    }
  } catch {}
  const runOn = async (targetDb) => {
    if (!targetDb) return;
    await targetDb.prepare("INSERT INTO ai_usage_logs (id,user_id,feature,provider,key_slot,model,status,latency_ms,error_summary,prompt_tokens,completion_tokens,total_tokens) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
      .bind(row.id, row.user_id, row.feature, row.provider, row.key_slot, row.model, row.status, row.latency_ms, row.error_summary, row.prompt_tokens, row.completion_tokens, row.total_tokens).run();
  };
  try { if (isEnv) await logsWrite(envOrDb, runOn); else await runOn(envOrDb); } catch {}
}

async function callGemini(apiKey, model, sys, prompt, maxTokens, wantJson, temp, responseSchema) {
  const url = "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent?key=" + encodeURIComponent(apiKey);
  const cfg = { maxOutputTokens: maxTokens, temperature: temp };
  if (wantJson) cfg.responseMimeType = "application/json";
  if (responseSchema) cfg.responseSchema = responseSchema;
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: sys }] },
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: cfg
    }),
    signal: AbortSignal.timeout(28000)
  });
  if (!r.ok) {
    const err = new Error("Gemini HTTP " + r.status);
    err.httpStatus = r.status;
    throw err;
  }
  const j = await r.json();
  const cParts = j?.candidates?.[0]?.content?.parts || [];
  const text = cParts.filter(p => !p.thought && typeof p.text === "string").map(p => p.text).join("");
  if (!text.trim()) throw new Error("Gemini returned empty text");
  const um = j?.usageMetadata || null;
  const usage = um ? { prompt: +um.promptTokenCount || 0, completion: +um.candidatesTokenCount || 0, total: +um.totalTokenCount || ((+um.promptTokenCount||0)+(+um.candidatesTokenCount||0)) } : null;
  return { text, usage };
}

async function callNvidia(apiKey, model, sys, prompt, maxTokens, wantJson, temp) {
  const bodyObj = {
    model,
    messages: [{ role: "system", content: sys + (wantJson ? "\nReturn ONLY strict valid JSON." : "") }, { role: "user", content: prompt }],
    max_tokens: wantJson ? Math.max(maxTokens, 8192) : Math.max(128, maxTokens),
    temperature: temp
  };
  if (wantJson) bodyObj.chat_template_kwargs = { enable_thinking: false };
  const r = await fetch("https://integrate.api.nvidia.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
    body: JSON.stringify(bodyObj),
    signal: AbortSignal.timeout(28000)
  });
  if (!r.ok) {
    const err = new Error("NVIDIA HTTP " + r.status);
    err.httpStatus = r.status;
    throw err;
  }
  const j = await r.json();
  const msg = j?.choices?.[0]?.message || {};
  const text = String(msg.content || "").trim() || (wantJson ? extractJsonBlock(msg.reasoning_content || "") : String(msg.reasoning_content || "").trim());
  if (!text) throw new Error("NVIDIA returned empty content");
  const nu = j?.usage || null;
  const usage = nu ? { prompt: +nu.prompt_tokens || 0, completion: +nu.completion_tokens || 0, total: +nu.total_tokens || ((+nu.prompt_tokens||0)+(+nu.completion_tokens||0)) } : null;
  return { text, usage };
}

async function runAiRouted(env, { sys, prompt, maxTokens = 4096, wantJson = false, temp = 0.2, db = null, userId = null, feature = "general", responseSchema = null }) {
  const errs = [];
  const now = Date.now();
  const googlePool = getGoogleKeyPool(env);
  const gModel = env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const nModel = env.NVIDIA_MODEL || "nvidia/nemotron-3.5-lightning-30b-a3b";

  // 1. Round-robin across all valid Google Gemini keys (with cooldown on 429/503)
  if (googlePool.length) {
    const startIdx = (_rrIdx++) % googlePool.length;
    for (let offset = 0; offset < googlePool.length; offset++) {
      const entry = googlePool[(startIdx + offset) % googlePool.length];
      if ((_cooldown.get(entry.slot) || 0) > now) continue;
      const t0 = Date.now();
      try {
        const gRes = await callGemini(entry.key, gModel, sys, prompt, wantJson ? Math.max(maxTokens, 16384) : Math.max(128, maxTokens), wantJson, temp, responseSchema);
        const parsed = wantJson ? safeParseAiJson(gRes.text) : gRes.text;
        await logAiUsage(env, userId, feature, "google", entry.slot, gModel, "ok", Date.now() - t0, null, gRes.usage);
        return wantJson ? { data: parsed, provider: "google:" + gModel, keySlot: entry.slot } : { text: parsed, provider: "google:" + gModel, keySlot: entry.slot };
      } catch (e) {
        const st = e.httpStatus === 429 ? "rate_limited" : "error";
        if (e.httpStatus === 429 || e.httpStatus === 503) _cooldown.set(entry.slot, Date.now() + 12000);
        await logAiUsage(env, userId, feature, "google", entry.slot, gModel, st, Date.now() - t0, e.message);
        errs.push(entry.slot + ":" + e.message);
      }
    }
  }

  // 2. Fallback to NVIDIA NIM (verified nemotron-3.5-lightning-30b-a3b)
  if (env.NVIDIA_API_KEY && env.NVIDIA_API_KEY.length > 10 && (_cooldown.get("nvidia-1") || 0) <= now) {
    const t0 = Date.now();
    try {
      const nRes = await callNvidia(env.NVIDIA_API_KEY, nModel, sys, prompt, wantJson ? Math.max(maxTokens, 8192) : Math.max(128, maxTokens), wantJson, temp);
      const parsed = wantJson ? safeParseAiJson(nRes.text) : nRes.text;
      await logAiUsage(env, userId, feature, "nvidia", "nvidia-1", nModel, "ok", Date.now() - t0, null, nRes.usage);
      return wantJson ? { data: parsed, provider: "nvidia:" + nModel, keySlot: "nvidia-1" } : { text: parsed, provider: "nvidia:" + nModel, keySlot: "nvidia-1" };
    } catch (e) {
      const st = e.httpStatus === 429 ? "rate_limited" : "error";
      if (e.httpStatus === 429 || e.httpStatus === 503) _cooldown.set("nvidia-1", Date.now() + 12000);
      await logAiUsage(env, userId, feature, "nvidia", "nvidia-1", nModel, st, Date.now() - t0, e.message);
      errs.push("nvidia-1:" + e.message);
    }
  }

  // 2b. Custom user-configured encrypted providers (Settings → Add API Key)
  try {
    const customEntries = await getCustomAiEntries(db, env);
    for (const ce of customEntries) {
      if ((_cooldown.get(ce.slot) || 0) > now) continue;
      const t0 = Date.now();
      try {
        let resObj;
        if (ce.provider === "google") {
          resObj = await callGemini(ce.apiKey, ce.model, sys, prompt, Math.max(maxTokens, wantJson ? 16384 : 4096), wantJson, temp);
        } else if (ce.provider === "nvidia") {
          resObj = await callNvidia(ce.apiKey, ce.model, sys, prompt, Math.max(maxTokens, 8192), wantJson, temp);
        } else {
          const ep = ce.baseUrl.replace(/\/+$/, "") + (ce.baseUrl.endsWith("/chat/completions") ? "" : "/chat/completions");
          const cr = await fetch(ep, { method: "POST", headers: { Authorization: "Bearer " + ce.apiKey, "Content-Type": "application/json" }, body: JSON.stringify({ model: ce.model, messages: [{ role: "system", content: sys + (wantJson ? "\nReturn ONLY valid JSON." : "") }, { role: "user", content: prompt }], max_tokens: Math.max(maxTokens, 4096), temperature: temp }) });
          if (!cr.ok) { const e2 = new Error("Custom HTTP " + cr.status); e2.httpStatus = cr.status; throw e2; }
          const cj = await cr.json();
          const cu = cj?.usage ? { prompt: +cj.usage.prompt_tokens || 0, completion: +cj.usage.completion_tokens || 0, total: +cj.usage.total_tokens || 0 } : null;
          resObj = { text: String(cj?.choices?.[0]?.message?.content || "").trim(), usage: cu };
          if (!resObj.text) throw new Error("Empty custom response");
        }
        const parsed = wantJson ? safeParseAiJson(resObj.text) : resObj.text;
        await logAiUsage(env, userId, feature, ce.provider, ce.slot, ce.model, "ok", Date.now() - t0, null, resObj.usage);
        return wantJson ? { data: parsed, provider: ce.provider + ":" + ce.model, keySlot: ce.slot } : { text: parsed, provider: ce.provider + ":" + ce.model, keySlot: ce.slot };
      } catch (e) {
        const st = e.httpStatus === 429 ? "rate_limited" : "error";
        if (e.httpStatus === 429 || e.httpStatus === 503) _cooldown.set(ce.slot, Date.now() + 12000);
        await logAiUsage(env, userId, feature, ce.provider, ce.slot, ce.model, st, Date.now() - t0, e.message, null);
        errs.push(ce.slot + ":" + e.message);
      }
    }
  } catch {}

  // 3. Final fallback to Cloudflare Workers AI (native binding)
  if (env.AI) {
    const t0 = Date.now();
    const cfModel = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
    try {
      const r = await env.AI.run(cfModel, {
        messages: [{ role: "system", content: sys + (wantJson ? "\nReturn ONLY valid JSON." : "") }, { role: "user", content: prompt }],
        max_tokens: Math.min(maxTokens, 4096),
        temperature: temp
      });
      const text = typeof r?.response === "string" ? r.response : JSON.stringify(r?.response ?? {});
      const cfU = r?.usage ? { prompt: +r.usage.prompt_tokens || 0, completion: +r.usage.completion_tokens || 0, total: +r.usage.total_tokens || 0 } : null;
      const parsed = wantJson ? safeParseAiJson(text) : text;
      await logAiUsage(env, userId, feature, "cloudflare-ai", "cf-ai", cfModel, "ok", Date.now() - t0, null, cfU);
      return wantJson ? { data: parsed, provider: "cloudflare-ai", keySlot: "cf-ai" } : { text: parsed, provider: "cloudflare-ai", keySlot: "cf-ai" };
    } catch (e) {
      await logAiUsage(env, userId, feature, "cloudflare-ai", "cf-ai", cfModel, "error", Date.now() - t0, e.message);
      errs.push("cf-ai:" + e.message);
    }
  }

  throw new Error("All AI providers failed: " + errs.join(" | "));
}

async function runAiJson(env, sys, prompt, maxTokens = 4096, meta = {}) {
  return runAiRouted(env, { sys, prompt, maxTokens, wantJson: true, temp: 0.2, db: env.DB || null, userId: meta.userId || null, feature: meta.feature || "json_gen", responseSchema: meta.responseSchema || null });
}

async function runAiText(env, sys, prompt, maxTokens = 512, meta = {}) {
  return runAiRouted(env, { sys, prompt, maxTokens, wantJson: false, temp: 0.2, db: env.DB || null, userId: meta.userId || null, feature: meta.feature || "tutor" });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;
    const isHttps = url.protocol === "https:";
    const db = env.DB;
    const segs = path.split("/").filter(Boolean);

    try {
      if (path === "/api/health") {
        const { value: hc, layer: hLayer } = await cachedFetch(env, {
          domain: "bank", key: "health_counts", ttlSec: 60, memTtlSec: 30, skipKv: true,
          loader: async () => {
            const tc = await db.prepare("SELECT COUNT(*) as c FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").first();
            const [pcH, mcH] = await bankRead(env, (bdb) => Promise.all([
              bdb.prepare("SELECT COUNT(*) as c FROM pyq_questions").first(),
              bdb.prepare("SELECT COUNT(*) as c FROM micro_questions WHERE is_adaptive_remedial=0").first()
            ]));
            return { tableCount: tc?.c || 0, pyqCount: pcH?.c || 0, microCount: mcH?.c || 0 };
          }
        });
        return json({ ok:true, platform:"cloudflare-workers", database:"multi-tier-d1+kv+edge", dbOk:true, ...hc, authMode:"secret_key", workersAiEnabled:Boolean(env.AI), r2Enabled:Boolean(env.R2), kvEnabled:Boolean(env.GATE_CACHE), bankShardEnabled:Boolean(env.DB_BANK), logsShardEnabled:Boolean(env.DB_LOGS), supabaseEnabled:isSupabaseConfigured(env), supabaseUrlSet:Boolean(env.SUPABASE_URL), upstashEnabled:Boolean(env.UPSTASH_REDIS_REST_URL&&env.UPSTASH_REDIS_REST_TOKEN), cacheHitRatePct:getCacheStats().hitRatePct, geminiConfigured:Boolean(env.GEMINI_API_KEY||env.GEMINI_KEY_POOL), googleKeyCount:getGoogleKeyPool(env).length, geminiModel:env.GEMINI_MODEL||"gemini-3.5-flash-lite", nvidiaConfigured:Boolean(env.NVIDIA_API_KEY), nvidiaModel:env.NVIDIA_MODEL||"nvidia/nemotron-3.5-lightning-30b-a3b", timestamp:new Date().toISOString() }, 200, { "X-Cache-Layer": hLayer });
      }

      if (path === "/api/auth/unlock" && method === "POST") {
        const b = await request.json().catch(() => ({}));
        if (!(await verifyAccessKey(b.secretKey, env))) {
          return json({ error: "Incorrect secret key." }, 401);
        }
        const user = await ensureOwnerUser(db);
        const cookie = await createSessionCookie(db, user.id, isHttps);
        return json({ ok: true, user }, 200, { "Set-Cookie": cookie });
      }

      if (path === "/api/auth/signup" || path === "/api/auth/login") {
        return json({ error: "Account creation is disabled. Use the secret access key." }, 403);
      }

      if (path === "/api/auth/logout" && method === "POST") {
        await deleteSession(db, request);
        return json({ ok:true }, 200, { "Set-Cookie": clearSessionCookie(isHttps) });
      }

      if (path === "/api/auth/me") {
        return json({ user: await getSessionUser(db, request) });
      }

      if (path.startsWith("/api/demo/")) {
        const demoRes = await handleDemoRoute({ path, method, request, env, isHttps, json });
        if (demoRes) return demoRes;
        return json({ error: "Demo route not found" }, 404);
      }

      if (path.startsWith("/api/")) {
        const user = await getSessionUser(db, request);
        if (!user) return json({ error:"Unauthorized — enter secret key." }, 401);

        
        if (path === "/api/system/backends" && method === "GET") {
          const report = await getSystemBackendsReport(env);
          return json(report, 200, { "X-Cache-Layer": report.statsLayer || "ORIGIN" });
        }
        if (path === "/api/system/sync-supabase" && method === "POST") {
          if (!isSupabaseConfigured(env)) return json({ error: "GATE_BRIDGE_SECRET not yet set on Cloudflare Worker." }, 400);
          const tables = [
            ["subjects", () => db.prepare("SELECT * FROM subjects WHERE user_id=?").bind(user.id).all()],
            ["chapters", () => db.prepare("SELECT * FROM chapters WHERE user_id=?").bind(user.id).all()],
            ["topics", () => db.prepare("SELECT * FROM topics WHERE user_id=?").bind(user.id).all()],
            ["extraction_jobs", () => db.prepare("SELECT * FROM extraction_jobs WHERE user_id=?").bind(user.id).all()],
            ["micro_path_sessions", () => db.prepare("SELECT * FROM micro_path_sessions WHERE user_id=?").bind(user.id).all()],
            ["question_attempts", () => db.prepare("SELECT * FROM question_attempts WHERE user_id=?").bind(user.id).all()],
            ["pyq_questions", () => db.prepare("SELECT * FROM pyq_questions WHERE user_id=?").bind(user.id).all()],
            ["micro_questions", () => db.prepare("SELECT * FROM micro_questions WHERE user_id=?").bind(user.id).all()],
            ["concept_dependencies", () => db.prepare("SELECT * FROM concept_dependencies WHERE user_id=?").bind(user.id).all()],
            ["ai_usage_logs", () => logsRead(env, (ldb) => ldb.prepare("SELECT * FROM ai_usage_logs").all())]
          ];
          const synced = {};
          const onlyTbl = url.searchParams.get("table") || "";
          for (const [tbl, loader] of tables) {
            if (onlyTbl && onlyTbl !== tbl) continue;
            const rows = (await loader()).results || [];
            let upserted = 0;
            for (let i = 0; i < rows.length; i += 200) {
              const res = await supabaseBridge(env, { op: "upsert", table: tbl, rows: rows.slice(i, i + 200) });
              if (!res || !res.ok) return json({ ok: false, failedTable: tbl, error: res?.error || "Supabase bridge failed", synced }, 502);
              upserted += res.upserted || 0;
            }
            synced[tbl] = upserted;
          }
          const verify = await supabaseBridge(env, { op: "counts" });
          return json({ ok: true, synced, supabaseCounts: verify?.counts || {}, syncedAt: new Date().toISOString() });
        }
        if (path === "/api/system/sync-status" && method === "GET") {
          const [obR, ssR] = await Promise.all([
            db.prepare("SELECT status, COUNT(*) as c FROM sync_outbox GROUP BY status").all().catch(() => ({ results: [] })),
            db.prepare("SELECT value_text, updated_at FROM sync_state WHERE key='last_sync'").first().catch(() => null)
          ]);
          return json({ ok: true, cron: "* * * * * (every 1 min)", memory: getSyncMeta(), persisted: ssR ? { ...JSON.parse(ssR.value_text || "{}"), updatedAt: ssR.updated_at } : null, outbox: obR.results || [] });
        }
        if (path === "/api/system/sync-now" && method === "POST") {
          const r = await runOneMinuteSync(env);
          return json({ ok: true, ...r, meta: getSyncMeta() });
        }
        if (path === "/api/tutor/conversations" && method === "GET") {
          const res = await chatList(env, user.id);
          return json({ ok: true, conversations: res.rows, backend: res.backend });
        }
        if (path === "/api/tutor/conversations" && method === "POST") {
          const b = await request.json().catch(() => ({}));
          const now = new Date().toISOString();
          const conv = { id: crypto.randomUUID(), user_id: user.id, title: String(b.title || "New Chat").slice(0, 80), mode: String(b.mode || "beginner"), length_mode: String(b.length || "short"), pyq_id: b.pyqId || null, message_count: 0, created_at: now, updated_at: now };
          const res = await chatCreate(env, conv);
          return json({ ok: true, conversation: conv, backend: res.backend }, 201);
        }
        if (segs[0] === "api" && segs[1] === "tutor" && segs[2] === "conversations" && segs.length === 5 && segs[4] === "messages" && method === "GET") {
          const res = await chatMessages(env, user.id, segs[3], 60);
          return json({ ok: true, messages: res.rows, backend: res.backend });
        }
        if (segs[0] === "api" && segs[1] === "tutor" && segs[2] === "conversations" && segs.length === 4 && method === "DELETE") {
          const res = await chatDelete(env, user.id, segs[3]);
          return json({ ok: true, deleted: true, backend: res.backend });
        }
        if (path === "/api/system/flush-outbox" && method === "POST") {
          const out = await flushOutbox(env, 40);
          await bumpEpoch(env, ["bank"]);
          return json({ ok: true, ...out });
        }
        if (path === "/api/system/sync-shards" && method === "POST") {
          const synced = {};
          if (env.DB_BANK) {
            const copyTbl = async (tbl) => {
              const [srcIdsR, dstIdsR] = await Promise.all([
                db.prepare("SELECT id FROM " + tbl + " WHERE user_id=?").bind(user.id).all(),
                env.DB_BANK.prepare("SELECT id FROM " + tbl + " WHERE user_id=?").bind(user.id).all()
              ]);
              const dstSet = new Set((dstIdsR.results || []).map(x => x.id));
              const missingIds = (srcIdsR.results || []).map(x => x.id).filter(id => !dstSet.has(id));
              if (!missingIds.length) { synced[tbl] = 0; return; }
              let inserted = 0;
              for (let i = 0; i < missingIds.length; i += 40) {
                const chunk = missingIds.slice(i, i + 40);
                const phI = chunk.map(() => "?").join(",");
                const rows = (await db.prepare("SELECT * FROM " + tbl + " WHERE id IN (" + phI + ")").bind(...chunk).all()).results || [];
                if (!rows.length) continue;
                const cols = Object.keys(rows[0]), ph = cols.map(() => "?").join(","), cSql = cols.map(c => '"' + c + '"').join(",");
                const stmts = rows.map(r => env.DB_BANK.prepare("INSERT OR IGNORE INTO " + tbl + " (" + cSql + ") VALUES (" + ph + ")").bind(...cols.map(c => r[c] ?? null)));
                for (let j = 0; j < stmts.length; j += 25) await env.DB_BANK.batch(stmts.slice(j, j + 25));
                inserted += rows.length;
              }
              synced[tbl] = inserted;
            };
            for (const tbl of ["subjects","chapters","topics","extraction_jobs","pyq_questions","micro_questions","concept_dependencies"]) await copyTbl(tbl);
          }
          await bumpEpoch(env, ["bank","micro","syllabus","dash","perf"]);
          return json({ ok: true, bankShardEnabled: Boolean(env.DB_BANK), synced, syncedAt: new Date().toISOString() });
        }
        const aiAdminRes = await handleAiAdmin({ path, segs, method, request, db, env, user, json, getGoogleKeyPool });
        if (aiAdminRes) return aiAdminRes;

        // === AI PERSONALIZED LEARNING RECOMMENDATIONS ===
        if (path === "/api/ai/recommendations" && method === "POST") {
          const [attsR, subjsR, mistR, pyqSumR] = await Promise.all([
            db.prepare("SELECT subject_id, status, time_taken_seconds FROM question_attempts WHERE user_id=?").bind(user.id).all(),
            db.prepare("SELECT id, name FROM subjects WHERE user_id=? ORDER BY sort_order").bind(user.id).all(),
            db.prepare("SELECT category, question_preview FROM mistake_notebook WHERE user_id=? AND is_resolved=0 ORDER BY created_at DESC LIMIT 10").bind(user.id).all(),
            db.prepare("SELECT s.name as subject, COUNT(*) as pyq_count FROM pyq_questions p JOIN subjects s ON s.id=p.subject_id WHERE p.user_id=? GROUP BY s.name ORDER BY pyq_count DESC").bind(user.id).all()
          ]);
          const atts = attsR.results || [];
          const subjMap = Object.fromEntries((subjsR.results || []).map(s => [s.id, s.name]));
          const bySubj = {};
          for (const a of atts) {
            const nm = subjMap[a.subject_id] || "General";
            if (!bySubj[nm]) bySubj[nm] = { total: 0, ok: 0, wrong: 0 };
            bySubj[nm].total++;
            if (a.status === "correct") bySubj[nm].ok++;
            if (a.status === "incorrect") bySubj[nm].wrong++;
          }
          const remDays = Math.max(1, Math.ceil((new Date("2027-01-31T23:59:59+05:30").getTime() - Date.now()) / 86400000));
          const { data, provider, keySlot } = await runAiJson(
            env,
            "GATE 2027 EE Academic Mentor for a beginner. Base recommendations STRICTLY on the provided real performance data. Return JSON only.",
            "Days until 31 Jan 2027 deadline: " + remDays + "\nSubject Performance: " + JSON.stringify(bySubj) + "\nUnresolved Mistakes: " + JSON.stringify((mistR.results || []).map(m => m.category + ": " + m.question_preview.slice(0, 80))) + "\nHistorical PYQ Weightage: " + JSON.stringify(pyqSumR.results || []) + '\nReturn JSON: {"summary":"2-line diagnostic","priorities":[{"title":"...","subject":"...","reason":"...","action":"...","urgency":"high"}],"dailyTip":"..."}',
            2048,
            { userId: user.id, feature: "recommendations" }
          );
          return json({ ok: true, recommendations: data, provider, keySlot });
        }

        // === AI VERIFY / SUGGEST ANSWER FOR UNKEYED PYQ (NEVER CLAIMS OFFICIAL!) ===
        if (path === "/api/ai/verify-answer" && method === "POST") {
          const b = await request.json();
          const pyq = await db.prepare("SELECT p.*, s.name as subject_name FROM pyq_questions p LEFT JOIN subjects s ON s.id=p.subject_id WHERE p.id=? AND p.user_id=?").bind(b.pyqId, user.id).first();
          if (!pyq) return json({ error: "PYQ not found" }, 404);
          const { data, provider, keySlot } = await runAiJson(
            env,
            "Expert GATE EE solver teaching a beginner. Solve accurately step by step. Always clearly mark this as AI-suggested (NOT officially verified). Return JSON only.",
            "GATE " + pyq.exam_year + " " + pyq.question_number + " (" + pyq.question_type + ", " + pyq.marks + "M, " + (pyq.subject_name || "EE") + ")\nQuestion: " + pyq.question_text + "\nOptions: " + (pyq.options_json || "[]") + (pyq.has_diagram ? ("\nDiagram note: " + pyq.diagram_description) : "") + '\nReturn JSON: {"suggestedAnswer":"option letter or number","confidence":"high|medium|low","hint":"spoiler-free hint","oneShotExplanation":"1-2 line takeaway","stepByStepSolution":"clear beginner walkthrough","warningIfDiagram":"note if diagram limits certainty"}',
            2048,
            { userId: user.id, feature: "answer_verification" }
          );
          const ans = String(data?.suggestedAnswer || "");
          const sol = String(data?.stepByStepSolution || "");
          if (ans && pyq.answer_verification_status !== "official_verified") {
            await db.prepare("UPDATE pyq_questions SET ai_suggested_answer=?, detailed_solution=COALESCE(NULLIF(?,''), detailed_solution), updated_at=datetime('now') WHERE id=? AND user_id=?").bind(ans, sol, pyq.id, user.id).run();
            await db.prepare("DELETE FROM question_answers WHERE user_id=? AND pyq_id=? AND answer_source='ai_suggested'").bind(user.id, pyq.id).run();
            await db.prepare("INSERT INTO question_answers (id,user_id,pyq_id,answer_value,answer_source,verification_status,explanation,source_reference) VALUES (?,?,?,?,'ai_suggested','ai_suggested',?,?)").bind(crypto.randomUUID(), user.id, pyq.id, ans, sol, "AI Suggested via " + provider + " — NOT officially verified").run();
          }
          return json({ ok: true, result: data, provider, keySlot, disclaimer: "AI-suggested only — NOT an official GATE answer key." });
        }

        // === AI TOPIC RE-CLASSIFIER (FOR NEEDS_REVIEW PYQs) ===
        if (path === "/api/ai/classify-pyq" && method === "POST") {
          const b = await request.json();
          const pyq = await db.prepare("SELECT * FROM pyq_questions WHERE id=? AND user_id=?").bind(b.pyqId, user.id).first();
          if (!pyq) return json({ error: "PYQ not found" }, 404);
          const subjs = (await db.prepare("SELECT id, name FROM subjects WHERE user_id=? ORDER BY sort_order").bind(user.id).all()).results || [];
          const { data, provider, keySlot } = await runAiJson(
            env,
            "Strict GATE 2027 EE syllabus classifier. Pick the single best matching subject, chapter, and topic from the provided syllabus list. Return JSON only.",
            "Subjects: " + subjs.map(s => s.name).join(", ") + "\nQuestion: " + pyq.question_text + '\nReturn JSON: {"subjectName":"exact name","concept":"short concept","difficulty":"easy|moderate|difficult|very_difficult","reason":"1 sentence"}',
            1024,
            { userId: user.id, feature: "classification" }
          );
          const matchS = subjs.find(s => s.name.toLowerCase() === String(data?.subjectName || "").toLowerCase()) || subjs.find(s => s.name.toLowerCase().includes(String(data?.subjectName || "").toLowerCase().split(" ")[0]));
          if (matchS) {
            await db.prepare("UPDATE pyq_questions SET subject_id=?, concept=?, difficulty=COALESCE(?,difficulty), review_status='verified', updated_at=datetime('now') WHERE id=? AND user_id=?").bind(matchS.id, String(data?.concept || pyq.concept || ""), ["easy","moderate","difficult","very_difficult"].includes(data?.difficulty) ? data.difficulty : null, pyq.id, user.id).run();
            await db.prepare("INSERT INTO verification_records (id,user_id,pyq_id,field_name,previous_value,new_value,verification_status,notes,verified_by) VALUES (?,?,?,'subject_id',?,?,?,?,'ai')").bind(crypto.randomUUID(), user.id, pyq.id, String(pyq.subject_id || ""), matchS.id, "ai_classified", String(data?.reason || "AI classification")).run();
          }
          return json({ ok: true, matchedSubject: matchS?.name || null, result: data, provider, keySlot });
        }
        
        if (path === "/api/admin/ui-asset" && method === "POST") {
          const ab = await request.json();
          if (!ab.b64 || !ab.version) return json({ error: "Missing b64/version" }, 400);
          await db.prepare("INSERT OR REPLACE INTO app_assets (key, content_b64, version, updated_at) VALUES ('ui_html_gz', ?, ?, datetime('now'))").bind(String(ab.b64), String(ab.version)).run();
          return json({ ok: true, version: ab.version, bytes: String(ab.b64).length });
        }
        const pyqRes = await handlePyqApi({ path, segs, method, url, request, db, env, user, json, runAiJson });
        if (pyqRes) return pyqRes;
        if (path === "/api/dashboard") {
          const { value: dashPayload, layer: dashLayer } = await cachedFetch(env, {
            domain: "dash", key: "u:" + user.id, ttlSec: 60, memTtlSec: 30,
            loader: async () => {
              const today = new Date().toISOString().slice(0,10);
              const [s,t,docCntR,a,tk,mk,ts,ejR,bmR,pAllR,mRealR,mAttR,mPerPyqR,mAttPyqR] = await Promise.all([
                bankRead(env, (bdb) => bdb.prepare("SELECT id,name,color_token,sort_order FROM subjects WHERE user_id=? ORDER BY sort_order").bind(user.id).all()),
                bankRead(env, (bdb) => bdb.prepare("SELECT id,subject_id,status FROM topics WHERE user_id=?").bind(user.id).all()),
                bankRead(env, (bdb) => bdb.prepare("SELECT COUNT(*) as c FROM uploaded_documents WHERE user_id=?").bind(user.id).first()),
                db.prepare("SELECT id,pyq_id,micro_question_id,subject_id,status,time_taken_seconds,target_time_seconds,attempt_number,hints_used FROM question_attempts WHERE user_id=? ORDER BY attempted_at DESC LIMIT 300").bind(user.id).all(),
                db.prepare("SELECT * FROM study_tasks WHERE user_id=? AND task_date=?").bind(user.id,today).all(),
                db.prepare("SELECT * FROM mistake_notebook WHERE user_id=? AND is_resolved=0 ORDER BY created_at DESC LIMIT 5").bind(user.id).all(),
                db.prepare("SELECT * FROM test_sessions WHERE user_id=? ORDER BY created_at DESC LIMIT 4").bind(user.id).all(),
                bankRead(env, (bdb) => bdb.prepare("SELECT * FROM extraction_jobs WHERE user_id=? ORDER BY exam_year DESC").bind(user.id).all()),
                db.prepare("SELECT COUNT(*) as c FROM question_bookmarks WHERE user_id=?").bind(user.id).first(),
                bankRead(env, (bdb) => bdb.prepare("SELECT id,question_code,subject_id,topic_id,exam_year,marks,micro_question_count,answer_verification_status,review_status,is_duplicate_flag,has_diagram,updated_at FROM pyq_questions WHERE user_id=?").bind(user.id).all()),
                bankRead(env, (bdb) => bdb.prepare("SELECT COUNT(*) as total, COUNT(DISTINCT pyq_id) as pyqs_with_micro FROM micro_questions WHERE user_id=? AND is_adaptive_remedial=0").bind(user.id).first()),
                db.prepare("SELECT COUNT(DISTINCT micro_question_id) as attempted, COUNT(DISTINCT CASE WHEN status='correct' THEN micro_question_id END) as correct FROM question_attempts WHERE user_id=? AND micro_question_id IS NOT NULL").bind(user.id).first(),
                bankRead(env, (bdb) => bdb.prepare("SELECT pyq_id, COUNT(*) as c FROM micro_questions WHERE user_id=? AND is_adaptive_remedial=0 GROUP BY pyq_id").bind(user.id).all()),
                db.prepare("SELECT pyq_id, COUNT(DISTINCT micro_question_id) as done_m, COUNT(DISTINCT CASE WHEN status='correct' THEN micro_question_id END) as ok_m, COUNT(DISTINCT CASE WHEN status IN ('correct','incorrect') THEN micro_question_id END) as ans_m FROM question_attempts WHERE user_id=? AND micro_question_id IS NOT NULL GROUP BY pyq_id").bind(user.id).all()
              ]);
              const subjList = s.results || [], subjNameMap = new Map(subjList.map(x => [x.id, x.name]));
              const pAll = pAllR.results || [], yC = {}, sC = {}, tC = {};
              let oK = 0, vC = 0, nR = 0, dC = 0, dgC = 0;
              for (const q of pAll) {
                yC[q.exam_year] = (yC[q.exam_year]||0)+1;
                if (q.subject_id) sC[q.subject_id] = (sC[q.subject_id]||0)+1;
                if (q.topic_id) tC[q.topic_id] = (tC[q.topic_id]||0)+1;
                if (q.answer_verification_status==="official_verified") oK++;
                if (q.review_status==="verified") vC++;
                if (q.review_status==="needs_review") nR++;
                if (q.is_duplicate_flag) dC++;
                if (q.has_diagram) dgC++;
              }
              const mCntMap = new Map((mPerPyqR.results || []).map(r => [r.pyq_id, +r.c || 0]));
              const mAttMap = new Map((mAttPyqR.results || []).map(r => [r.pyq_id, r]));
              const recentPaths = pAll.filter(q => (mCntMap.get(q.id)||0) > 0).sort((x,y) => String(y.updated_at||"").localeCompare(String(x.updated_at||""))).slice(0,8).map(q => {
                const tot = mCntMap.get(q.id)||0, ma = mAttMap.get(q.id)||{done_m:0,ok_m:0,ans_m:0};
                return { id:q.id, question_code:q.question_code, exam_year:q.exam_year, subject_name:subjNameMap.get(q.subject_id)||"EE", totalQuestions:tot, attempted:+ma.done_m||0, correct:+ma.ok_m||0, completionPct:tot?Math.round(((+ma.done_m||0)/tot)*100):0, accuracy:(+ma.ans_m||0)?Math.round(((+ma.ok_m||0)/(+ma.ans_m||1))*100):0 };
              });
              const doneIds = new Set((a.results||[]).filter(x=>x.pyq_id && x.status==="correct").map(x=>x.pyq_id));
              const realMicroTotal = +mRealR?.total || 0;
              const microStats = { totalGenerated:realMicroTotal, pyqsWithMicro:+mRealR?.pyqs_with_micro||0, attemptedUnique:+mAttR?.attempted||0, completedUnique:+mAttR?.correct||0, pendingUnique:Math.max(0,realMicroTotal-(+mAttR?.attempted||0)) };
              return { user, subjects:subjList, topics:t.results||[], documentsCount:+docCntR?.c||0, microCount:realMicroTotal, microStats, recentPaths, metrics:calcMetrics(a.results||[]), todayTasks:tk.results||[], recentMistakes:mk.results||[], recentTests:ts.results||[], extractionJobs:ejR.results||[], bankStats:{ totalPyqs:pAll.length, officialKeys:oK, missingKeys:pAll.length-oK, verifiedCount:vC, needsReview:nR, dupCount:dC, diagCount:dgC, completedPyqs:doneIds.size, pendingPyqs:pAll.length-doneIds.size, bookmarkedCount:bmR?.c||0, yearCounts:yC, subjectCounts:sC, topicCountMapped:Object.keys(tC).length }, syncedAt:new Date().toISOString() };
            }
          });
          return json(dashPayload, 200, { "X-Cache-Layer": dashLayer });
        }

        if (path === "/api/syllabus" && method === "GET") {
          const { value: sylData, layer: sLayer } = await cachedFetch(env, {
            domain: "syllabus", key: "u:" + user.id, ttlSec: 600, memTtlSec: 180,
            loader: async () => {
              const [s,c,t,p] = await bankRead(env, (bdb) => Promise.all([
                bdb.prepare("SELECT * FROM subjects WHERE user_id=? ORDER BY sort_order").bind(user.id).all(),
                bdb.prepare("SELECT * FROM chapters WHERE user_id=? ORDER BY sort_order").bind(user.id).all(),
                bdb.prepare("SELECT * FROM topics WHERE user_id=? ORDER BY sort_order").bind(user.id).all(),
                bdb.prepare("SELECT id,subject_id,chapter_id,topic_id,exam_year,marks,difficulty,question_type FROM pyq_questions WHERE user_id=?").bind(user.id).all()
              ]));
              return { subjects:s.results||[], chapters:c.results||[], topics:t.results||[], pyqs:p.results||[] };
            }
          });
          return json(sylData, 200, { "X-Cache-Layer": sLayer });
        }

        if (path === "/api/syllabus/import-official" && method === "POST") {
          let sc=0, cc=0, tc=0;
          for (let si=0; si<OFFICIAL_SYLLABUS.length; si++) {
            const s = OFFICIAL_SYLLABUS[si];
            const exS = await db.prepare("SELECT id FROM subjects WHERE user_id=? AND slug=?").bind(user.id,s.slug).first();
            const sid = exS?.id || crypto.randomUUID();
            if (!exS) await db.prepare("INSERT INTO subjects (id,user_id,section_number,name,slug,official_text,is_general_aptitude,color_token,sort_order) VALUES (?,?,?,?,?,?,?,?,?)").bind(sid,user.id,s.n,s.name,s.slug,s.text,s.ga,s.color,si).run();
            sc++;
            for (let ci=0; ci<s.chapters.length; ci++) {
              const ch = s.chapters[ci];
              const exC = await db.prepare("SELECT id FROM chapters WHERE user_id=? AND subject_id=? AND slug=?").bind(user.id,sid,ch.slug).first();
              const cid = exC?.id || crypto.randomUUID();
              if (!exC) await db.prepare("INSERT INTO chapters (id,user_id,subject_id,name,slug,sort_order) VALUES (?,?,?,?,?,?)").bind(cid,user.id,sid,ch.name,ch.slug,ci).run();
              cc++;
              const stmts = ch.topics.map((tn,ti)=>db.prepare("INSERT OR IGNORE INTO topics (id,user_id,subject_id,chapter_id,name,slug,sort_order) VALUES (?,?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,sid,cid,tn,slugify(tn),ti));
              if (stmts.length) await db.batch(stmts);
              tc += ch.topics.length;
            }
          }
          return json({ ok:true, subjectsCreated:sc, chaptersCreated:cc, topicsCreated:tc });
        }

        if (segs[0]==="api" && segs[1]==="syllabus" && segs[2]==="topics" && segs.length===4 && method==="PATCH") {
          const b = await request.json();
          await db.prepare("UPDATE topics SET status=? WHERE id=? AND user_id=?").bind(b.status, segs[3], user.id).run();
          if (env.DB_BANK) await env.DB_BANK.prepare("UPDATE topics SET status=? WHERE id=? AND user_id=?").bind(b.status, segs[3], user.id).run().catch(() => {});
          await bumpEpoch(env, ["syllabus", "dash"]);
          return json({ ok:true });
        }

        if (path === "/api/documents" && method === "GET") {
          const [d,e] = await Promise.all([
            db.prepare("SELECT * FROM uploaded_documents WHERE user_id=? ORDER BY created_at DESC").bind(user.id).all(),
            db.prepare("SELECT * FROM extracted_questions WHERE user_id=? AND review_status IN ('pending','unreadable') ORDER BY created_at DESC LIMIT 200").bind(user.id).all()
          ]);
          return json({ documents:d.results||[], extracted:e.results||[] });
        }

        if (path === "/api/documents/create" && method === "POST") {
          const b = await request.json();
          const id = crypto.randomUUID(), cat = String(b.category||"reference_materials");
          const yr = cat.startsWith("pyq_") ? parseInt(cat.slice(4), 10) : null;
          await db.prepare("INSERT INTO uploaded_documents (id,user_id,title,original_filename,category,exam_year,file_size_bytes,page_count,extracted_text_preview,processing_status) VALUES (?,?,?,?,?,?,?,?,?,?)")
            .bind(id,user.id,String(b.title||b.filename||"Document").replace(".pdf",""),String(b.filename||"file.pdf"),cat,yr,+b.fileSizeBytes||0,+b.pageCount||null,String(b.previewText||"").slice(0,1200),b.isLikelyScanned?"ocr_required":"pending").run();
          return json({ ok:true, id }, 201);
        }

        if (segs[0]==="api" && segs[1]==="documents" && segs.length===4 && segs[3]==="chunks" && method==="POST") {
          const b = await request.json();
          const stmts = (b.chunks||[]).map(ch=>db.prepare("INSERT INTO document_chunks (id,user_id,document_id,page_number,chunk_index,content) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,segs[2],+ch.pageNumber||1,+ch.chunkIndex||0,String(ch.content||"")));
          for (let i=0; i<stmts.length; i+=40) await db.batch(stmts.slice(i,i+40));
          await db.prepare("UPDATE uploaded_documents SET processing_status='completed', processed_at=datetime('now') WHERE id=? AND user_id=?").bind(segs[2],user.id).run();
          return json({ ok:true, stored:stmts.length });
        }

        if (segs[0]==="api" && segs[1]==="documents" && segs.length===4 && segs[3]==="extract-pyqs" && method==="POST") {
          const doc = await db.prepare("SELECT * FROM uploaded_documents WHERE id=? AND user_id=?").bind(segs[2],user.id).first();
          if (!doc) return json({ error:"Not found" }, 404);
          const b = await request.json();
          const txt = (b.pages||[]).map(p=>"--- PAGE "+p.pageNumber+" ---\n"+p.text).join("\n\n").slice(0,16000);
          const names = OFFICIAL_SYLLABUS.map(s=>s.name).join(", ");
          const { data: cands, provider } = await runAiJson(env, "Strict GATE EE question parser. Return JSON array.", "Extract every question (Year: "+(doc.exam_year||"?")+"). Subjects: "+names+".\n\nPAGES:\n"+txt);
          let ins = 0;
          for (const q of (Array.isArray(cands)?cands:[])) {
            if (!q?.questionText) continue;
            const conf = Math.max(0,Math.min(1,+(q.confidenceScore??0.6)));
            await db.prepare("INSERT INTO extracted_questions (id,user_id,document_id,exam_year,page_number,question_number,raw_text,question_text,options_json,question_type,marks,official_answer,suggested_subject,suggested_chapter,confidence_score,needs_manual_review,review_status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
              .bind(crypto.randomUUID(),user.id,doc.id,doc.exam_year,+q.pageNumber||1,q.questionNumber||"Q.?",q.questionText,q.questionText,JSON.stringify(q.options||[]),["MCQ","MSQ","NAT"].includes(q.questionType)?q.questionType:"MCQ",+q.marks===2?2:1,q.officialAnswer||null,q.suggestedSubject||null,q.suggestedChapter||null,conf,conf<0.65?1:0,conf<0.35?"unreadable":"pending").run();
            ins++;
          }
          await db.prepare("UPDATE uploaded_documents SET processing_status='review_needed', processed_at=datetime('now') WHERE id=?").bind(doc.id).run();
          return json({ ok:true, inserted:ins, provider });
        }

        if (segs[0]==="api" && segs[1]==="documents" && segs.length===3 && method==="DELETE") {
          await db.prepare("DELETE FROM uploaded_documents WHERE id=? AND user_id=?").bind(segs[2],user.id).run();
          return json({ ok:true });
        }

        if (segs[0]==="api" && segs[1]==="extracted" && segs.length===3 && method==="PATCH") {
          const b = await request.json();
          const row = await db.prepare("SELECT * FROM extracted_questions WHERE id=? AND user_id=?").bind(segs[2],user.id).first();
          if (!row) return json({ error:"Not found" }, 404);
          if (b.action === "reject") {
            await db.prepare("UPDATE extracted_questions SET review_status='rejected' WHERE id=? AND user_id=?").bind(segs[2],user.id).run();
            return json({ ok:true });
          }
          let sid = null;
          if (b.suggested_subject || row.suggested_subject) {
            const sr = await db.prepare("SELECT id FROM subjects WHERE user_id=? AND slug=?").bind(user.id,slugify(b.suggested_subject||row.suggested_subject)).first();
            sid = sr?.id || null;
          }
          const pyqId = crypto.randomUUID(), qt = b.question_type || row.question_type || "MCQ", mk = +(b.marks??row.marks??1)===2?2:1;
          await db.prepare("INSERT INTO pyq_questions (id,user_id,document_id,extracted_question_id,subject_id,exam_year,question_number,question_text,options_json,question_type,marks,negative_marks,official_answer,source_page,target_time_seconds) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
            .bind(pyqId,user.id,row.document_id,row.id,sid,row.exam_year||2026,row.question_number||"Q.?",row.question_text,row.options_json||"[]",qt,mk,qt==="MCQ"?(mk===2?0.67:0.33):0,row.official_answer||null,row.page_number,mk===2?210:120).run();
          await db.prepare("UPDATE extracted_questions SET review_status='approved' WHERE id=? AND user_id=?").bind(segs[2],user.id).run();
          return json({ ok:true, pyqId });
        }

        if (path === "/api/pyqs" && method === "GET") {
          const r = await db.prepare("SELECT p.*, s.name as subject_name FROM pyq_questions p LEFT JOIN subjects s ON s.id=p.subject_id WHERE p.user_id=? ORDER BY p.exam_year DESC, p.question_number ASC LIMIT 300").bind(user.id).all();
          return json({ pyqs:(r.results||[]).map(x=>({ ...x, options:JSON.parse(x.options_json||"[]") })) });
        }

        if (path === "/api/pyqs" && method === "POST") {
          const b = await request.json(), id = crypto.randomUUID(), qt=b.question_type||"MCQ", mk=+b.marks===2?2:1;
          await db.prepare("INSERT INTO pyq_questions (id,user_id,subject_id,exam_year,question_number,question_text,options_json,question_type,marks,negative_marks,difficulty,official_answer,detailed_solution,target_time_seconds) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
            .bind(id,user.id,b.subject_id||null,+b.exam_year||2026,b.question_number||"Q.1",b.question_text,JSON.stringify(b.options||[]),qt,mk,qt==="MCQ"?(mk===2?0.67:0.33):0,b.difficulty||"moderate",b.official_answer||null,b.detailed_solution||null,mk===2?210:120).run();
          return json({ ok:true, id }, 201);
        }

        if (segs[0]==="api" && segs[1]==="pyqs" && segs.length===4 && segs[3]==="generate-micro" && method==="POST") {
          const pyq = await db.prepare("SELECT p.*,s.name as subject_name FROM pyq_questions p LEFT JOIN subjects s ON s.id=p.subject_id WHERE p.id=? AND p.user_id=?").bind(segs[2],user.id).first();
          if (!pyq) return json({ error:"PYQ not found" }, 404);
          const { data: gen, provider } = await runAiJson(env, "Elite GATE EE professor teaching a BEGINNER. Decompose into AT LEAST 20 progressive micro-questions across Levels 1 to 5.", "Break down GATE "+pyq.exam_year+" "+pyq.question_number+":\n"+pyq.question_text+"\nReturn JSON: {\"detailedOriginalSolution\":\"...\",\"microQuestions\":[{\"levelNumber\":1,\"levelLabel\":\"Absolute Fundamentals\",\"questionStatement\":\"...\",\"questionType\":\"MCQ\",\"options\":[],\"difficulty\":\"easy\",\"detailedExplanation\":\"...\",\"relevantFormula\":\"...\",\"stepByStepSolution\":\"...\",\"oneShotExplanation\":\"...\",\"connectionPrevious\":\"...\",\"connectionNext\":\"...\",\"whyImportant\":\"...\",\"commonMistakes\":\"...\",\"hintText\":\"...\",\"finalAnswer\":\"...\",\"timeTargetSeconds\":45}]}", 8192);
          const list = Array.isArray(gen?.microQuestions) ? gen.microQuestions : [];
          if (!list.length) return json({ error:"AI returned empty path — please retry." }, 502);
          await db.prepare("DELETE FROM micro_questions WHERE user_id=? AND pyq_id=? AND is_adaptive_remedial=0").bind(user.id,pyq.id).run();
          for (let i=0;i<list.length;i++) {
            const m=list[i];
            await db.prepare("INSERT INTO micro_questions (id,user_id,pyq_id,subject_id,sequence_number,level_number,level_label,question_statement,question_type,options_json,difficulty,detailed_explanation,relevant_formula,step_by_step_solution,one_shot_explanation,connection_previous,connection_next,why_important,common_mistakes,hint_text,final_answer,time_target_seconds) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
              .bind(crypto.randomUUID(),user.id,pyq.id,pyq.subject_id,i+1,Math.min(5,Math.max(1,+m.levelNumber||1)),m.levelLabel||"Fundamentals",m.questionStatement||"",m.questionType||"MCQ",JSON.stringify(m.options||[]),m.difficulty||"easy",m.detailedExplanation||"",m.relevantFormula||"",m.stepByStepSolution||"",m.oneShotExplanation||"",m.connectionPrevious||"",m.connectionNext||"",m.whyImportant||"",m.commonMistakes||"",m.hintText||"",String(m.finalAnswer||""),Math.max(20,+m.timeTargetSeconds||60)).run();
          }
          await db.prepare("UPDATE pyq_questions SET micro_path_status='completed', micro_question_count=? WHERE id=?").bind(list.length,pyq.id).run();
          return json({ ok:true, count:list.length, provider });
        }

        if (segs[0]==="api" && segs[1]==="micro" && segs.length===3 && method==="GET") {
          const [ms,at] = await Promise.all([
            db.prepare("SELECT * FROM micro_questions WHERE user_id=? AND pyq_id=? AND is_adaptive_remedial=0 ORDER BY sequence_number").bind(user.id,segs[2]).all(),
            db.prepare("SELECT micro_question_id FROM question_attempts WHERE user_id=? AND pyq_id=? AND status='correct' AND micro_question_id IS NOT NULL").bind(user.id,segs[2]).all()
          ]);
          return json({ microQuestions:(ms.results||[]).map(x=>({...x,options:JSON.parse(x.options_json||"[]")})), solvedIds:(at.results||[]).map(x=>x.micro_question_id) });
        }

        if (path === "/api/analytics") {
          const [a,s,sn] = await Promise.all([
            db.prepare("SELECT * FROM question_attempts WHERE user_id=? ORDER BY attempted_at ASC LIMIT 1000").bind(user.id).all(),
            db.prepare("SELECT id,name FROM subjects WHERE user_id=? ORDER BY sort_order").bind(user.id).all(),
            db.prepare("SELECT * FROM performance_snapshots WHERE user_id=? ORDER BY snapshot_date ASC LIMIT 60").bind(user.id).all()
          ]);
          return json({ attempts:a.results||[], subjects:s.results||[], snapshots:sn.results||[] });
        }

        if (path === "/api/mistakes" && method === "GET") return json({ items:(await db.prepare("SELECT * FROM mistake_notebook WHERE user_id=? ORDER BY is_resolved ASC, created_at DESC").bind(user.id).all()).results||[] });
        if (segs[0]==="api" && segs[1]==="mistakes" && segs.length===3 && method==="PATCH") {
          const mb = await request.json();
          await db.prepare("UPDATE mistake_notebook SET category=COALESCE(?,category), notes=COALESCE(?,notes), is_resolved=COALESCE(?,is_resolved) WHERE id=? AND user_id=?").bind(mb.category??null, mb.notes??null, mb.is_resolved!==undefined?(mb.is_resolved?1:0):null, segs[2], user.id).run();
          return json({ ok:true });
        }
        if (path === "/api/revision") return json({ items:(await db.prepare("SELECT * FROM revision_items WHERE user_id=? ORDER BY next_review_date ASC").bind(user.id).all()).results||[] });
        if (segs[0]==="api" && segs[1]==="revision" && segs.length===4 && segs[3]==="grade" && method==="POST") {
          const { quality } = await request.json();
          const it = await db.prepare("SELECT * FROM revision_items WHERE id=? AND user_id=?").bind(segs[2],user.id).first();
          if (!it) return json({ error:"Not found" }, 404);
          const nx = sm2(quality, it.repetitions, it.interval_days, it.ease_factor);
          await db.prepare("UPDATE revision_items SET repetitions=?,interval_days=?,ease_factor=?,next_review_date=?,last_reviewed_at=datetime('now') WHERE id=?").bind(nx.repetitions,nx.intervalDays,nx.easeFactor,nx.nextReviewDate,it.id).run();
          return json({ ok:true, next:nx });
        }

        if (path === "/api/formulas" && method === "GET") {
          const [f,s] = await Promise.all([
            db.prepare("SELECT r.*,s.name as subject_name FROM revision_items r LEFT JOIN subjects s ON s.id=r.subject_id WHERE r.user_id=? AND r.item_type='formula' ORDER BY r.created_at DESC").bind(user.id).all(),
            db.prepare("SELECT id,name FROM subjects WHERE user_id=? ORDER BY sort_order").bind(user.id).all()
          ]);
          return json({ formulas:f.results||[], subjects:s.results||[] });
        }
        if (path === "/api/formulas" && method === "POST") {
          const b = await request.json(), id = crypto.randomUUID(), td = new Date().toISOString().slice(0,10);
          await db.prepare("INSERT INTO revision_items (id,user_id,item_type,subject_id,title,formula_latex,next_review_date) VALUES (?,?,'formula',?,?,?,?)").bind(id,user.id,b.subject_id||null,b.title,b.formula_latex,td).run();
          return json({ ok:true, id }, 201);
        }

        if (path === "/api/planner" && method === "GET") {
          const plan = await db.prepare("SELECT * FROM study_plans WHERE user_id=? AND is_active=1 ORDER BY created_at DESC LIMIT 1").bind(user.id).first();
          const tasks = plan ? (await db.prepare("SELECT * FROM study_tasks WHERE study_plan_id=? AND user_id=? ORDER BY task_date").bind(plan.id,user.id).all()).results||[] : [];
          return json({ plan, tasks });
        }
        if (path === "/api/planner/generate" && method === "POST") {
          const b = await request.json().catch(()=>({})), hrs = Math.max(1,Math.min(14,+b.dailyHours||6));
          const [s,ch] = await Promise.all([
            db.prepare("SELECT id,name FROM subjects WHERE user_id=? ORDER BY sort_order").bind(user.id).all(),
            db.prepare("SELECT id,subject_id,name,status FROM chapters WHERE user_id=?").bind(user.id).all()
          ]);
          if (!s.results?.length) return json({ error:"Import syllabus first." }, 400);
          const pid = crypto.randomUUID(), td = new Date().toISOString().slice(0,10);
          const rem = Math.max(1,Math.ceil((new Date("2027-01-31T23:59:59+05:30").getTime()-Date.now())/86400000));
          const pool = (ch.results||[]).filter(x=>x.status!=="completed");
          await db.prepare("UPDATE study_plans SET is_active=0 WHERE user_id=?").bind(user.id).run();
          await db.prepare("INSERT INTO study_plans (id,user_id,title,start_date,end_date,daily_hours,is_active) VALUES (?,?,?,?,'2027-01-31',?,1)").bind(pid,user.id,"GATE 2027 EE Plan ("+rem+" days left)",td,hrs).run();
          const stmts = [];
          for (let d=0; d<Math.min(14,rem); d++) {
            const dt = new Date(Date.now()+d*86400000).toISOString().slice(0,10), item = pool[d%Math.max(1,pool.length)];
            if (item) {
              stmts.push(db.prepare("INSERT INTO study_tasks (id,user_id,study_plan_id,subject_id,task_date,title,task_type,duration_minutes,priority) VALUES (?,?,?,?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,pid,item.subject_id,dt,"Learn: "+item.name,"concept",Math.round(hrs*24),"high"));
              stmts.push(db.prepare("INSERT INTO study_tasks (id,user_id,study_plan_id,subject_id,task_date,title,task_type,duration_minutes,priority) VALUES (?,?,?,?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,pid,item.subject_id,dt,"Practice micro-Qs & PYQs","micro_practice",Math.round(hrs*21),"high"));
            }
            stmts.push(db.prepare("INSERT INTO study_tasks (id,user_id,study_plan_id,task_date,title,task_type,duration_minutes,priority) VALUES (?,?,?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,pid,dt,d%7===6?"Weekly Mock & Review":"SM-2 Revision & Formulas",d%7===6?"mock_test":"revision",Math.round(hrs*15),"high"));
          }
          await db.batch(stmts);
          return json({ ok:true, planId:pid, tasksCreated:stmts.length });
        }
        if (segs[0]==="api" && segs[1]==="planner" && segs[2]==="tasks" && segs.length===4 && method==="PATCH") {
          const { status } = await request.json();
          await db.prepare("UPDATE study_tasks SET status=? WHERE id=? AND user_id=?").bind(status,segs[3],user.id).run();
          return json({ ok:true });
        }

        if (path === "/api/tests/create" && method === "POST") {
          const r = await db.prepare("SELECT id,marks FROM pyq_questions WHERE user_id=? LIMIT 65").bind(user.id).all();
          if (!r.results?.length) return json({ error:"No verified PYQs found yet. Upload or add PYQs first." }, 400);
          const sid = crypto.randomUUID(), tm = r.results.reduce((s,q)=>s+(+q.marks||1),0);
          await db.prepare("INSERT INTO test_sessions (id,user_id,title,test_type,total_questions,duration_seconds,total_marks) VALUES (?,?,'GATE EE Test','mixed',?,2700,?)").bind(sid,user.id,r.results.length,tm).run();
          return json({ ok:true, sessionId:sid }, 201);
        }

        if (path === "/api/tutor" && method === "POST") {
          const { message, mode="beginner", length="short", conversationId=null, pyqId=null } = await request.json();
          const q = String(message || "").trim();
          if (!q) return json({ error: "Empty question" }, 400);
          const lenKey = ["short","standard","detailed"].includes(length) ? length : "short";
          const lenMap = { short: { maxTok: 320, rule: "Reply in 2-5 tight lines or bullets." }, standard: { maxTok: 600, rule: "Reply concisely with only essential steps/formula." }, detailed: { maxTok: 1000, rule: "Include full derivation & worked steps, no filler." } };
          const lc = lenMap[lenKey];

          // Resolve or auto-create persistent conversation thread
          let convId = conversationId || null;
          let histLines = "";
          let existingCount = 0;
          let convTitle = q.slice(0, 60);
          if (convId) {
            const hm = await chatMessages(env, user.id, convId, 6).catch(() => ({ rows: [] }));
            const rows = hm.rows || [];
            existingCount = rows.length;
            if (rows.length) {
              const tail = rows.slice(-4).map(m => (m.role === "user" ? "U:" : "A:") + String(m.content || "").slice(0, 110));
              histLines = tail.join("\n").slice(0, 450);
              const firstU = rows.find(m => m.role === "user");
              if (firstU) convTitle = String(firstU.content || convTitle).slice(0, 60);
            }
          } else {
            convId = crypto.randomUUID();
          }

          const kws = q.replace(/[^a-zA-Z0-9\s]/g, " ").split(/\s+/).filter(x => x.length > 3).slice(0, 4);
          let chunks = [];
          if (kws.length >= 1 && q.length >= 10) {
            const likes = kws.map(() => "c.content LIKE ?").join(" OR ");
            const r = await bankRead(env, (bdb) => bdb.prepare("SELECT c.page_number, substr(c.content,1,240) as content, d.title as doc_title FROM document_chunks c JOIN uploaded_documents d ON d.id=c.document_id WHERE c.user_id=? AND (" + likes + ") LIMIT 2").bind(user.id, ...kws.map(k => "%" + k + "%")).all()).catch(() => ({ results: [] }));
            chunks = (r.results || []).map(x => ({ documentTitle: x.doc_title, pageNumber: x.page_number, content: x.content }));
          }
          const ctxParts = [];
          if (histLines) ctxParts.push("PREV:\n" + histLines);
          if (chunks.length) ctxParts.push("REF:\n" + chunks.map((c, i) => "[" + (i+1) + " p." + c.pageNumber + "] " + c.content).join("\n"));
          const mp = mode === "beginner" ? "Simple intuition first." : mode === "conceptual" ? "Physical meaning + core eq." : "GATE shortcut + trap.";
          const sys = "GATE EE tutor. " + mp + " " + lc.rule + " Rules: Answer ONLY what is asked. No greetings, intros, conclusions, restated question, or filler. Use $...$ LaTeX.";
          const prompt = ctxParts.length ? (ctxParts.join("\n") + "\nQ: " + q) : q;
          const { text, provider, keySlot } = await runAiText(env, sys, prompt, lc.maxTok, { userId: user.id, feature: "tutor" });
          const cleanAns = String(text || "").trim();

          // Save BOTH messages + conversation metadata to Supabase Postgres (auto-failover to D1!)
          const nowIso = new Date().toISOString();
          const laterIso = new Date(Date.now() + 5).toISOString();
          const convObj = { id: convId, user_id: user.id, title: convTitle, mode, length_mode: lenKey, pyq_id: pyqId || null, message_count: existingCount + 2, created_at: nowIso, updated_at: laterIso };
          const userMsgObj = { id: crypto.randomUUID(), user_id: user.id, conversation_id: convId, role: "user", content: q, citations_json: "[]", mode, length_mode: lenKey, provider: null, created_at: nowIso };
          const aiMsgObj = { id: crypto.randomUUID(), user_id: user.id, conversation_id: convId, role: "assistant", content: cleanAns, citations_json: JSON.stringify(chunks.map(c => ({ documentTitle: c.documentTitle, pageNumber: c.pageNumber }))), mode, length_mode: lenKey, provider: keySlot || provider || "ai", created_at: laterIso };
          const saved = await chatAppendPair(env, convObj, userMsgObj, aiMsgObj).catch(() => ({ backend: "none" }));

          return json({ ok: true, conversationId: convId, title: convTitle, savedBackend: saved.backend, answer: cleanAns, mode, length: lenKey, maxTokens: lc.maxTok, citations: chunks.map(c => ({ documentTitle: c.documentTitle, pageNumber: c.pageNumber })), missingContextNotice: chunks.length === 0, provider, keySlot });
        }

        return json({ error:"API route not found" }, 404);
      }

      if (path === "/demo-client.js") {
        return new Response(DEMO_CLIENT_JS, { headers: { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "no-cache, max-age=0, must-revalidate" } });
      }

      const html = await renderApp(db);
      return new Response(html, { headers: { "Content-Type":"text/html; charset=utf-8", "Cache-Control":"no-store" } });
    } catch (err) {
      console.log(JSON.stringify({ type:"worker_error", path, message: err?.message || String(err) }));
      return json({ error: err?.message || "Internal server error" }, 500);
    }
  },
  async scheduled(event, env, ctx) { ctx.waitUntil(runOneMinuteSync(env).catch(() => {})); }
};
