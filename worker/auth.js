// Access-key authentication module (fail-closed: configure ACCESS_KEY via Worker Secrets)
const SESSION_COOKIE = "gate2027_session";
const SESSION_DAYS = 30;

const toHex = (b) =>
  Array.from(b instanceof Uint8Array ? b : new Uint8Array(b), (x) =>
    x.toString(16).padStart(2, "0")
  ).join("");

export async function sha256Hex(v) {
  return toHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)));
}

function safeEq(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function verifyAccessKey(inputKey, env) {
  const provided = String(inputKey || "").trim();
  const configured = String(env.ACCESS_KEY || "").trim();
  if (!provided || !configured) return false;
  return safeEq(await sha256Hex(provided), await sha256Hex(configured));
}

export async function ensureOwnerUser(db) {
  const email = "student@example.com";
  let row = await db
    .prepare(
      "SELECT id,email,full_name,exam_name,branch,knowledge_level,prep_deadline,exam_date,daily_study_hours,current_streak,longest_streak,last_study_date,theme_preference,onboarding_completed FROM users WHERE email=?"
    )
    .bind(email)
    .first();
  if (!row) {
    const id = crypto.randomUUID();
    await db
      .prepare("INSERT INTO users (id,email,password_hash,password_salt,full_name) VALUES (?,?,?,?,?)")
      .bind(id, email, "env_access_key_managed", "access_key_mode", "Student")
      .run();
    row = await db
      .prepare(
        "SELECT id,email,full_name,exam_name,branch,knowledge_level,prep_deadline,exam_date,daily_study_hours,current_streak,longest_streak,last_study_date,theme_preference,onboarding_completed FROM users WHERE id=?"
      )
      .bind(id)
      .first();
  }
  return row;
}

export async function createSessionCookie(db, userId, isHttps) {
  const tok = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const th = await sha256Hex(tok);
  const exp = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
  await db
    .prepare("INSERT INTO auth_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)")
    .bind(crypto.randomUUID(), userId, th, exp)
    .run();
  return [
    SESSION_COOKIE + "=" + tok,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=" + SESSION_DAYS * 86400,
    isHttps ? "Secure" : ""
  ]
    .filter(Boolean)
    .join("; ");
}

export function clearSessionCookie(isHttps) {
  return [SESSION_COOKIE + "=", "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0", isHttps ? "Secure" : ""]
    .filter(Boolean)
    .join("; ");
}

function getCookie(hdr, name) {
  if (!hdr) return null;
  for (const p of hdr.split(";")) {
    const [k, ...v] = p.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}

export async function getSessionUser(db, req) {
  const tok = getCookie(req.headers.get("Cookie"), SESSION_COOKIE);
  if (!tok) return null;
  const th = await sha256Hex(tok);
  return await db
    .prepare(
      "SELECT u.id,u.email,u.full_name,u.exam_name,u.branch,u.knowledge_level,u.prep_deadline,u.exam_date,u.daily_study_hours,u.current_streak,u.longest_streak,u.last_study_date,u.theme_preference,u.onboarding_completed FROM auth_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?"
    )
    .bind(th, new Date().toISOString())
    .first();
}

export async function deleteSession(db, req) {
  const tok = getCookie(req.headers.get("Cookie"), SESSION_COOKIE);
  if (!tok) return;
  await db.prepare("DELETE FROM auth_sessions WHERE token_hash=?").bind(await sha256Hex(tok)).run();
}
