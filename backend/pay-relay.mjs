// POST /api/pay/relay: Shipsite's relay of this project's payment events.
//
// The relay is an authenticated channel, not a public one: every request has to
// carry a fresh Stripe-Signature over `timestamp.rawBody` signed with the
// owner's OWNER_RELAY_SECRET, checked in constant time. Without that secret
// nothing is accepted — not a probe, not an event — and nothing is written.
//
// A probe only proves the relay reaches this project on this host; it answers
// 204 with X-Shipsite-Relay-Host and never touches business data. A real event
// has to be live mode, name this project, and match a durable order the site
// saved before the redirect: purchaser, plan, currency and amount all have to
// agree, or it is rejected. Fulfillment is the one path in ./pay.mjs shared
// with the direct webhook, so a payment is granted once across both.

import { applyPayEvent, normalizePaidEvent, readHost, readProjectId, readType, sha256Hex } from "./pay.mjs";

export const RELAY_PROBE_TYPE = "shipsite.relay.probe";
// A signature older than this is refused: a captured header cannot be replayed
// later, which is what "fresh" means here.
export const RELAY_TOLERANCE_SECONDS = 300;

function relayJson(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

export function parseSignatureHeader(header) {
  const parts = Object.create(null);
  for (const piece of String(header || "").split(",")) {
    const eq = piece.indexOf("=");
    if (eq > 0) parts[piece.slice(0, eq).trim()] = piece.slice(eq + 1).trim();
  }
  return parts;
}

// Constant-time compare of two hex digests of equal length.
function timingSafeEqualHex(expected, provided) {
  if (typeof expected !== "string" || typeof provided !== "string" || expected.length !== provided.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) diff |= expected.charCodeAt(i) ^ provided.charCodeAt(i);
  return diff === 0;
}

// Stripe's scheme: `t=<unix seconds>,v1=<hex>` where v1 is
// HMAC-SHA256(secret, `${t}.${rawBody}`).
export async function verifyRelaySignature(rawBody, header, secret, nowSeconds) {
  if (!secret) return false;
  const parts = parseSignatureHeader(header);
  const timestamp = Number(parts.t);
  const provided = String(parts.v1 || "").toLowerCase();
  if (!Number.isFinite(timestamp) || timestamp <= 0) return false;
  if (!/^[0-9a-f]{64}$/.test(provided)) return false;
  const now = Number.isFinite(nowSeconds) ? nowSeconds : Math.floor(Date.now() / 1000);
  if (Math.abs(now - timestamp) > RELAY_TOLERANCE_SECONDS) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(String(secret)),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const digest = await crypto.subtle.sign("HMAC", key, encoder.encode(`${timestamp}.${rawBody}`));
  const expected = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return timingSafeEqualHex(expected, provided);
}

// The host a probe answers for is the host the relay call itself arrives on
// (the Worker's own request origin), with the site's configured production
// origin as the fallback for an offline caller that cannot know it.
export function relayHostFor(env, origin) {
  // The hostname a probe answers for is the site's configured production
  // origin (never a value the probe itself supplies), falling back to the
  // host the relay call arrives on. Scheme and trailing path are stripped:
  // both sides compare a bare hostname, no scheme and no path.
  const configured = String(env?.NEXT_PUBLIC_SITE_URL || "").trim();
  const source = configured || String(origin || "").trim();
  try {
    return new URL(source).hostname.toLowerCase();
  } catch {
    return source.replace(/^https?:\/\//i, "").replace(/\/.*$/, "").toLowerCase();
  }
}

export async function handleRelay({ rawBody, signature, env, store, nowSeconds, now, origin = "" }) {
  const secret = String(env?.OWNER_RELAY_SECRET || "");
  // Fail closed: with no owner secret there is nothing to verify against, so
  // every request is refused before it can read or write anything.
  if (!secret) return relayJson(403, { error: "relay_secret_missing" });

  const valid = await verifyRelaySignature(rawBody, signature, secret, nowSeconds);
  if (!valid) return relayJson(403, { error: "relay_signature_invalid" });

  let payload;
  try {
    payload = JSON.parse(String(rawBody));
  } catch {
    return relayJson(400, { error: "relay_invalid_body" });
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return relayJson(400, { error: "relay_invalid_body" });
  }

  const expectedProject = String(env?.SHIPSITE_PROJECT_ID || "");
  const project = readProjectId(payload);
  const type = readType(payload);

  if (type === RELAY_PROBE_TYPE) {
    // A probe answers for this project on this host only, and answers before
    // any store call: it never reads or writes business data.
    if (!expectedProject || project !== expectedProject) {
      return relayJson(403, { error: "relay_project_mismatch" });
    }
    const expectedHost = relayHostFor(env, origin);
    // The probe's own host field is compared as a bare hostname too: a caller
    // that sends a scheme or a path means the same bare host, and neither is
    // inferred from anything else in the probe body.
    const probeHost = String(readHost(payload) || "")
      .replace(/^https?:\/\//i, "")
      .replace(/\/.*$/, "")
      .toLowerCase();
    if (probeHost !== expectedHost) return relayJson(403, { error: "relay_host_mismatch" });
    return new Response(null, { status: 204, headers: { "x-shipsite-relay-host": expectedHost } });
  }

  if (!expectedProject || project !== expectedProject) {
    return relayJson(403, { error: "relay_project_mismatch" });
  }

  const digest = await sha256Hex(rawBody);
  const event = normalizePaidEvent(payload, { projectId: expectedProject, digest });
  if (event.error) {
    // A mismatch is refused, not retried: 403 for anything that says "this is
    // not ours", 400 for a body we cannot read.
    const status = event.error === "project_mismatch" ? 403 : 400;
    return relayJson(status, { error: `relay_${event.error}` });
  }

  // Live mode only: a test-mode event never grants anything here.
  if (event.livemode !== true) return relayJson(403, { error: "relay_not_live_mode" });

  let result;
  try {
    result = await applyPayEvent(store, event, { source: "relay", now: Number(now) || Date.now() });
  } catch {
    // No store, or the schema this repair adds is not applied yet: refuse
    // rather than guess. A rejection never grants and never 5xx's.
    return relayJson(403, { error: "relay_database_unavailable" });
  }

  if (result.status === "rejected") return relayJson(403, { error: result.error });
  if (result.status === "replayed" || result.status === "duplicate") {
    return relayJson(200, { received: true, replayed: true, order_id: result.order_id, kind: result.kind });
  }
  return relayJson(200, {
    received: true,
    applied: true,
    kind: event.kind,
    order_id: event.orderId,
    entitlement: result.entitlement,
  });
}
