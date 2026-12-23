// Pay relay offline tests: signature verification, probe and event handling
// against an in-memory store. No network, no D1, no secrets read from disk.
import test from "node:test";
import assert from "node:assert/strict";
import { handleRelay, verifyRelaySignature, RELAY_PROBE_TYPE } from "../backend/pay-relay.mjs";
import { applyPayEvent, normalizePaidEvent } from "../backend/pay.mjs";

const SECRET = "whsec_test_secret";
const PROJECT = "proj_relay";
const ORIGIN = "https://site.example";
const NOW = 1_800_000_000;

const env = { OWNER_RELAY_SECRET: SECRET, SHIPSITE_PROJECT_ID: PROJECT };

function memoryStore() {
  const orders = new Map();
  const events = new Map();
  const dedupe = new Map();
  return {
    orders,
    async insertOrder(order) {
      orders.set(order.id, { ...order });
    },
    async getOrder(id) {
      return orders.get(id) || null;
    },
    async patchOrder(id, patch) {
      orders.set(id, { ...orders.get(id), ...patch });
    },
    async recordEvent(event) {
      if (events.has(event.event_id)) return { fresh: false, reason: "replay" };
      if (dedupe.has(event.dedupe_key)) return { fresh: false, reason: "duplicate" };
      events.set(event.event_id, event);
      dedupe.set(event.dedupe_key, event.event_id);
      return { fresh: true };
    },
  };
}

async function sign(rawBody, at = NOW, secret = SECRET) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${at}.${rawBody}`));
  const v1 = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `t=${at},v1=${v1}`;
}

test("verifyRelaySignature accepts a fresh correct signature and refuses replay or a wrong secret", async () => {
  const body = "hello";
  const header = await sign(body, NOW);
  assert.equal(await verifyRelaySignature(body, header, SECRET, NOW), true);
  // Captured 10 minutes ago is refused.
  assert.equal(await verifyRelaySignature(body, header, SECRET, NOW + 601), false);
  assert.equal(await verifyRelaySignature(body, header, "whsec_other", NOW), false);
  assert.equal(await verifyRelaySignature(body + "x", header, SECRET, NOW), false);
});

test("handleRelay probe answers 204 for this project on the calling host and never touches the store", async () => {
  const store = memoryStore();
  const rawBody = JSON.stringify({
    id: "evt_probe_1",
    type: RELAY_PROBE_TYPE,
    project: PROJECT,
    host: ORIGIN,
  });
  const res = await handleRelay({
    rawBody,
    signature: await sign(rawBody),
    env,
    store,
    nowSeconds: NOW,
    now: NOW * 1000,
    origin: ORIGIN,
  });
  assert.equal(res.status, 204);
  assert.equal(res.headers.get("x-shipsite-relay-host"), "site.example");
  assert.equal(store.orders.size, 0, "probe writes nothing");
});

test("handleRelay probe refuses another host or project", async () => {
  const mk = async (host, project) => {
    const rawBody = JSON.stringify({ id: "evt_probe", type: RELAY_PROBE_TYPE, project, host });
    return { rawBody, signature: await sign(rawBody) };
  };
  const otherHost = await mk("https://elsewhere.example", PROJECT);
  const resHost = await handleRelay({ ...otherHost, env, store: memoryStore(), nowSeconds: NOW, origin: ORIGIN });
  assert.equal(resHost.status, 403);
  const otherProject = await mk(ORIGIN, "proj_other");
  const resProject = await handleRelay({ ...otherProject, env, store: memoryStore(), nowSeconds: NOW, origin: ORIGIN });
  assert.equal(resProject.status, 403);
});

test("handleRelay refuses an unsigned or stale-signed request before any store call", async () => {
  const store = memoryStore();
  const rawBody = JSON.stringify({ type: "shipsite.relay.checkout_completed", order_id: "ord_1" });
  const resUnsigned = await handleRelay({ rawBody, signature: "", env, store, nowSeconds: NOW, origin: ORIGIN });
  assert.equal(resUnsigned.status, 403);
  const resStale = await handleRelay({
    rawBody,
    signature: await sign(rawBody, NOW - 400),
    env,
    store,
    nowSeconds: NOW,
    origin: ORIGIN,
  });
  assert.equal(resStale.status, 403);
  assert.equal(store.orders.size, 0);
});

test("a live payment event for a saved order fulfills exactly once, then replays as once-only", async () => {
  const store = memoryStore();
  await store.insertOrder({
    id: "ord_live_1",
    project_id: PROJECT,
    email: "buyer@example.test",
    tier: "pro",
    amount_cents: 999,
    currency: "usd",
    period: "month",
    price_id: "price_pro_month",
    payment_mode: "subscription",
    mode: "live",
    status: "pending",
  });
  const rawBody = JSON.stringify({
    id: "evt_pay_1",
    type: "checkout.session.completed",
    livemode: true,
    project: PROJECT,
    host: ORIGIN,
    data: {
      object: {
        amount_total: 999,
        currency: "usd",
        customer_details: { email: "buyer@example.test" },
        metadata: {
          shipsite_order_id: "ord_live_1",
          shipsite_project_id: PROJECT,
          shipsite_tier_id: "pro",
          shipsite_period: "month",
        },
      },
    },
  });
  const event = normalizePaidEvent(JSON.parse(rawBody), { projectId: PROJECT });
  assert.ok(!event.error, event.error);
  const first = await applyPayEvent(store, event, { source: "relay", now: NOW * 1000 });
  assert.equal(first.status, "fulfilled");
  assert.equal(first.entitlement, "pro");
  const again = await applyPayEvent(store, event, { source: "relay", now: NOW * 1000 });
  assert.equal(again.status, "replayed");
  const saved = await store.getOrder("ord_live_1");
  assert.equal(saved.status, "active");
});

test("a test-mode event or an unknown order is rejected, never granted", async () => {
  const store = memoryStore();
  const testEvent = normalizePaidEvent({
    id: "evt_test_1",
    type: "checkout.session.completed",
    livemode: false,
    data: { object: { amount_total: 999, currency: "usd", metadata: { shipsite_order_id: "ord_none" } } },
  });
  assert.equal(testEvent.mode, "test");
  const res = await applyPayEvent(store, testEvent, { now: NOW * 1000 });
  assert.equal(res.status, "rejected");
  assert.match(res.error, /order_not_found|mode/);
});
