// Offline checkout harness: buildCheckoutRequest and startCheckout against a
// mock provider. No network, no secrets — the request shape and the order's
// durable bindings are what is under test.
//
// The approved pricing contract is read from .shipsite/plan/offline-checkout.json.
// Empty or missing plans allow rejection tests only; mapping tests run only
// when the plan file lists approved plans. The file is never copied or shipped.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  buildCheckoutRequest,
  startCheckout,
  metadataFor,
  resolvePlan,
  PLAN_CONTRACT,
  usdToCents,
} from "../backend/pay.mjs";

const CONTRACT_FILE = fileURLToPath(new URL("../.shipsite/plan/offline-checkout.json", import.meta.url));
let contract = { plans: [], reject: ["missing_price", "unknown_plan", "wrong_interval"] };
try {
  const parsed = JSON.parse(readFileSync(CONTRACT_FILE, "utf8"));
  if (parsed && typeof parsed === "object") contract = parsed;
} catch {
  // Missing plan fixture: rejection tests only.
}
const approvedPlans = Array.isArray(contract.plans)
  ? contract.plans
      .filter((plan) => plan && typeof plan.planId === "string" && plan.planId.length > 0)
      .map((plan) => ({
        planId: plan.planId,
        interval: typeof plan.interval === "string" ? plan.interval : typeof plan.period === "string" ? plan.period : "",
        amountUsd: Number(plan.amountUsd),
      }))
  : [];
const hasPlans = approvedPlans.length > 0;

