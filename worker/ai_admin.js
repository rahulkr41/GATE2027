import { cachedFetch, bumpEpoch, logsRead } from "./backends.js";

function maskApiKey(k) {
  const s = String(k || "").trim();
  if (s.length <= 10) return "****";
  return s.slice(0, 6) + "..." + s.slice(-4);
}

async function importAesKey(env) {
  const b64 = env.CONFIG_ENC_KEY;
  if (!b64) throw new Error("CONFIG_ENC_KEY secret not configured");
  const bin = atob(b64);
  const raw = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) raw[i] = bin.charCodeAt(i);
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function encryptApiKey(env, plain) {
  const key = await importAesKey(env);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(String(plain))));
  const combined = new Uint8Array(iv.length + ct.length);
  combined.set(iv, 0);
  combined.set(ct, iv.length);
  let bin = "";
  for (let i = 0; i < combined.length; i++) bin += String.fromCharCode(combined[i]);
  return btoa(bin);
}

export async function decryptApiKey(env, encB64) {
  const key = await importAesKey(env);
  const bin = atob(String(encB64));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const iv = bytes.slice(0, 12);
  const ct = bytes.slice(12);
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ct);
  return new TextDecoder().decode(pt);
}

export async function getCustomAiEntries(db, env) {
  if (!db || !env.CONFIG_ENC_KEY) return [];
  const rows = (await db.prepare("SELECT * FROM ai_provider_configs WHERE is_enabled=1 ORDER BY priority ASC, created_at ASC").all().catch(() => ({ results: [] }))).results || [];
  const out = [];
  for (const r of rows) {
    try {
      const apiKey = await decryptApiKey(env, r.api_key_enc);
      out.push({ id: r.id, slot: "custom-" + r.id.slice(0, 6), label: r.label, provider: r.provider, model: r.model, baseUrl: r.base_url || "", apiKey });
    } catch {}
  }
  return out;
}

async function pingCustomProvider(provider, model, baseUrl, apiKey) {
  const t0 = Date.now();
  if (provider === "google") {
    const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent?key=" + encodeURIComponent(apiKey), {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "Reply OK" }] }], generationConfig: { maxOutputTokens: 16 } })
    });
    if (!r.ok) throw new Error("Google HTTP " + r.status);
    return { ok: true, latencyMs: Date.now() - t0 };
  }
  const ep = provider === "nvidia"
    ? "https://integrate.api.nvidia.com/v1/chat/completions"
    : String(baseUrl || "").replace(/\/+$/, "") + (String(baseUrl || "").endsWith("/chat/completions") ? "" : "/chat/completions");
  if (!ep.startsWith("https://")) throw new Error("Base URL must start with https://");
  const r = await fetch(ep, {
    method: "POST",
    headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({ model, messages: [{ role: "user", content: "Reply OK" }], max_tokens: 16, temperature: 0 })
  });
  if (!r.ok) throw new Error("Provider HTTP " + r.status);
  return { ok: true, latencyMs: Date.now() - t0 };
}

