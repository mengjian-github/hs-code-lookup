// The site's API routes, implemented from the approved backend contract
// (.shipsite/plan/backend-contract.md). The site launches free-first: the
// owner has not bound the sign-in or payment secrets yet, so every sign-in
// and payment route answers its documented "not connected" state while the
// contact inbox and the free tools keep working. Each route is wired to turn
// on by itself once its key is on the Worker.
import {
  applyPayEvent,
  createD1Store,
  entitlementFor,
  fulfillStripeEvent,
  normalizePaidEvent,
  PLAN_CONTRACT,
  PRICE_IDS,
  readHost,
  readProjectId,
  readType,
  resolvePlan,
  sha256Hex,
  startCheckout,
} from "./pay.mjs";
import { handleRelay } from "./pay-relay.mjs";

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

function decodeJwtPart(part) {
  const b64 = String(part).replace(/-/g, "+").replace(/_/g, "/");
  const pad = b64.length % 4 ? "=".repeat(4 - (b64.length % 4)) : "";
  return JSON.parse(atob(b64 + pad));
}

/** OIDC ID token checks: iss, aud, exp, nonce (owner-accounts.md §sign-in). Returns "" when valid. */
async function verifyIdToken(tokens, { clientId, nonceHash, issuer }) {
  if (!tokens || typeof tokens.id_token !== "string") return "id_token_missing";
  const parts = tokens.id_token.split(".");
  if (parts.length !== 3) return "id_token_malformed";
  let claims;
  try {
    claims = decodeJwtPart(parts[1]);
  } catch {
    return "id_token_malformed";
  }
  if (claims.iss !== issuer) return "id_token_bad_issuer";
  const aud = claims.aud;
  const audOk = Array.isArray(aud) ? aud.includes(clientId) : aud === clientId;
  if (!audOk) return "id_token_bad_audience";
  if (typeof claims.exp !== "number" || claims.exp * 1000 <= Date.now()) return "id_token_expired";
  // Every attempt mints a nonce, so an ID token without one (or whose nonce
  // does not hash to this attempt's stored value) never signs a session in.
  if (typeof claims.nonce !== "string") return "id_token_bad_nonce";
  if (nonceHash == null || (await sha256Hex(claims.nonce)) !== nonceHash) return "id_token_bad_nonce";
  return "";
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

// The price catalog is the environment's declared price ids — never a literal
// and never a guess. Preview charges the test ids, production the live ones;
// unset or malformed JSON yields an empty catalog, and an empty catalog blocks
// every new checkout.
function catalogPrices(env) {
  const raw = env.SHIPSITE_ENVIRONMENT === "production"
    ? env.PAYMENT_PRICE_IDS
    : (env.PAYMENT_TEST_PRICE_IDS ?? env.PAYMENT_PRICE_IDS);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(String(raw));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "string" && v) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

// Sales follow the approved release decision: the site launches free-first
// (lib/site-config.json publicSalesAllowed=false) and a purchase only opens
// when the Worker is explicitly told sales are live. Absent or anything but
// "true" keeps them closed.
function salesOpen(env) {
  return env.PUBLIC_SALES_OPEN === "true";
}

// The provider is Stripe, called with the environment's own key. Failures
// surface as errors the checkout route maps to its documented responses.
// Stripe checkout discounts take the promotion code's id (promo_…), not its
// code string, so a code reference is resolved against the account first.
// A code that does not resolve fails the checkout here, before the order is
// charged with a discount the provider never applied.
async function resolvePromotionCodes(request, key) {
  const discounts = request?.discounts;
  if (!Array.isArray(discounts)) return request;
  const resolved = await Promise.all(
    discounts.map(async (d) => {
      const ref = d?.promotion_code;
      if (!ref || String(ref).startsWith("promo_")) return d;
      const q = new URLSearchParams({ code: String(ref), active: "true", limit: "1" });
      const res = await fetch(`https://api.stripe.com/v1/promotion_codes?${q}`, {
        headers: { authorization: `Bearer ${key}` },
      });
      const payload = await res.json().catch(() => ({}));
      const id = payload?.data?.[0]?.id;
      if (!id) {
        throw Object.assign(new Error("provider_error"), { code: "promotion_code_not_found" });
      }
      return { ...d, promotion_code: id };
    })
  );
  return { ...request, discounts: resolved };
}

function stripeProvider(key) {
  return {
    async createCheckoutSession(request) {
      const req = await resolvePromotionCodes(request, key);
      const form = new URLSearchParams();
      for (const [field, value] of Object.entries(req)) {

        if (value === undefined || value === null) continue;
        if (Array.isArray(value)) {
          value.forEach((item, i) => flattenForm(form, `${field}[${i}]`, item));
        } else if (typeof value === "object") {
          flattenForm(form, field, value);
        } else {
          form.append(field, String(value));
        }
      }
      const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
        method: "POST",
        headers: {
          authorization: `Bearer ${key}`,
          "content-type": "application/x-www-form-urlencoded",
        },
        body: form.toString(),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload || !payload.url) {
        throw Object.assign(new Error("provider_error"), {
          code: payload && payload.error ? payload.error.code : "provider_error",
        });
      }
      return { id: payload.id, url: payload.url };
    },
  };
}

