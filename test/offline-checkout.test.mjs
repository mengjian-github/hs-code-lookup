// Offline checkout harness: buildCheckoutRequest and startCheckout against a
// mock provider. No network, no secrets — the request shape and the order's
// durable bindings are what is under test.
import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCheckoutRequest,
  startCheckout,
  metadataFor,
  resolvePlan,
  PLAN_CONTRACT,
  usdToCents,
} from "../backend/pay.mjs";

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

// The approved contract (offline-checkout.json) maps plan -> interval ->
// amount exactly: all four plans, no more, no less.
const APPROVED = {
  plans: [
    { planId: "pro", interval: "month", amountUsd: 9.99 },
    { planId: "pro-annual", interval: "year", amountUsd: 99.9 },
    { planId: "studio", interval: "month", amountUsd: 29.99 },
    { planId: "studio-annual", interval: "year", amountUsd: 299.9 },
  ],
  reject: ["missing_price", "unknown_plan", "wrong_interval"],
};

test("PLAN_CONTRACT matches offline-checkout.json exactly", () => {
  assert.equal(PLAN_CONTRACT.length, APPROVED.plans.length);
  for (const [i, approved] of APPROVED.plans.entries()) {
    const entry = PLAN_CONTRACT[i];
    assert.equal(entry.planId, approved.planId);
    assert.equal(entry.interval, approved.interval);
    assert.equal(usdToCents(entry.amountUsd), usdToCents(approved.amountUsd));
  }
});

const ALL_PRICE_IDS = {
  pro: "price_pro_month",
  "pro-annual": "price_pro_year",
  studio: "price_studio_month",
  "studio-annual": "price_studio_year",
};

test("each approved plan charges its own price at the approved amount", () => {
  for (const approved of APPROVED.plans) {
    const resolved = resolvePlan({ planId: approved.planId, prices: ALL_PRICE_IDS });
    assert.equal(resolved.ok, true, approved.planId);
    assert.equal(resolved.plan.interval, approved.interval);
    assert.equal(usdToCents(resolved.plan.amountUsd), usdToCents(approved.amountUsd));
    assert.equal(resolved.plan.amountCents, usdToCents(approved.amountUsd));
    assert.equal(resolved.plan.priceId, ALL_PRICE_IDS[approved.planId]);
  }
});

test(`a plan without a registered price is rejected (missing_price)`, () => {
  // PRICE_IDS is empty while the site sells nothing.
  assert.deepEqual(resolvePlan({ planId: "pro", prices: {} }), { ok: false, error: "missing_price" });
  assert.deepEqual(resolvePlan({ planId: "studio", prices: {} }), { ok: false, error: "missing_price" });
  // And a partially filled catalog rejects only what lacks a price.
  assert.deepEqual(resolvePlan({ planId: "studio-annual", prices: { pro: "price_x" } }), {
    ok: false,
    error: "missing_price",
  });
});

test("an unknown plan is rejected (unknown_plan)", () => {
  for (const bad of ["", "basic", "pro_monthly", "PRO", "pro ", "free"]) {
    const res = resolvePlan({ planId: bad, prices: ALL_PRICE_IDS });
    assert.equal(res.ok, false, JSON.stringify(bad));
    assert.equal(res.error, "unknown_plan");
  }
});

test("a wrong period is rejected (wrong_interval)", () => {
  assert.deepEqual(resolvePlan({ planId: "pro", period: "year", prices: ALL_PRICE_IDS }), {
    ok: false,
    error: "wrong_interval",
  });
  assert.deepEqual(resolvePlan({ planId: "pro-annual", period: "month", prices: ALL_PRICE_IDS }), {
    ok: false,
    error: "wrong_interval",
  });
  assert.deepEqual(resolvePlan({ planId: "studio", period: "week", prices: ALL_PRICE_IDS }), {
    ok: false,
    error: "wrong_interval",
  });
});

test("buildCheckoutRequest rejects the same three ways resolvePlan does", () => {
  assert.deepEqual(buildCheckoutRequest({ planId: "pro", prices: {}, origin: "https://s.example" }), {
    ok: false,
    error: "missing_price",
  });
  assert.deepEqual(buildCheckoutRequest({ planId: "nope", prices: ALL_PRICE_IDS, origin: "https://s.example" }), {
    ok: false,
    error: "unknown_plan",
  });
  assert.deepEqual(
    buildCheckoutRequest({ planId: "pro", period: "year", prices: ALL_PRICE_IDS, origin: "https://s.example" }),
    { ok: false, error: "wrong_interval" }
  );
});

test("subscription checkouts carry metadata on subscription_data and payment mode follows the interval", () => {
  for (const approved of APPROVED.plans) {
    const built = buildCheckoutRequest({ planId: approved.planId, prices: ALL_PRICE_IDS, origin: "https://s.example" });
    assert.equal(built.ok, true, approved.planId);
    assert.equal(built.mode, "subscription", approved.planId);
    assert.deepEqual(built.request.subscription_data?.metadata, built.metadata);
    assert.equal(built.request.metadata.shipsite_tier_id, built.plan.tier);
    assert.equal(built.request.line_items[0].price, ALL_PRICE_IDS[approved.planId]);
    assert.equal(built.request.line_items[0].quantity, 1);
    assert.equal(built.request.currency, "usd");
  }
});

test("the Pro intro is a first-purchase-only coupon, never a base-price change", () => {
  const built = buildCheckoutRequest({ planId: "pro", prices: ALL_PRICE_IDS, origin: "https://s.example" });
  assert.equal(built.plan.amountCents, usdToCents(9.99));
  // The discount carries only the code; first-time-only and one-period limits
  // live on the promotion code / coupon objects on Stripe.
  assert.deepEqual(built.request.discounts, [{ promotion_code: "shipsite-pro-intro" }]);
  // No intro on any other plan.
  for (const planId of ["pro-annual", "studio", "studio-annual"]) {
    const other = buildCheckoutRequest({ planId, prices: ALL_PRICE_IDS, origin: "https://s.example" });
    assert.equal(other.request.discounts, undefined, planId);
  }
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
