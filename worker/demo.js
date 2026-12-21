// Stateless, zero-DB, HMAC-signed 5-minute Visitor Demo session.
// Does NOT read/write D1, KV, Supabase, or AI APIs, and NEVER grants access to private /api/* routes.

const VISITOR_COOKIE = "gate2027_visitor";
export const DEMO_TTL_MS = 5 * 60 * 1000; // strict 5 minutes (300s)

const enc = new TextEncoder();

function toHex(buf) {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEq(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function hmacKey(env) {
  const secret = String(env.CONFIG_ENC_KEY || env.GATE_BRIDGE_SECRET || env.ACCESS_KEY || "gate2027-visitor-demo-ephemeral");
  return crypto.subtle.importKey("raw", enc.encode("vdemo:" + secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}

async function signExpiry(expMs, sid, env) {
  const key = await hmacKey(env);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(expMs + "." + sid));
  return expMs + "." + sid + "." + toHex(sig);
}

async function verifyVisitorCookie(req, env) {
  const hdr = req.headers.get("Cookie") || "";
  let raw = "";
  for (const part of hdr.split(";")) {
    const t = part.trim();
    if (t.startsWith(VISITOR_COOKIE + "=")) { raw = t.slice(VISITOR_COOKIE.length + 1); break; }
  }
  if (!raw) return { found: false, valid: false, expired: false };
  const parts = raw.split(".");
  if (parts.length !== 3) return { found: true, valid: false, expired: true };
  const expMs = parseInt(parts[0], 10);
  const sid = parts[1];
  const providedSig = parts[2];
  if (!Number.isFinite(expMs) || !/^[a-f0-9]{16}$/.test(sid) || !/^[a-f0-9]{64}$/.test(providedSig)) {
    return { found: true, valid: false, expired: true };
  }
  const key = await hmacKey(env);
  const expectedSig = toHex(await crypto.subtle.sign("HMAC", key, enc.encode(expMs + "." + sid)));
  if (!safeEq(providedSig, expectedSig)) {
    return { found: true, valid: false, expired: true };
  }
  const now = Date.now();
  if (now >= expMs) {
    return { found: true, valid: false, expired: true, expiresAt: expMs };
  }
  return { found: true, valid: true, expired: false, expiresAt: expMs, remainingSeconds: Math.max(0, Math.ceil((expMs - now) / 1000)) };
}

function buildCookie(val, maxAgeSec, isHttps) {
  return [VISITOR_COOKIE + "=" + val, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=" + Math.max(0, Math.floor(maxAgeSec)), isHttps ? "Secure" : ""].filter(Boolean).join("; ");
}

export async function handleDemoRoute({ path, method, request, env, isHttps, json }) {
  if (path === "/api/demo/status" && method === "GET") {
    const v = await verifyVisitorCookie(request, env);
    if (!v.valid) {
      const headers = v.found ? { "Set-Cookie": buildCookie("", 0, isHttps) } : {};
      return json({ active: false, expired: Boolean(v.expired), remainingSeconds: 0, expiresAt: null }, 200, headers);
    }
    return json({ active: true, expired: false, expiresAt: v.expiresAt, remainingSeconds: v.remainingSeconds });
  }

  if (path === "/api/demo/start" && method === "POST") {
    // Prevent extending an already-active visitor session via refresh or repeat click
    const cur = await verifyVisitorCookie(request, env);
    if (cur.valid) {
      return json({ ok: true, active: true, reused: true, expiresAt: cur.expiresAt, remainingSeconds: cur.remainingSeconds });
    }
    const expMs = Date.now() + DEMO_TTL_MS;
    const sid = toHex(crypto.getRandomValues(new Uint8Array(8)));
    const token = await signExpiry(expMs, sid, env);
    return json(
      { ok: true, active: true, reused: false, expiresAt: expMs, remainingSeconds: Math.round(DEMO_TTL_MS / 1000) },
      200,
      { "Set-Cookie": buildCookie(token, Math.round(DEMO_TTL_MS / 1000), isHttps) }
    );
  }

  if (path === "/api/demo/exit" && method === "POST") {
    return json({ ok: true, active: false }, 200, { "Set-Cookie": buildCookie("", 0, isHttps) });
  }

  return null;
}