export async function handleAiAdmin({ path, segs, method, request, db, env, user, json, getGoogleKeyPool }) {
  // === ENHANCED /api/ai/status ===
  if (path === "/api/ai/status" && method === "GET") {
    const force = new URL(request.url).searchParams.get("force") === "1";
    const { value: statusPayload, layer: aiLayer } = await cachedFetch(env, {
      domain: "ai", key: "status:" + user.id + (force ? (":" + Date.now()) : ""), ttlSec: 90, memTtlSec: 60,
      loader: async () => {
    const gPool = getGoogleKeyPool(env);
    const [totR, byProvR, bySlotR, byModelR, byFeatR, dailyR, recentR, budgetsR, cfgR, cfErrR] = await Promise.all([
      logsRead(env, (ldb) => ldb.prepare("SELECT COUNT(*) as total, SUM(CASE WHEN status='ok' THEN 1 ELSE 0 END) as ok, SUM(CASE WHEN status='rate_limited' THEN 1 ELSE 0 END) as rl, SUM(CASE WHEN status='error' THEN 1 ELSE 0 END) as err, ROUND(AVG(CASE WHEN status='ok' THEN latency_ms END)) as avg_ms, COALESCE(SUM(prompt_tokens),0) as prompt_tokens, COALESCE(SUM(completion_tokens),0) as completion_tokens, COALESCE(SUM(total_tokens),0) as total_tokens FROM ai_usage_logs").first()),
      logsRead(env, (ldb) => ldb.prepare("SELECT provider, COUNT(*) as total, SUM(CASE WHEN status='ok' THEN 1 ELSE 0 END) as ok, SUM(CASE WHEN status='rate_limited' THEN 1 ELSE 0 END) as rl, ROUND(AVG(CASE WHEN status='ok' THEN latency_ms END)) as avg_ms, COALESCE(SUM(prompt_tokens),0) as prompt_tokens, COALESCE(SUM(completion_tokens),0) as completion_tokens, COALESCE(SUM(total_tokens),0) as total_tokens FROM ai_usage_logs GROUP BY provider").all()),
      logsRead(env, (ldb) => ldb.prepare("SELECT key_slot, provider, COUNT(*) as total, SUM(CASE WHEN status='ok' THEN 1 ELSE 0 END) as ok, SUM(CASE WHEN status='rate_limited' THEN 1 ELSE 0 END) as rl, ROUND(AVG(CASE WHEN status='ok' THEN latency_ms END)) as avg_ms, COALESCE(SUM(prompt_tokens),0) as prompt_tokens, COALESCE(SUM(completion_tokens),0) as completion_tokens, COALESCE(SUM(total_tokens),0) as total_tokens FROM ai_usage_logs GROUP BY key_slot, provider ORDER BY key_slot").all()),
      logsRead(env, (ldb) => ldb.prepare("SELECT provider, model, COUNT(*) as total, SUM(CASE WHEN status='ok' THEN 1 ELSE 0 END) as ok, SUM(CASE WHEN status='rate_limited' THEN 1 ELSE 0 END) as rl, SUM(CASE WHEN status='error' THEN 1 ELSE 0 END) as err, ROUND(AVG(CASE WHEN status='ok' THEN latency_ms END)) as avg_ms, COALESCE(SUM(prompt_tokens),0) as prompt_tokens, COALESCE(SUM(completion_tokens),0) as completion_tokens, COALESCE(SUM(total_tokens),0) as total_tokens, MAX(created_at) as last_used_at, SUM(CASE WHEN error_summary LIKE '%4006%' OR error_summary LIKE '%quota%' OR error_summary LIKE '%daily free%' THEN 1 ELSE 0 END) as quota_err_hits FROM ai_usage_logs GROUP BY provider, model ORDER BY total_tokens DESC").all()),
      logsRead(env, (ldb) => ldb.prepare("SELECT feature, COUNT(*) as total, SUM(CASE WHEN status='ok' THEN 1 ELSE 0 END) as ok, COALESCE(SUM(total_tokens),0) as total_tokens FROM ai_usage_logs GROUP BY feature ORDER BY total_tokens DESC").all()),
      logsRead(env, (ldb) => ldb.prepare("SELECT substr(created_at,1,10) as day, COUNT(*) as calls, COALESCE(SUM(prompt_tokens),0) as prompt_tokens, COALESCE(SUM(completion_tokens),0) as completion_tokens, COALESCE(SUM(total_tokens),0) as total_tokens FROM ai_usage_logs GROUP BY day ORDER BY day ASC LIMIT 30").all()),
      logsRead(env, (ldb) => ldb.prepare("SELECT feature, provider, key_slot, model, status, latency_ms, COALESCE(total_tokens,0) as total_tokens, error_summary, created_at FROM ai_usage_logs ORDER BY created_at DESC LIMIT 20").all()),
      db.prepare("SELECT provider, model, allocated_quota_tokens FROM ai_model_budgets WHERE user_id=?").bind(user.id).all().catch(() => ({ results: [] })),
      db.prepare("SELECT id, label, provider, model, base_url, key_masked, allocated_quota_tokens, is_enabled, priority, last_status, last_error, last_tested_at, created_at FROM ai_provider_configs WHERE user_id=? ORDER BY priority ASC, created_at DESC").bind(user.id).all().catch(() => ({ results: [] })),
      logsRead(env, (ldb) => ldb.prepare("SELECT COUNT(*) as c FROM ai_usage_logs WHERE provider='cloudflare-ai' AND (error_summary LIKE '%4006%' OR error_summary LIKE '%daily free%') AND substr(created_at,1,10)=date('now')").first().catch(() => ({ c: 0 })))
    ]);

    const budgetMap = new Map();
    for (const b of (budgetsR.results || [])) budgetMap.set(b.provider + "::" + b.model, b.allocated_quota_tokens ? +b.allocated_quota_tokens : null);
    for (const c of (cfgR.results || [])) {
      if (c.allocated_quota_tokens) budgetMap.set(c.provider + "::" + c.model, +c.allocated_quota_tokens);
    }

    // Ensure all connected built-in + custom models appear even if 0 calls yet
    const modelMap = new Map();
    const seedModel = (provider, model, role, activeKeys) => {
      const k = provider + "::" + model;
      if (!modelMap.has(k)) {
        modelMap.set(k, {
          provider, model, role, activeKeys,
          total: 0, ok: 0, rl: 0, err: 0, avg_ms: 0,
          prompt_tokens: 0, completion_tokens: 0, total_tokens: 0,
          last_used_at: null, quota_err_hits: 0, supportsQuotaApi: false
        });
      }
    };
    seedModel("google", env.GEMINI_MODEL || "gemini-3.5-flash-lite", "Primary (Round-Robin)", gPool.length);
    seedModel("nvidia", env.NVIDIA_MODEL || "nvidia/nemotron-3.5-lightning-30b-a3b", "Fallback 1", env.NVIDIA_API_KEY ? 1 : 0);
    seedModel("cloudflare-ai", "@cf/meta/llama-3.3-70b-instruct-fp8-fast", "Fallback 2 (Native)", env.AI ? 1 : 0);
    for (const c of (cfgR.results || [])) {
      if (c.is_enabled) seedModel(c.provider, c.model, "Custom (" + c.label + ")", 1);
    }
    for (const row of (byModelR.results || [])) {
      const k = row.provider + "::" + row.model;
      const base = modelMap.get(k) || { provider: row.provider, model: row.model, role: "Historical", activeKeys: 0, supportsQuotaApi: false };
      modelMap.set(k, { ...base, ...row });
    }

    let combinedBudget = 0, combinedBudgetUsed = 0, hasAnyBudget = false;
    const models = [...modelMap.values()].map(m => {
      const k = m.provider + "::" + m.model;
      const alloc = budgetMap.get(k) || null;
      const used = +m.total_tokens || 0;
      const remaining = alloc ? Math.max(0, alloc - used) : null;
      const usagePct = alloc ? Math.min(100, +((used / alloc) * 100).toFixed(1)) : null;
      if (alloc) { hasAnyBudget = true; combinedBudget += alloc; combinedBudgetUsed += used; }
      const providerExhausted = (m.provider === "cloudflare-ai" && (+cfErrR?.c || 0) > 0);
      let warningLevel = "ok";
      let warningMessage = null;
      if (providerExhausted) { warningLevel = "exhausted"; warningMessage = "Daily free neuron quota exhausted today (HTTP 4006)."; }
      else if (alloc && used >= alloc) { warningLevel = "exhausted"; warningMessage = "User-defined token budget exhausted (100%)."; }
      else if (alloc && usagePct >= 80) { warningLevel = "warning"; warningMessage = "Approaching user-defined token budget (" + usagePct + "% used)."; }
      else if ((+m.rl || 0) > 0) { warningLevel = "warning"; warningMessage = m.rl + " rate-limit (429) hit(s) recorded — auto-failover active."; }
      return {
        ...m,
        allocatedQuotaTokens: alloc,
        quotaSource: alloc ? "user_budget" : "unavailable",
        remainingQuotaTokens: remaining,
        usagePct,
        warningLevel,
        warningMessage
      };
    });

    const overallBudgetSummary = hasAnyBudget
      ? {
          allocatedQuotaTokens: combinedBudget,
          usedTokens: combinedBudgetUsed,
          remainingQuotaTokens: Math.max(0, combinedBudget - combinedBudgetUsed),
          usagePct: Math.min(100, +((combinedBudgetUsed / combinedBudget) * 100).toFixed(1)),
          source: "user_budget"
        }
      : null;

    const customEnabled = (cfgR.results || []).filter(c => c.is_enabled).length;
    return {
      providers: [
        { id: "google", name: "Google Gemini Pool", configured: gPool.length > 0, activeKeys: gPool.length, model: env.GEMINI_MODEL || "gemini-3.5-flash-lite", role: "Primary (Round-Robin)", supportsQuotaApi: false, quotaNote: "Google Gemini API keys do not expose a remaining-quota REST endpoint. View live quota in Google AI Studio / Cloud Console." },
        { id: "nvidia", name: "NVIDIA NIM", configured: Boolean(env.NVIDIA_API_KEY), activeKeys: env.NVIDIA_API_KEY ? 1 : 0, model: env.NVIDIA_MODEL || "nvidia/nemotron-3.5-lightning-30b-a3b", role: "Fallback 1 (1 dup skipped)", supportsQuotaApi: false, quotaNote: "NVIDIA NIM API keys do not expose a remaining-credit REST endpoint. View credits at build.nvidia.com." },
        { id: "cloudflare-ai", name: "Cloudflare Workers AI", configured: Boolean(env.AI), activeKeys: env.AI ? 1 : 0, model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", role: (+cfErrR?.c || 0) > 0 ? "Daily Limit Exhausted Today" : "Fallback 2 (Native)", supportsQuotaApi: false, exhaustedToday: (+cfErrR?.c || 0) > 0, quotaNote: "Remaining daily neuron quota is visible only in the Cloudflare Dashboard (Workers AI → Usage)." },
        ...(customEnabled ? [{ id: "custom", name: "Custom Configured Keys", configured: true, activeKeys: customEnabled, model: "Multiple", role: "Active Extension Pool", supportsQuotaApi: false, quotaNote: "Added via Settings (AES-256-GCM encrypted at rest)." }] : [])
      ],
      totals: totR || { total: 0, ok: 0, rl: 0, err: 0, avg_ms: 0, prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
      overallBudgetSummary,
      models,
      byProvider: byProvR.results || [],
      byKeySlot: bySlotR.results || [],
      byFeature: byFeatR.results || [],
      dailyTokens: dailyR.results || [],
      recentLogs: recentR.results || [],
      configs: cfgR.results || []
    };
      }
    });
    return json(statusPayload, 200, { "X-Cache-Layer": aiLayer });
  }

  // === SAVE OPTIONAL USER-DEFINED BUDGET FOR ANY MODEL ===
  if (path === "/api/ai/budgets" && method === "PUT") {
    const b = await request.json();
    const prov = String(b.provider || "").trim();
    const model = String(b.model || "").trim();
    if (!prov || !model) return json({ error: "Missing provider or model" }, 400);
    const alloc = b.allocatedQuotaTokens === "" || b.allocatedQuotaTokens === null || b.allocatedQuotaTokens === undefined
      ? null
      : Math.max(1000, parseInt(b.allocatedQuotaTokens, 10) || 0);
    await db.prepare("INSERT INTO ai_model_budgets (id,user_id,provider,model,allocated_quota_tokens,updated_at) VALUES (?,?,?,?,?,datetime('now')) ON CONFLICT(user_id,provider,model) DO UPDATE SET allocated_quota_tokens=excluded.allocated_quota_tokens, updated_at=datetime('now')")
      .bind(crypto.randomUUID(), user.id, prov, model, alloc).run();
    await bumpEpoch(env, ["ai"]);
    return json({ ok: true, provider: prov, model, allocatedQuotaTokens: alloc });
  }

  // === CUSTOM AI PROVIDER CONFIG CRUD (AES-256-GCM ENCRYPTED) ===
  if (path === "/api/ai/configs" && method === "GET") {
    const rows = (await db.prepare("SELECT id,label,provider,model,base_url,key_masked,allocated_quota_tokens,is_enabled,priority,last_status,last_error,last_tested_at,created_at FROM ai_provider_configs WHERE user_id=? ORDER BY priority ASC, created_at DESC").bind(user.id).all()).results || [];
    return json({ configs: rows });
  }

  if (path === "/api/ai/configs" && method === "POST") {
    const b = await request.json();
    const label = String(b.label || "").trim();
    const provider = String(b.provider || "").trim();
    const model = String(b.model || "").trim();
    const baseUrl = String(b.baseUrl || "").trim();
    const apiKey = String(b.apiKey || "").trim();
    if (!label || !provider || !model || !apiKey) return json({ error: "Label, provider, model, and API key are required." }, 400);
    if (!["google", "nvidia", "openai_compatible"].includes(provider)) return json({ error: "Unsupported provider. Use google, nvidia, or openai_compatible." }, 400);
    if (provider === "openai_compatible" && !baseUrl.startsWith("https://")) return json({ error: "HTTPS Base URL is required for OpenAI-compatible providers (e.g. https://api.openai.com/v1)." }, 400);

    const enc = await encryptApiKey(env, apiKey);
    const masked = maskApiKey(apiKey);
    const id = crypto.randomUUID();
    const alloc = b.allocatedQuotaTokens ? Math.max(1000, parseInt(b.allocatedQuotaTokens, 10) || 0) : null;
    let lastStatus = "untested", lastError = null;
    if (b.testNow !== false) {
      try {
        await pingCustomProvider(provider, model, baseUrl, apiKey);
        lastStatus = "ok";
      } catch (e) {
        lastStatus = "error";
        lastError = String(e.message || e).slice(0, 160);
      }
    }
    await db.prepare("INSERT INTO ai_provider_configs (id,user_id,label,provider,model,base_url,api_key_enc,key_masked,allocated_quota_tokens,is_enabled,priority,last_status,last_error,last_tested_at) VALUES (?,?,?,?,?,?,?,?,?,1,?,?,?,datetime('now'))")
      .bind(id, user.id, label, provider, model, baseUrl || null, enc, masked, alloc, Math.max(1, +b.priority || 10), lastStatus, lastError).run();
    return json({ ok: true, id, keyMasked: masked, lastStatus, lastError }, 201);
  }

  if (segs[0] === "api" && segs[1] === "ai" && segs[2] === "configs" && segs.length === 4) {
    const cid = segs[3];
    if (method === "PATCH") {
      const b = await request.json();
      await db.prepare("UPDATE ai_provider_configs SET label=COALESCE(?,label), model=COALESCE(?,model), allocated_quota_tokens=CASE WHEN ? THEN ? ELSE allocated_quota_tokens END, is_enabled=COALESCE(?,is_enabled), updated_at=datetime('now') WHERE id=? AND user_id=?")
        .bind(b.label ?? null, b.model ?? null, b.allocatedQuotaTokens !== undefined ? 1 : 0, b.allocatedQuotaTokens ? parseInt(b.allocatedQuotaTokens, 10) : null, b.is_enabled !== undefined ? (b.is_enabled ? 1 : 0) : null, cid, user.id).run();
      return json({ ok: true });
    }
    if (method === "DELETE") {
      await db.prepare("DELETE FROM ai_provider_configs WHERE id=? AND user_id=?").bind(cid, user.id).run();
      return json({ ok: true });
    }
  }

  if (segs[0] === "api" && segs[1] === "ai" && segs[2] === "configs" && segs.length === 5 && segs[4] === "test" && method === "POST") {
    const row = await db.prepare("SELECT * FROM ai_provider_configs WHERE id=? AND user_id=?").bind(segs[3], user.id).first();
    if (!row) return json({ error: "Config not found" }, 404);
    try {
      const apiKey = await decryptApiKey(env, row.api_key_enc);
      const res = await pingCustomProvider(row.provider, row.model, row.base_url || "", apiKey);
      await db.prepare("UPDATE ai_provider_configs SET last_status='ok', last_error=NULL, last_tested_at=datetime('now') WHERE id=?").bind(row.id).run();
      return json({ ok: true, latencyMs: res.latencyMs });
    } catch (e) {
      const msg = String(e.message || e).slice(0, 160);
      await db.prepare("UPDATE ai_provider_configs SET last_status='error', last_error=?, last_tested_at=datetime('now') WHERE id=?").bind(msg, row.id).run();
      return json({ ok: false, error: msg }, 502);
    }
  }

  return null;
}
