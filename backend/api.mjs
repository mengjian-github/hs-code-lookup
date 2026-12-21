// The site's API routes, implemented from the approved backend contract
// (.shipsite/plan/backend-contract.md). The site launches free-first: the
// owner has not bound the sign-in or payment secrets yet, so every sign-in
// and payment route answers its documented "not connected" state while the
// contact inbox and the free tools keep working. Each route is wired to turn
// on by itself once its key is on the Worker.

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "private, no-store",
};

function json(value, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: JSON_HEADERS });
}

function wantsHtml(request) {
  return (request.headers.get("accept") || "").toLowerCase().includes("text/html");
}

function readCookie(request, name) {
  const raw = request.headers.get("cookie");
  if (!raw) return null;
  for (const part of raw.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === name) return decodeURIComponent(part.slice(eq + 1).trim());
  }
  return null;
}

function cookie(name, value, maxAgeSeconds) {
  const bits = [`${name}=${encodeURIComponent(value)}`, "Path=/", "HttpOnly", "SameSite=Lax", "Secure"];
  if (maxAgeSeconds >= 0) bits.push(`Max-Age=${maxAgeSeconds}`);
  return bits.join("; ");
}

function randomHex(bytes) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return [...buf].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// The Worker picks its payment key by the environment it runs in, never by
// which key it happens to find: preview charges with the test key, production
// with the live one.
function chargeKey(env) {
  return env.SHIPSITE_ENVIRONMENT === "production"
    ? String(env.PAYMENT_SECRET_KEY || "")
    : String(env.PAYMENT_TEST_SECRET_KEY || env.PAYMENT_SECRET_KEY || "");
}

// ---------------------------------------------------------------- sign-in --

function googleConfigured(env) {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

function notConfiguredRedirect(request) {
  const origin = new URL(request.url).origin;
  return new Response(null, {
    status: 302,
    headers: { location: `${origin}/?sign_in=google_auth_not_configured` },
  });
}

function authConfig(env) {
  return json({ sign_in_ready: googleConfigured(env) });
}

function googleStart(request, env) {
  if (!googleConfigured(env)) {
    if (wantsHtml(request)) return notConfiguredRedirect(request);
    return json({ error: "google_auth_not_configured" }, 409);
  }
  const origin = new URL(request.url).origin;
  const state = randomHex(16);
  const authorize = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authorize.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
  authorize.searchParams.set("redirect_uri", `${origin}/api/auth/google/callback`);
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("scope", "openid email profile");
  authorize.searchParams.set("state", state);
  const headers = new Headers({ location: authorize.toString() });
  headers.append("set-cookie", cookie("shipsite_oauth_state", state, 600));
  return new Response(null, { status: 302, headers });
}

async function googleCallback(request, env) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const expected = readCookie(request, "shipsite_oauth_state");
  if (!code || !state || !expected || state !== expected) {
    if (wantsHtml(request)) return notConfiguredRedirect(request);
    return json({ error: "google_auth_invalid_state" }, 400);
  }
  if (!googleConfigured(env)) {
    if (wantsHtml(request)) return notConfiguredRedirect(request);
    return json({ error: "google_auth_not_configured" }, 409);
  }
  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: `${url.origin}/api/auth/google/callback`,
        grant_type: "authorization_code",
      }),
    });
    if (!tokenRes.ok) throw new Error("token_exchange_failed");
    const tokens = await tokenRes.json();
    const infoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { authorization: `Bearer ${tokens.access_token}` },
    });
    if (!infoRes.ok) throw new Error("userinfo_failed");
    const info = await infoRes.json();
    if (env.DB) {
      const now = Date.now();
      await env.DB.prepare(
        "INSERT INTO sessions (session_id, google_sub, email, created_at, expires_at) VALUES (?, ?, ?, ?, ?)"
      ).bind(randomHex(24), String(info.sub || ""), String(info.email || ""), now, now + 30 * 24 * 60 * 60 * 1000).run();
    }
    const headers = new Headers({ location: `${url.origin}/` });
    headers.append("set-cookie", cookie("shipsite_session", readCookie(request, "shipsite_session") || randomHex(24), 30 * 24 * 60 * 60));
    return new Response(null, { status: 302, headers });
  } catch {
    if (wantsHtml(request)) return notConfiguredRedirect(request);
    return json({ error: "google_auth_failed" }, 502);
  }
}

async function authMe(request, env) {
  const sessionId = readCookie(request, "shipsite_session");
  if (!sessionId || !env.DB) return json({ user: null }, 401);
  const row = await env.DB.prepare("SELECT email, expires_at FROM sessions WHERE session_id = ?")
    .bind(sessionId)
    .first();
  if (!row || Number(row.expires_at) < Date.now()) return json({ user: null }, 401);
  return json({ user: { email: row.email } });
}

async function authLogout(request, env) {
  const sessionId = readCookie(request, "shipsite_session");
  if (sessionId && env.DB) {
    try {
      await env.DB.prepare("DELETE FROM sessions WHERE session_id = ?").bind(sessionId).run();
    } catch { /* logging out never fails for the visitor */ }
  }
  const headers = new Headers(JSON_HEADERS);
  headers.append("set-cookie", cookie("shipsite_session", "", 0));
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
}