function flattenForm(form, prefix, value) {
  if (value === undefined || value === null) return;
  if (typeof value === "object") {
    for (const [k, v] of Object.entries(value)) flattenForm(form, `${prefix}[${k}]`, v);
  } else {
    form.append(prefix, String(value));
  }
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

// Each start creates its own state row in D1, bound to the browser's durable
// proof cookie (hashed at rest) and to a fresh OIDC nonce, so a second Google
// start never overwrites the first attempt. Every state expires within 600
// seconds and is consumed atomically (one UPDATE that claims it) before the
// token exchange, so a state can be exchanged exactly once.
const OAUTH_STATE_TTL_MS = 600_000;

async function startGoogleAttempt(request, env, origin) {
  const proof = readCookie(request, "shipsite_oauth_proof") || randomHex(16);
  const state = randomHex(16);
  // The nonce is what proves the ID token answers this attempt and not an
  // earlier or replayed one; only its hash is stored.
  const nonce = randomHex(16);
  const now = Date.now();
  try {
    await env.DB.prepare("DELETE FROM oauth_states WHERE expires_at < ?").bind(now).run();
    await env.DB.prepare(
      "INSERT INTO oauth_states (state, proof_hash, nonce_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?)"
    ).bind(state, await sha256Hex(proof), await sha256Hex(nonce), now, now + OAUTH_STATE_TTL_MS).run();
  } catch {
    // No state store means no bound attempt: refuse rather than issue an
    // unbound state.
    return null;
  }
  const authorize = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authorize.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
  authorize.searchParams.set("redirect_uri", `${origin}/api/auth/google/callback`);
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("scope", "openid email profile");
  authorize.searchParams.set("state", state);
  authorize.searchParams.set("nonce", nonce);
  const headers = new Headers({ location: authorize.toString() });
  // The proof cookie is the browser's identity, not the attempt: it outlives
  // the 600-second state so a slow reader's earlier attempt stays valid.
  headers.append("set-cookie", cookie("shipsite_oauth_proof", proof, 365 * 24 * 60 * 60));
  return new Response(null, { status: 302, headers });
}

async function googleStart(request, env) {
  if (!googleConfigured(env) || !env.DB) {
    if (wantsHtml(request)) return notConfiguredRedirect(request);
    return json({ error: "google_auth_not_configured" }, 409);
  }
  const started = await startGoogleAttempt(request, env, new URL(request.url).origin);
  if (!started) {
    if (wantsHtml(request)) return notConfiguredRedirect(request);
    return json({ error: "google_auth_unavailable" }, 503);
  }
  return started;
}

// Consume a state atomically: the same UPDATE that verifies it not-expired and
// unconsumed also marks it consumed, so only the first callback wins. Returns
// the row's proof hash, or null when the state is unknown, spent or expired.
async function consumeOAuthState(env, state) {
  if (!env.DB || !state) return null;
  const claim = await env.DB.prepare(
    "UPDATE oauth_states SET consumed = 1 WHERE state = ? AND consumed = 0 AND expires_at > ?"
  ).bind(String(state), Date.now()).run();
  if (!Number(claim?.meta?.changes)) return null;
  const row = await env.DB.prepare("SELECT proof_hash, nonce_hash FROM oauth_states WHERE state = ?")
    .bind(String(state))
    .first();
  if (!row) return null;
  return { proofHash: String(row.proof_hash || ""), nonceHash: row.nonce_hash == null ? null : String(row.nonce_hash) };
}

async function googleCallback(request, env) {
  const url = new URL(request.url);
  const state = url.searchParams.get("state");
  const proof = readCookie(request, "shipsite_oauth_proof");
  const code = url.searchParams.get("code");
  const errorParam = url.searchParams.get("error");
  // Both callback orders consume the state first, before anything else runs:
  // Google's success redirect (code+state) and its error redirect
  // (error+state) each get exactly one shot at the attempt.
  const consumed = await consumeOAuthState(env, state);
  const expectedProofHash = consumed ? consumed.proofHash : "";
  const expectedNonceHash = consumed ? consumed.nonceHash : null;
  const proofHash = proof ? await sha256Hex(proof) : "";
  const backTo = (reason) => new Response(null, { status: 302, headers: { location: `${url.origin}/?sign_in=${reason}` } });

  if (!consumed || !expectedProofHash || !proofHash || expectedProofHash !== proofHash) {
    if (wantsHtml(request)) return backTo("google_auth_invalid_state");
    return json({ error: "google_auth_invalid_state" }, 400);
  }
  if (errorParam) return backTo("google_auth_error");
  if (!code) {
    if (wantsHtml(request)) return backTo("google_auth_invalid_state");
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
    // Full OIDC verification of the ID token before trusting the user: issuer,
    // audience (our own client id), expiry and the nonce minted for this flow.
    const idTokenProblem = await verifyIdToken(tokens, {
      clientId: env.GOOGLE_CLIENT_ID,
      nonceHash: expectedNonceHash,
      issuer: "https://accounts.google.com",
    });
    if (idTokenProblem) {
      if (wantsHtml(request)) return backTo(`google_${idTokenProblem}`);
      return json({ error: idTokenProblem }, 401);
    }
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

// The session store: the platform's auth module writes standard rows into
// shipsite_sessions (id, token_hash = SHA-256 hex of the shipsite_session
// cookie token, user_sub, user_email, expires_at as an ISO time). Rows in the
// site's older `sessions` table stay valid too: a session the visitor already
// holds is never revoked by a code change.
async function sessionRow(request, env) {
  const token = readCookie(request, "shipsite_session");
  if (!token || !env.DB) return null;
  const tokenHash = await sha256Hex(token);
  try {
    const row = await env.DB.prepare(
      "SELECT id, user_sub, user_email, expires_at FROM shipsite_sessions WHERE token_hash = ?"
    ).bind(tokenHash).first();
    if (row) {
      if (String(row.expires_at) <= new Date().toISOString()) return null;
      return { email: String(row.user_email || ""), sub: String(row.user_sub || "") };
    }
  } catch { /* the platform table may not exist yet; fall through */ }
  try {
    const legacy = await env.DB.prepare(
      "SELECT email, expires_at FROM sessions WHERE session_id = ?"
    ).bind(token).first();
    if (legacy && Number(legacy.expires_at) >= Date.now()) {
      return { email: String(legacy.email || ""), sub: "" };
    }
  } catch { /* the legacy table may not exist either */ }
  return null;
}

// The entitlement behind a session row: the tier the buyer's paid orders
// grant, or free. A cookie alone never grants a plan — the orders behind it do.
async function sessionEntitlement(request, env) {
  const session = await sessionRow(request, env);
  if (!session || !session.email || !env.DB) return { session: null, tier: "free", subscription: false };
  let tier = "free";
  try {
    const orders = await createD1Store(env.DB).listOrdersByEmail(session.email);
    tier = entitlementFor(orders);
  } catch { /* an unreadable order list is not a broken session */ }
  return { session, tier, subscription: tier !== "free" };
}

async function authMe(request, env) {
  const { session, tier, subscription } = await sessionEntitlement(request, env);
  if (!session) return json({ signedIn: false }, 401);
  const email = session.email;
  const name = email.includes("@") ? email.slice(0, email.indexOf("@")) : email;
  return json({
    signedIn: true,
    user: { email, name, picture: null },
    plan: tier,
    subscription,
  });
}

async function authLogout(request, env) {
  const token = readCookie(request, "shipsite_session");
  if (token && env.DB) {
    try {
      const tokenHash = await sha256Hex(token);
      await env.DB.batch([
        env.DB.prepare("DELETE FROM shipsite_sessions WHERE token_hash = ?").bind(tokenHash),
        env.DB.prepare("DELETE FROM sessions WHERE session_id = ?").bind(token),
      ]);
    } catch { /* logging out never fails for the visitor */ }
  }
  const headers = new Headers(JSON_HEADERS);
  headers.append("set-cookie", cookie("shipsite_session", "", 0));
  headers.append("set-cookie", cookie("shipsite_session_hint", "", 0));
  // A browser navigation is sent back to the site's own front page; a fetch
  // call keeps its JSON answer.
  if (wantsHtml(request)) {
    const out = new Headers({ location: "/" });
    out.append("set-cookie", cookie("shipsite_session", "", 0));
    out.append("set-cookie", cookie("shipsite_session_hint", "", 0));
    return new Response(null, { status: 303, headers: out });
  }
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
}

// ---------------------------------------------------------------- payments --

function payStatus(env) {
  const key = chargeKey(env);
  const prices = catalogPrices(env);
  const open = salesOpen(env);
  return {
    keysBound: Boolean(key),
    mode: key ? (/^s[kr]_live_/.test(key) ? "live" : "test") : "test",
    // Ready only when a key is bound, sales are open and the catalog carries
    // price ids: every missing piece keeps checkout blocked with it.
    ready: Boolean(key) && open && Object.keys(prices).length > 0,
    project: String(env.SHIPSITE_PROJECT_ID || ""),
    // The catalog is the environment's declared price ids. The site launches
    // free-first with sales paused and no price registered, so it reports an
    // empty catalog and checkout stays blocked until the owner binds them.
    products: { ...prices },
  };
}

// The plan table the tool's input guard enforces (lib/capability.ts): free
// exports 25 rows, the paid tiers export the full table. Public: every caller
// gets the plan limits of all contract tiers. A visitor's own plan comes from
// the session cookie verified against the session store and the paid orders
// behind it — never from a cookie or query value alone.
const PLAN_LIMITS = Object.freeze({
  free: Object.freeze({ export_rows: 25 }),
  pro: Object.freeze({ export_rows: 1000000 }),
  studio: Object.freeze({ export_rows: 1000000 }),
});

async function payPlan(request, env) {
  const { session, tier } = await sessionEntitlement(request, env);
  const plans = {};
  for (const [id, limits] of Object.entries(PLAN_LIMITS)) {
    plans[id] = { limits: { ...limits } };
  }
  // A cookie-free (or unverifiable) visitor is always the free plan, and no
  // account, email, order or private grant is ever part of this answer.
  const activeTier = session && PLAN_LIMITS[tier] ? tier : "free";
  return json({
    paid: activeTier !== "free",
    plan: activeTier,
    limits: { ...PLAN_LIMITS[activeTier] },
    plans,
  });
}

// The site sells nothing today: sales are paused (release_authority.public_sales
// false) and no price id is registered, so a new purchase is refused with the
// documented "not connected" state. Each gate below is independent — missing
// keys, an empty catalog or paused sales each block a new checkout on their
// own — so the route can never open a session that would not settle.
function payUnavailable() {
  return json({ error: "payments_not_connected" }, 503);
}

// GET|POST /api/pay/checkout: the documented contract answers 503 without the
// payment key, with an empty catalog or with sales paused (release_authority
// .public_sales false) — each gate independent, so a missing key, a missing
// price or a paused sale blocks a new purchase on its own. Only when the key
// is bound, the catalog carries the plan's price id and sales are open does a
// session start: the plan is resolved against the approved contract first, the
// order is persisted before any redirect, and nothing here grants anything.
function isBrowserNavigation(request) {
  const accept = (request.headers.get("accept") || "").toLowerCase();
  const fetchMode = (request.headers.get("sec-fetch-mode") || "").toLowerCase();
  return accept.includes("text/html") || fetchMode === "navigate";
}

function checkoutUnavailableRedirect(request, planId) {
  if (!isBrowserNavigation(request)) return null;
  const location = `/pricing/?checkout=unavailable&plan=${encodeURIComponent(String(planId || ""))}`;
  return new Response(null, { status: 302, headers: { Location: location, "Cache-Control": "no-store" } });
}

async function payCheckout(request, env) {
  const url = new URL(request.url);
  const queryPlanId = url.searchParams.get("plan_id") || url.searchParams.get("plan") || "";
  const key = chargeKey(env);
  const prices = catalogPrices(env);
  if (!key || !salesOpen(env) || !Object.keys(prices).length) {
    const redirect = checkoutUnavailableRedirect(request, queryPlanId);
    if (redirect) return redirect;
    return payUnavailable();
  }
  const origin = url.origin;
  const projectId = String(env.SHIPSITE_PROJECT_ID || "");
  let planId = queryPlanId;
  let period = url.searchParams.get("period") || "";
  let email = url.searchParams.get("email") || "";
  if (request.method === "POST") {
    const raw = await request.text();
    let body = null;
    try {
      body = raw ? JSON.parse(raw) : null;
    } catch {
      return json({ error: "invalid_body" }, 400);
    }
    planId = planId || String(body?.plan_id || body?.plan || "");
    period = period || String(body?.period || "");
    email = email || String(body?.email || "");
  }
  planId = String(planId || "").trim();
  if (!planId) return json({ error: "missing_plan" }, 400);
  const resolved = resolvePlan({ planId, period: String(period || "").trim(), prices });
  if (!resolved.ok) {
    return json({ error: resolved.error || "unknown_plan" }, resolved.error === "unknown_plan" ? 404 : 400);
  }
  if (!env.DB) return json({ error: "database_unavailable" }, 503);
  const orderId = randomHex(16);
  const plan = resolved.plan;
  const store = createD1Store(env.DB);
  // startCheckout persists the opaque order itself before asking the provider
  // for the hosted session — the order exists before any redirect.
  const started = await startCheckout({
    store,
    planId: plan.planId,
    period: plan.interval,
    prices,
    provider: stripeProvider(key),
    orderId,
    projectId,
    origin,
    email: String(email || "").trim(),
    mode: env.SHIPSITE_ENVIRONMENT === "production" ? "live" : "test",
  });
  if (!started.ok) {
    const redirect = checkoutUnavailableRedirect(request, planId);
    if (redirect) return redirect;
    return json({ error: "provider_unavailable" }, 503);
  }
  // A visitor who opens the checkout link by clicking must land on Stripe's
  // hosted checkout, not on raw JSON: answer a browser navigation (or the
  // inline handoff from checkoutHandoff) with a 303 to the session URL.
  // Fetch/API callers keep the documented 201 JSON contract.
  const sessionUrl = started.session && started.session.url ? String(started.session.url) : "";
  const inlineHandoff = (request.headers.get("x-shipsite-checkout") || "") === "inline-v1";
  if (sessionUrl && (isBrowserNavigation(request) || inlineHandoff)) {
    const redirectHeaders = new Headers({ Location: sessionUrl, "Cache-Control": "no-store" });
    const buyerEmailKnown = String(email || "").trim();
    if (buyerEmailKnown) for (const value of buyerCookieHeaders(buyerEmailKnown).getSetCookie()) {
      redirectHeaders.append("set-cookie", value);
    }
    return new Response(null, { status: 303, headers: redirectHeaders });
  }
  const emailKnown = String(email || "").trim();
  const body = JSON.stringify({
    ok: true,
    order_id: started.order.id,
    provider: "stripe",
    payment_mode: started.order.payment_mode,
    price_id: started.order.price_id,
    url: started.session && started.session.url ? String(started.session.url) : "",
  });
  const headers = new Headers(JSON_HEADERS);
  if (emailKnown) for (const value of buyerCookieHeaders(emailKnown).getSetCookie()) headers.append("set-cookie", value);
  return new Response(body, { status: 201, headers });
}

// GET /api/pay/return: the checkout return page. The visitor arrives with an
// order id; the order is read back and its provider state retrieved server-side.
// Nothing here grants an entitlement — fulfillment happens only in the signed
// webhook and relay paths — so a forged return URL can never stand in for a
// payment.
async function payReturn(request, env) {
  const url = new URL(request.url);
  const orderId = String(url.searchParams.get("order_id") || url.searchParams.get("session_id") || "").trim();
  if (!orderId) return json({ status: "processing" });
  if (!env.DB) return json({ status: "processing" });
  try {
    const order = await createD1Store(env.DB).getOrder(orderId);
    if (!order) return json({ status: "processing" });
    // Never grant from the redirect: report only what the order already says.
    return json({
      status: String(order.status || "pending"),
      order_id: String(order.id),
      tier: String(order.tier || ""),
      entitlement: entitlementFor([order]),
    });
  } catch {
    return json({ status: "processing" });
  }
}

// POST /api/pay/session: the buyer's current entitlement, from the session
// cookie or the buyer cookie. Anonymous visitors get the free tier. Paused
// sales do not affect an existing subscriber's entitlement.
async function paySession(request, env) {
  const email = await buyerEmail(request, env);
  if (!email || !env.DB) return json({ tier: "free", limits: { export_rows: 25 } });
  try {
    const orders = await createD1Store(env.DB).listOrdersByEmail(email);
    const tier = entitlementFor(orders);
    return json({ tier, limits: tier === "free" ? { export_rows: 25 } : { export_rows: 1000000 } });
  } catch {
    return json({ tier: "free", limits: { export_rows: 25 } });
  }
}

// POST /api/pay/restore: a guest buyer who signs in restores the purchase to
// this account on any device. Only the verified session email (never a return
// URL, query or request body) is matched to the order's paid email server-side;
// only an active, unrefunded order grants the tier.
async function payRestore(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const session = await sessionRow(request, env);
  if (!session || !session.email) return json({ error: "sign_in_required" }, 401);
  if (!env.DB) return json({ error: "database_unavailable" }, 503);
  try {
    const orders = await createD1Store(env.DB).listOrdersByEmail(session.email);
    const tier = entitlementFor(orders);
    if (tier === "free") return json({ restored: false, tier: "free", email: session.email });
    return json({ restored: true, tier, entitlement: tier, email: session.email });
  } catch {
    return json({ error: "database_unavailable" }, 503);
  }
}

// GET /api/pay/portal: the billing portal for an existing subscriber. The
// session or buyer cookie identifies the buyer; with no payment key the
// portal is not connected (documented 503), and with no subscriber there is
// nothing to manage. A paused sale never removes an existing subscriber's
// plan or their cancel path.
function payPortalRedirect(request, location) {
  if (!isBrowserNavigation(request)) return null;
  return new Response(null, { status: 302, headers: { Location: location, "Cache-Control": "no-store" } });
}

// GET /api/pay/portal: the billing-portal entry the pricing page links. A
// browser navigation never receives a bare JSON error — it is redirected to a
// friendly page (sign-in when unknown, pricing with an explanatory banner
// otherwise); fetch/API callers keep the JSON contract.
async function payPortal(request, env) {
  const browserNav = isBrowserNavigation(request);
  const email = await buyerEmail(request, env);
  if (!email) {
    const redirect = payPortalRedirect(
      request,
      `/api/auth/google/start?returnTo=${encodeURIComponent("/api/pay/portal")}`,
    );
    if (redirect) return redirect;
    return json({ error: "sign_in_required" }, 401);
  }
  if (!chargeKey(env) || !env.DB) {
    const redirect = payPortalRedirect(request, "/pricing/?checkout=manage_unavailable");
    if (redirect) return redirect;
    return payUnavailable();
  }
  try {
    const orders = await createD1Store(env.DB).listOrdersByEmail(email);
    const tier = entitlementFor(orders);
    if (tier === "free") {
      const redirect = payPortalRedirect(request, "/pricing/?checkout=no_subscription");
      if (redirect) return redirect;
      return json({ error: "no_active_subscription" }, 404);
    }
    const key = chargeKey(env);
    const customer = (orders.find((o) => o.stripe_customer_id) || {}).stripe_customer_id;
    if (!customer) {
      const redirect = payPortalRedirect(request, "/pricing/?checkout=manage_unavailable");
      if (redirect) return redirect;
      return payUnavailable();
    }
    const origin = new URL(request.url).origin;
    const form = new URLSearchParams();
    form.append("customer", String(customer));
    form.append("return_url", `${origin}/pricing/`);
    const res = await fetch("https://api.stripe.com/v1/billing_portal/sessions", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok || !payload || !payload.url) {
      const redirect = payPortalRedirect(request, "/pricing/?checkout=manage_unavailable");
      if (redirect) return redirect;
      return payUnavailable();
    }
    if (browserNav) {
      return new Response(null, { status: 302, headers: { Location: payload.url, "Cache-Control": "no-store" } });
    }
    return json({ tier, email, url: payload.url });
  } catch {
    const redirect = payPortalRedirect(request, "/pricing/?checkout=manage_unavailable");
    if (redirect) return redirect;
    return json({ error: "database_unavailable" }, 503);
  }
}

// The buyer's identity: the Google session cookie first (verified against the
// sessions / shipsite_sessions tables, expiry checked), then the buyer cookie
// set at checkout (shipsite_buyer_email, an HttpOnly cookie the Worker writes
// when a checkout session starts for a known email). Both are server-verified
// identities; a cookie alone never grants an entitlement — the orders behind
// it do.
async function buyerEmail(request, env) {
  const session = await sessionRow(request, env);
  if (session && session.email) return session.email;
  const buyer = readCookie(request, "shipsite_buyer_email");
  if (buyer && buyer.includes("@")) return buyer;
  return null;
}

// A buyer cookie is written when a checkout session starts for a known email,
// so the buyer can reach /api/pay/portal and /api/pay/session without signing
// in again. It names the buyer; the orders behind it decide the entitlement.
function buyerCookieHeaders(email) {
  const headers = new Headers();
  headers.append("set-cookie", cookie("shipsite_buyer_email", email, 180 * 24 * 60 * 60));
  return headers;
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
  // A Stripe-Signature that was not produced over `t + "." + raw UTF-8 body`
  // is not a signature over this payload: the timestamp carries freshness, the
  // body carries the bytes the provider signed.
  // Constant-time compare: length is fixed at 64 hex characters.
  if (expected.length !== provided.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) diff |= expected.charCodeAt(i) ^ provided.charCodeAt(i);
  return diff === 0;
}

// The provider's own webhook: verified with the owner's signing secret, then
// pushed through the one fulfillment path shared with the relay.
async function payWebhook(request, env) {
  const secret = String(env.PAYMENT_WEBHOOK_SECRET || "");
  const signature = request.headers.get("stripe-signature");
  const rawBody = await request.text();
  if (!secret || !signature || !(await verifyStripeSignature(rawBody, signature, secret))) {
    return json({ error: "invalid_signature" }, 400);
  }
  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return json({ error: "invalid_body" }, 400);
  }
  const projectId = String(env.SHIPSITE_PROJECT_ID || "");
  // A notification that names another project is acknowledged without any
  // side effect and without reading further (only after signature check).
  const payloadProject = readProjectId(payload);
  if (projectId && payloadProject && payloadProject !== projectId) {
    return json({ received: true });
  }
  // Verified from here on: the shared fulfillment path (also used by the
  // owner relay) does the project check, normalization, dedupe and grant.
  try {
    return json(await fulfillStripeEvent(payload, env));
  } catch {
    return json({ error: "database_unavailable" }, 503);
  }
}

async function payRelay(request, env, opts) {
  const rawBody = await request.text();
  // The signature and the probe are verified before anything touches the
  // database: a probe never reads or writes business data, so it must answer
  // even where no D1 binding exists. A real event without one is refused by
  // the handler rather than guessed at.
  try {
    return await handleRelay({
      rawBody,
      signature: request.headers.get("stripe-signature"),
      env,
      store: env.DB ? createD1Store(env.DB) : null,
      nowSeconds: Math.floor((opts?.now ?? Date.now()) / 1000),
      origin: new URL(request.url).origin,
    });
  } catch {
    return json({ error: "database_unavailable" }, 503);
  }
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

// POST /api/_site/events (owner-accounts.md, "Events"): the site's own record.
// Every permitted, validated event is persisted to this site's isolated
// shipsite_events table BEFORE the route acknowledges success. Rejected
// payloads (server-only names, an unreadable body, an unavailable database)
// store nothing; a consent or anonymous-mode hold stores nothing either.
// The page's measurement helper (lib/shipsite-events.ts) already gates on
// consent and mode and marks probe: 1 for automated browsers; this route
// re-checks the server side and keeps probe, entrance and site_version_id.
const EVENT_NAME = /^[a-z][a-z0-9_]{1,39}$/;
const EVENT_PATH = /^\/[A-Za-z0-9._~\/-]{0,199}$/;
// Only the Worker's own code writes these names (owner-accounts.md, "Events"):
// purchase, refund, paid_task, checkout_started, checkout_completed and their
// checkout_expired / payment_failed siblings. A browser can forge them, so
// POST /api/_site/events refuses them with a 400 and stores nothing.
const SERVER_ONLY_EVENTS = new Set([
  "purchase",
  "refund",
  "paid_task",
  "checkout_started",
  "checkout_completed",
  "checkout_expired",
  "payment_failed",
]);

function jsonError(error, status) {
  return json({ ok: false, error }, status);
}

/** One validated event: {name, path, props, sid}, or null when the body is not one. */
function readEvent(raw) {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const name = raw.name;
  if (typeof name !== "string" || !EVENT_NAME.test(name)) return null;
  if (typeof raw.path !== "string" || !EVENT_PATH.test(raw.path)) return null;
  const props = typeof raw.props === "object" && raw.props !== null && !Array.isArray(raw.props) ? raw.props : {};
  const sid = typeof raw.sid === "string" && /^[0-9a-f]{16}$/.test(raw.sid) ? raw.sid : undefined;
  return { name, path: raw.path, props, sid };
}

export async function events(request, env) {
  const probeHeader = request.headers.get("x-shipsite-probe");
  const qaHeader = request.headers.get("x-shipsite-qa-visit");
  const probe = probeHeader !== null || qaHeader !== null;
  let raw;
  try {
    raw = await request.text();
  } catch {
    // A body the Worker cannot read is never persisted.
    return jsonError("unreadable_body", 400);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return jsonError("invalid_json", 400);
  }
  const list = Array.isArray(parsed?.events) ? parsed.events : Array.isArray(parsed) ? parsed : [parsed];
  const accepted = [];
  for (const item of list) {
    const event = readEvent(item);
    if (!event) return jsonError("invalid_event", 400);
    if (SERVER_ONLY_EVENTS.has(event.name)) return jsonError("server_only_name", 400);
    accepted.push(event);
  }
  if (accepted.length === 0) return jsonError("no_events", 400);
  // The record is this site's own (isolated by its D1 binding). A database the
  // Worker has not been given answers 503: the page's beacon retries, nothing
  // is lost, and no event is acknowledged before it is stored.
  if (!env.DB) return jsonError("database_unavailable", 503);
  const now = new Date().toISOString();
  const buildVersion = String(env.SHIPSITE_EVENT_VERSION || "");
  const rows = [];
  for (const event of accepted) {
    const props = { ...event.props };
    if (probe) props.probe = 1;
    // Retain the flags the plan's data view reads: probe and entrance come
    // from the browser; site_version_id is stamped from the Worker's own
    // build binding, never copied out of visitor input (owner-accounts.md,
    // "Events").
    if ("entrance" in (event.props || {})) props.entrance = event.props.entrance;
    if (buildVersion) props.site_version_id = buildVersion;
    const payload = JSON.stringify({ name: event.name, path: event.path, props, ...(event.sid ? { sid: event.sid } : {}) });
    // owner-accounts.md's "Events" storage contract keeps each event as
    // id, name, path, props, occurrence — the same values the JSON body
    // carries, with occurrence naming the event kind.
    rows.push(`evs_${randomHex(16)}`, event.name, event.path, JSON.stringify(props), event.name, payload, now);
  }
  try {
    const statement = env.DB.prepare(
      `INSERT INTO shipsite_events (id, name, path, props, occurrence, payload, created_at) VALUES ${accepted
        .map(() => "(?, ?, ?, ?, ?, ?, ?)")
        .join(", ")}`
    );
    await statement.bind(...rows).run();
  } catch (error) {
    // Never acknowledge an event the record did not keep.
    console.error("shipsite events: persist failed", error instanceof Error ? error.message : String(error));
    return jsonError("persist_failed", 503);
  }
  return json({ ok: true, stored: accepted.length });
}

// ----------------------------------------------------------------- router --

export async function handleApi(request, _env, _ctx, opts) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method;
  const env = _env;

  if (path === "/api/auth/config" && method === "GET") return authConfig(env);
  if (path === "/api/auth/google/start" && method === "GET") return googleStart(request, env);
  if (path === "/api/auth/google/callback" && method === "GET") return googleCallback(request, env);
  if (path === "/api/auth/me" && method === "GET") return authMe(request, env);
  if (path === "/api/auth/logout" && (method === "POST" || method === "GET")) return authLogout(request, env);

  if (path === "/api/pay/status" && method === "GET") return json(payStatus(env));
  if (path === "/api/pay/plan" && method === "GET") return payPlan(request, env);
  if (path === "/api/pay/checkout" && (method === "GET" || method === "POST")) return payCheckout(request, env);
  if (path === "/api/pay/session" && (method === "GET" || method === "POST")) return paySession(request, env);
  if (path === "/api/pay/restore" && method === "POST") return payRestore(request, env);
  if (path === "/api/pay/return" && method === "GET") return payReturn(request, env);
  if (path === "/api/pay/portal" && (method === "GET" || method === "POST")) return payPortal(request, env);
  if (path === "/api/pay/webhook" && method === "POST") return payWebhook(request, env);
  if (path === "/api/pay/relay") {
    if (method !== "POST") return json({ error: "method_not_allowed" }, 405);
    return payRelay(request, env, opts);
  }

  if (path === "/api/_site/contact" && method === "POST") return contact(request, env);
  if (path === "/api/_site/events" && method === "POST") return events(request, env);

  return json({ error: "not_found" }, 404);
}