// Test fixture prices (not credentials): one stable price id per approved plan.
const fixturePriceId = (planId) => `price_test_${planId.replace(/[^a-z0-9]/gi, "_").toLowerCase()}`;
const fixturePrices = Object.fromEntries(approvedPlans.map((plan) => [plan.planId, fixturePriceId(plan.planId)]));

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
    async recordEvent() {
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
    async createCheckoutSession() {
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

// --- Approved contract mapping (only when offline-checkout.json lists plans) ---

test(
  "PLAN_CONTRACT matches offline-checkout.json exactly",
  { skip: hasPlans ? false : "offline-checkout.json lists no approved plans: rejection tests only" },
  () => {
    assert.equal(PLAN_CONTRACT.length, approvedPlans.length);
    for (const approved of approvedPlans) {
      const entry = PLAN_CONTRACT.find((row) => row.planId === approved.planId);
      assert.ok(entry, `missing contract entry ${approved.planId}`);
      assert.equal(entry.interval, approved.interval, approved.planId);
      assert.equal(usdToCents(entry.amountUsd), usdToCents(approved.amountUsd), approved.planId);
    }
  }
);

test(
  "each approved plan charges its exact price, interval, amount and metadata through a captured mock provider",
  { skip: hasPlans ? false : "offline-checkout.json lists no approved plans: rejection tests only" },
  async () => {
    for (const approved of approvedPlans) {
      const captured = [];
      const provider = {
        async createCheckoutSession(request) {
          captured.push(request);
          return { id: `cs_test_${approved.planId}`, url: "https://pay.example/session/mock" };
        },
      };
      const store = memoryStore();
      const res = await startCheckout({
        store,
        provider,
        planId: approved.planId,
        period: approved.interval,
        prices: fixturePrices,
        projectId: "proj_1",
        orderId: `ord_${approved.planId}`,
        email: "buyer@example.test",
        origin: "https://site.example",
        mode: "test",
      });
      assert.equal(res.ok, true, approved.planId);
      assert.equal(captured.length, 1, `${approved.planId}: one provider request`);
      const request = captured[0];
      assert.equal(request.mode, "subscription", approved.planId);
      assert.equal(request.currency, "usd", approved.planId);
      assert.equal(request.line_items[0].price, fixturePriceId(approved.planId), approved.planId);
      assert.equal(request.line_items[0].quantity, 1, approved.planId);
      assert.equal(request.metadata.shipsite_tier_id, approved.planId, approved.planId);
      assert.equal(request.metadata.shipsite_period, approved.interval, approved.planId);
      assert.equal(request.metadata.shipsite_project_id, "proj_1", approved.planId);
      assert.deepEqual(request.subscription_data?.metadata, request.metadata, approved.planId);
      const expectedCents = usdToCents(approved.amountUsd);
      assert.equal(res.plan.amountCents, expectedCents, approved.planId);
      assert.equal(res.order.amount_cents, expectedCents, approved.planId);
      assert.equal(res.order.period, approved.interval, approved.planId);
      assert.equal(res.order.currency, "usd", approved.planId);
      const saved = await store.getOrder(res.order.id);
      assert.equal(saved.amount_cents, expectedCents, approved.planId);
      assert.equal(saved.price_id, fixturePriceId(approved.planId), approved.planId);
    }
  }
);

test(
  "the Pro intro is a first-purchase-only coupon, never a base-price change",
  { skip: hasPlans && approvedPlans.some((plan) => plan.planId === "pro") ? false : "no Pro plan in offline-checkout.json" },
  () => {
    const built = buildCheckoutRequest({ planId: "pro", prices: fixturePrices, origin: "https://s.example" });
    assert.equal(built.ok, true);
    assert.equal(built.plan.amountCents, usdToCents(9.99));
    // The discount carries only the code; first-time-only and one-period limits
    // live on the promotion code / coupon objects on Stripe.
    assert.deepEqual(built.request.discounts, [{ promotion_code: "shipsite-pro-intro" }]);
    // No intro on any other plan.
    for (const planId of ["pro-annual", "studio", "studio-annual"]) {
      if (!(planId in fixturePrices)) continue;
      const other = buildCheckoutRequest({ planId, prices: fixturePrices, origin: "https://s.example" });
      assert.equal(other.request.discounts, undefined, planId);
    }
  }
);

// --- Rejection tests: always run, even with no approved plans ---

test("a plan without a registered price is rejected (missing_price)", () => {
  assert.deepEqual(resolvePlan({ planId: "pro", prices: {} }), { ok: false, error: "missing_price" });
  assert.deepEqual(resolvePlan({ planId: "studio", prices: {} }), { ok: false, error: "missing_price" });
  assert.deepEqual(resolvePlan({ planId: "studio-annual", prices: { pro: "price_x" } }), {
    ok: false,
    error: "missing_price",
  });
});

test("an unknown plan is rejected (unknown_plan)", () => {
  for (const bad of ["", "basic", "pro_monthly", "PRO", "pro ", "free"]) {
    const res = resolvePlan({ planId: bad, prices: PRICES });
    assert.equal(res.ok, false, JSON.stringify(bad));
    assert.equal(res.error, "unknown_plan");
  }
});

test("a wrong period is rejected (wrong_interval)", () => {
  assert.deepEqual(resolvePlan({ planId: "pro", period: "year", prices: PRICES }), {
    ok: false,
    error: "wrong_interval",
  });
  assert.deepEqual(resolvePlan({ planId: "pro-annual", period: "month", prices: PRICES }), {
    ok: false,
    error: "wrong_interval",
  });
  assert.deepEqual(resolvePlan({ planId: "studio", period: "week", prices: PRICES }), {
    ok: false,
    error: "wrong_interval",
  });
});

test("buildCheckoutRequest rejects the same three ways resolvePlan does", () => {
  assert.deepEqual(buildCheckoutRequest({ planId: "pro", prices: {}, origin: "https://s.example" }), {
    ok: false,
    error: "missing_price",
  });
  assert.deepEqual(buildCheckoutRequest({ planId: "nope", prices: PRICES, origin: "https://s.example" }), {
    ok: false,
    error: "unknown_plan",
  });
  assert.deepEqual(
    buildCheckoutRequest({ planId: "pro", period: "year", prices: PRICES, origin: "https://s.example" }),
    { ok: false, error: "wrong_interval" }
  );
});

test("startCheckout rejects unknown plans, wrong periods and missing prices before calling the provider", async () => {
  const cases = [
    { params: { planId: "nope", prices: PRICES }, error: "unknown_plan" },
    { params: { planId: "pro", period: "year", prices: PRICES }, error: "wrong_interval" },
    { params: { planId: "pro", prices: {} }, error: "missing_price" },
  ];
  for (const { params, error } of cases) {
    const store = memoryStore();
    const calls = [];
    const provider = {
      async createCheckoutSession(request) {
        calls.push(request);
        return { id: "cs_never", url: "https://pay.example/never" };
      },
    };
    const res = await startCheckout({
      store,
      provider,
      ...params,
      projectId: "proj_1",
      email: "buyer@example.test",
      origin: "https://site.example",
    });
    assert.equal(res.ok, false, error);
    assert.equal(res.error, error);
    assert.equal(calls.length, 0, `${error}: provider never called`);
    assert.equal(store.orders.size, 0, `${error}: no order persisted`);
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
