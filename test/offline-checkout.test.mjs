// Offline checkout harness: buildCheckoutRequest and startCheckout against a
// mock provider. No network, no secrets — the request shape and the order's
// durable bindings are what is under test.
import test from "node:test";
import assert from "node:assert/strict";
import { buildCheckoutRequest, startCheckout, metadataFor } from "../backend/pay.mjs";

// resolvePlan looks prices up by plan id, matching the module's contract.
const PRICES = { pro: "price_pro_month" };

function memoryStore() {
  const orders = new Map();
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
      return { fresh: true };
    },
  };
}

test("buildCheckoutRequest stamps project, order, tier and period metadata", () => {
  const built = buildCheckoutRequest({
    planId: "pro",
    period: "month",
    prices: PRICES,
    projectId: "proj_1",
    orderId: "ord_1",
    email: "buyer@example.test",
    origin: "https://site.example",
  });
  assert.equal(built.ok, true);
  assert.equal(built.request.metadata.shipsite_project_id, "proj_1");
  assert.equal(built.request.metadata.shipsite_order_id, "ord_1");
  assert.equal(built.request.metadata.shipsite_tier_id, "pro");
  assert.ok(built.request.metadata.shipsite_period);
  assert.equal(built.request.success_url, "https://site.example/api/pay/return?session_id={CHECKOUT_SESSION_ID}");
  assert.equal(built.request.cancel_url, "https://site.example/pricing/");
  // The origin is never guessed: no hard-coded host anywhere in the URLs.
  assert.ok(!JSON.stringify(built.request).includes("hscode-lookup.com"));
});

test("buildCheckoutRequest refuses to run without an origin", () => {
  const built = buildCheckoutRequest({ planId: "pro", period: "month", prices: PRICES, origin: "" });
  assert.deepEqual(built, { ok: false, error: "missing_origin" });
});

test("startCheckout persists the order before the provider is asked", async () => {
  const store = memoryStore();
  const calls = [];
  const provider = {
    async createCheckoutSession(request) {
      calls.push(request);
      // The provider failing must not lose the saved order.
      throw new Error("provider_down");
    },
  };
  const res = await startCheckout({
    store,
    provider,
    planId: "pro",
    period: "month",
    prices: PRICES,
    projectId: "proj_1",
    email: "buyer@example.test",
    origin: "https://site.example",
    mode: "test",
    now: 1000,
  });
  // The provider threw, so there is no session — but the order exists.
  assert.equal(calls.length, 1);
  const saved = await store.getOrder(res.order.id);
  assert.ok(saved, "order persisted before redirect");
  assert.equal(saved.status, "pending");
  assert.equal(saved.project_id, "proj_1");
  assert.equal(saved.tier, "pro");
  assert.equal(saved.currency, "usd");
  assert.equal(saved.amount_cents, res.order.amount_cents);
  assert.equal(saved.period, "month");
  assert.equal(saved.mode, "test");
});

test("startCheckout returns the provider session once the order is saved", async () => {
  const store = memoryStore();
  const provider = {
    async createCheckoutSession(request) {
      return { id: "cs_test_1", url: "https://pay.example/session/cs_test_1" };
    },
  };
  const res = await startCheckout({
    store,
    provider,
    planId: "pro",
    period: "month",
    prices: PRICES,
    projectId: "proj_1",
    origin: "https://site.example",
  });
  assert.equal(res.ok, true);
  assert.equal(res.session.id, "cs_test_1");
  assert.ok(await store.getOrder(res.order.id));
});

test("metadataFor carries the bindings fulfillment matches on", () => {
  const meta = metadataFor({
    projectId: "proj_1",
    orderId: "ord_9",
    tier: "pro",
    period: "month",
    priceId: "price_pro_month",
    paymentMode: "subscription",
  });
  assert.equal(meta.shipsite_project_id, "proj_1");
  assert.equal(meta.shipsite_order_id, "ord_9");
  assert.equal(meta.shipsite_tier_id, "pro");
});