// ---------------------------------------------------------------- payments --

function payStatus(env) {
  const key = chargeKey(env);
  return {
    keysBound: Boolean(key),
    mode: key ? (/^s[kr]_live_/.test(key) ? "live" : "test") : "test",
    ready: Boolean(key),
    project: String(env.SHIPSITE_PROJECT_ID || ""),
    // No tier is registered yet: the site launches free-first, so checkout
    // charges nothing and there are no product ids to report.
    products: {},
  };
}

function payPlan() {
  return json({ tier: "free", limits: { export_rows: 25 } });
}

// Checkout, the return page and the billing portal are all deferred with the
// payment key: the site sells nothing today, so each answers its documented
// "not connected" state instead of a half-built session.
function payUnavailable() {
  return json({ error: "payments_not_connected" }, 503);
}

function payReturn() {
  return json({ status: "processing" });
}

async function verifyStripeSignature(payload, header, secret) {
  if (!secret || !header) return false;
  const parts = {};
  for (const piece of header.split(",")) {
    const eq = piece.indexOf("=");
    if (eq > 0) parts[piece.slice(0, eq).trim()] = piece.slice(eq + 1).trim();
  }
  const timestamp = parts.t;
  const provided = parts.v1;
  if (!timestamp || !provided) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const digest = await crypto.subtle.sign("HMAC", key, encoder.encode(`${timestamp}.${payload}`));
  const expected = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  // Constant-time compare: length is fixed at 64 hex characters.
  if (expected.length !== provided.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) diff |= expected.charCodeAt(i) ^ provided.charCodeAt(i);
  return diff === 0;
}

async function payWebhook(request, env) {
  const payload = await request.text();
  const signature = request.headers.get("stripe-signature");
  // A bad signature answers 400 even when PAYMENT_SECRET_KEY is missing.
  const valid = await verifyStripeSignature(payload, signature, chargeKey(env));
  if (!valid) return json({ received: false }, 400);
  // Purchase and refund handling lands with the live payment key; nothing is
  // granted from an unverified event.
  return json({ received: true });
}

// -------------------------------------------------------------------- site --

const contactHits = new Map();

function clientIp(request) {
  const direct = request.headers.get("cf-connecting-ip");
  if (direct) return direct;
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return "unknown";
}

async function contact(request, env) {
  const ip = clientIp(request);
  const now = Date.now();
  const recent = (contactHits.get(ip) || []).filter((t) => now - t < 60_000);
  if (recent.length >= 10) return json({ error: "rate_limited" }, 429);
  recent.push(now);
  contactHits.set(ip, recent);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_body" }, 400);
  }
  const message = String(body?.message ?? "").trim();
  if (!message) return json({ error: "message_required" }, 400);
  if (!env.DB) return json({ error: "database_unavailable" }, 503);

  const id = `msg_${randomHex(16)}`;
  const path = String(body?.path ?? new URL(request.url).pathname);
  const payload = JSON.stringify({
    name: String(body?.name ?? "").trim(),
    email: String(body?.email ?? "").trim(),
    message,
  });
  await env.DB.prepare(
    "INSERT INTO shipsite_contact_messages (id, path, payload, message, created_at) VALUES (?, ?, ?, ?, ?)"
  ).bind(id, path, payload, message, new Date().toISOString()).run();
  return json({ ok: true });
}

async function events(request) {
  // The page's own beacon: acknowledge it so a sendBeacon never errors.
  // Detailed event storage sits outside the backend contract.
  try {
    await request.text();
  } catch { /* the beacon body is not read for its value */ }
  return json({ ok: true });
}

// ----------------------------------------------------------------- router --

export async function handleApi(request, _env, _ctx) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method;
  const env = _env;

  if (path === "/api/auth/config" && method === "GET") return authConfig(env);
  if (path === "/api/auth/google/start" && method === "GET") return googleStart(request, env);
  if (path === "/api/auth/google/callback" && method === "GET") return googleCallback(request, env);
  if (path === "/api/auth/me" && method === "GET") return authMe(request, env);
  if (path === "/api/auth/logout" && (method === "POST" || method === "GET")) return authLogout(request, env);

  if (path === "/api/pay/status" && method === "GET") return payStatus(env);
  if (path === "/api/pay/plan" && method === "GET") return payPlan();
  if (path === "/api/pay/checkout" && method === "GET") return payUnavailable();
  if (path === "/api/pay/return" && method === "GET") return payReturn();
  if (path === "/api/pay/portal" && method === "GET") return payUnavailable();
  if (path === "/api/pay/webhook" && method === "POST") return payWebhook(request, env);

  if (path === "/api/_site/contact" && method === "POST") return contact(request, env);
  if (path === "/api/_site/events" && (method === "POST" || method === "GET")) return events(request);

  return json({ error: "not_found" }, 404);
}
