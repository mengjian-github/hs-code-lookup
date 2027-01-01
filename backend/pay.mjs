// The payment contract, checkout construction and the single fulfillment path
// for HS Code Lookup.
//
// The site launches free-first: no price is registered with the payment
// platform, no page carries a checkout control and `/api/pay/checkout` still
// answers its documented `payments_not_connected`. What lives here is the
// mapping the owner approved (plan -> period -> amount -> payment mode), the
// metadata every Stripe object is stamped with, and the fulfillment shared by
// the direct webhook and the Shipsite relay, so one payment is granted exactly
// once no matter which path carries it. Nothing here calls the network: the
// provider is injected, and `test/offline-checkout.test.mjs` proves the
// mapping against .shipsite/plan/offline-checkout.json.

export const CURRENCY = "usd";

// Approved pricing: .shipsite/plan/pricing.md and
// .shipsite/plan/offline-checkout.json. Amounts are US dollars; the provider
// charges cents, so `amountCents` is derived with one rounding rule here and
// never any other way.
export const PLAN_CONTRACT = Object.freeze([
  Object.freeze({ planId: "pro", interval: "month", amountUsd: 9.99, tier: "pro" }),
  Object.freeze({ planId: "pro-annual", interval: "year", amountUsd: 99.9, tier: "pro" }),
  Object.freeze({ planId: "studio", interval: "month", amountUsd: 29.99, tier: "studio" }),
  Object.freeze({ planId: "studio-annual", interval: "year", amountUsd: 299.9, tier: "studio" }),
]);

// Intro pricing: a new customer's first month of Pro costs $1 and then the
// regular price (pricing.md). It is a first purchase only, so the promotion
// code carries Stripe's `restrictions.first_time_transaction` and lasts one
// billing period — a buyer who cancels does not get it again.
export const INTRO_OFFER = Object.freeze({
  planId: "pro",
  interval: "month",
  amountUsd: 1,
  billingPeriods: 1,
  firstPurchaseOnly: true,
  promotionCode: "shipsite-pro-intro",
});

// No product is registered while the site sells nothing, so there is no price
// id to charge with. A plan without one is rejected rather than charged at an
// amount nobody agreed to; the offline harness fills this map with a test
// double and nothing ships a placeholder id.
export const PRICE_IDS = Object.freeze({});

export function usdToCents(amountUsd) {
  return Math.round(Number(amountUsd) * 100);
}

// Recurring plans charge as a subscription; a one-time pack charges as a
// payment. Anything without a recurring interval is a pack.
export function paymentModeFor(plan) {
  const interval = String(plan?.interval ?? "").toLowerCase();
  return ["day", "week", "month", "year"].includes(interval) ? "subscription" : "payment";
}

function asString(value) {
  if (value === undefined || value === null) return "";
  return String(value).trim();
}

function pick(...values) {
  for (const value of values) {
    const text = asString(value);
    if (text) return text;
  }
  return "";
}

// `prices` maps a plan id to the provider price id it charges with. It is empty
// by default: with no catalog there is no price, and a plan without a price is
// rejected (`missing_price`) instead of charged.
export function resolvePlan({ planId, period, prices = PRICE_IDS, contract = PLAN_CONTRACT }) {
  // The plan id must match the contract exactly: no trimming, no case
  // folding. "pro " or "PRO" is not a plan in the catalog.
  const wanted = planId === undefined || planId === null ? "" : String(planId);
  const plan = contract.find((entry) => entry.planId === wanted);
  if (!plan) return { ok: false, error: "unknown_plan" };
  const wantedPeriod = asString(period);
  if (wantedPeriod && wantedPeriod !== plan.interval) return { ok: false, error: "wrong_interval" };
  if (!Number.isFinite(Number(plan.amountUsd))) return { ok: false, error: "missing_price" };
  const priceId = asString(prices?.[plan.planId]);
  if (!priceId) return { ok: false, error: "missing_price" };
  return {
    ok: true,
    plan: { ...plan, amountCents: usdToCents(plan.amountUsd), priceId },
  };
}

// The project id and the order ride on the object the payment creates, not only
// on the checkout session: a subscription or a PaymentIntent that outlives the
// session still says which project and which order it belongs to.
export function metadataFor({ projectId, orderId, tier, period, priceId, paymentMode }) {
  return {
    shipsite_project_id: asString(projectId),
    shipsite_order_id: asString(orderId),
    shipsite_tier_id: asString(tier),
    shipsite_period: asString(period),
    shipsite_price_id: asString(priceId),
    shipsite_payment_mode: asString(paymentMode),
  };
}

function introApplies(plan, intro, firstPurchase) {
  if (!firstPurchase || !intro?.firstPurchaseOnly) return false;
  return plan.planId === intro.planId && plan.interval === intro.interval;
}

// The provider request for one checkout, built from the approved contract.
// `origin` is the site's own origin, so the return and cancel URLs can never be
// pointed somewhere else by a caller.
export function buildCheckoutRequest({
  planId,
  period,
  prices = PRICE_IDS,
  contract = PLAN_CONTRACT,
  projectId = "",
  orderId = "",
  email = "",
  origin = "",
  firstPurchase = true,
  intro = INTRO_OFFER,
}) {
  // The origin is the caller's own request origin — never a hard-coded host.
  // Without it the return and cancel URLs would point somewhere else, so the
  // request is refused before anything else is resolved.
  if (!asString(origin)) return { ok: false, error: "missing_origin" };
  const resolved = resolvePlan({ planId, period, prices, contract });
  if (!resolved.ok) return resolved;
  const plan = resolved.plan;
  const mode = paymentModeFor(plan);
  const metadata = metadataFor({
    projectId,
    orderId,
    tier: plan.tier,
    period: plan.interval,
    priceId: plan.priceId,
    paymentMode: mode,
  });
  const request = {
    mode,
    currency: CURRENCY,
    line_items: [{ price: plan.priceId, quantity: 1 }],
    metadata,
    success_url: `${origin}/api/pay/return?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/pricing/`,
    allow_promotion_codes: false,
  };
  if (email) request.customer_email = email;
  if (mode === "subscription") request.subscription_data = { metadata };
  else request.payment_intent_data = { metadata };
  // The first-time and one-period limits live on the promotion code itself in
  // Stripe (restrictions.first_time_transaction on the code, duration=once on
  // its coupon); a checkout discount carries only the code reference.
  if (introApplies(plan, intro, firstPurchase)) {
    // A checkout session takes one or the other: with a discount applied the
    // visitor-code switch must be absent, or Stripe rejects the session.
    delete request.allow_promotion_codes;
    request.discounts = [{ promotion_code: intro.promotionCode }];
  }
  return { ok: true, plan, mode, metadata, request, orderId };
}

export function randomId(prefix = "ord") {
  const buf = new Uint8Array(16);
  crypto.getRandomValues(buf);
  const hex = [...buf].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${prefix}_${hex}`;
}

// Persist the opaque order, then ask the provider for the hosted session: the
// order exists before the visitor is redirected, so a return URL on its own
// can never stand in for a payment.
export async function startCheckout({
  store,
  provider,
  planId,
  period,
  prices = PRICE_IDS,
  contract = PLAN_CONTRACT,
  projectId = "",
  orderId = "",
  email = "",
  origin = "",
  mode = "test",
  firstPurchase = true,
  intro = INTRO_OFFER,
  now = Date.now(),
}) {
  const id = asString(orderId) || randomId("ord");
  const built = buildCheckoutRequest({
    planId,
    period,
    prices,
    contract,
    projectId,
    orderId: id,
    email,
    origin,
    firstPurchase,
    intro,
  });
  if (!built.ok) return built;
  const order = {
    id,
    project_id: asString(projectId),
    email: asString(email),
    tier: built.plan.tier,
    amount_cents: built.plan.amountCents,
    currency: CURRENCY,
    period: built.plan.interval,
    price_id: built.plan.priceId,
    payment_mode: built.mode,
    mode: asString(mode),
    status: "pending",
    created_at: now,
    updated_at: now,
  };
  await store.insertOrder(order);
  try {
    const session = await provider.createCheckoutSession(built.request);
    return { ok: true, order, request: built.request, session };
  } catch (error) {
    // The order stays pending: a provider outage loses nothing, and a later
    // webhook for this order can still fulfill it.
    return { ok: false, error: "provider_error", order, request: built.request };
  }
}

// ------------------------------------------------------------------ events --

export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text)));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function readType(payload) {
  if (!payload || typeof payload !== "object") return "";
  return pick(payload.type, payload.event_type, payload.event?.type, payload.kind);
}

export function readData(payload) {
  if (!payload || typeof payload !== "object") return {};
  const nested = payload.data?.object ?? payload.data ?? payload.event?.data?.object ?? payload.event?.data;
  return nested && typeof nested === "object" ? nested : {};
}

export function readProjectId(payload) {
  if (!payload || typeof payload !== "object") return "";
  const data = readData(payload);
  return pick(
    payload.project,
    payload.project_id,
    payload.projectId,
    payload.shipsite_project_id,
    payload.metadata?.shipsite_project_id,
    data.metadata?.shipsite_project_id,
    payload.data?.object?.metadata?.shipsite_project_id
  );
}

export function readHost(payload) {
  if (!payload || typeof payload !== "object") return "";
  const data = readData(payload);
  return pick(payload.host, payload.site, payload.metadata?.site_host, data.metadata?.site_host);
}

function readLivemode(payload) {
  if (!payload || typeof payload !== "object") return false;
  return (
    payload.livemode === true ||
    payload.event?.livemode === true ||
    payload.data?.livemode === true ||
    payload.data?.object?.livemode === true
  );
}

function readAmountCents(payload, data) {
  const direct = data.amount_cents ?? data.amountCents ?? payload.amount_cents ?? payload.amountCents;
  if (direct !== undefined && direct !== null && direct !== "") {
    const n = Number(direct);
    if (Number.isFinite(n) && n > 0) return Math.round(n);
  }
  const dollars = data.amount_usd ?? data.amountUsd ?? payload.amount_usd ?? payload.amountUsd;
  if (dollars !== undefined && dollars !== null && dollars !== "") {
    const n = Number(dollars);
    if (Number.isFinite(n) && n > 0) return Math.round(n * 100);
  }
  const providerAmount =
    data.amount_total ??
    data.amount_paid ??
    data.amount_refunded ??
    data.amount ??
    payload.data?.object?.amount_total ??
    payload.data?.object?.amount_paid ??
    payload.data?.object?.amount_refunded;
  if (providerAmount !== undefined && providerAmount !== null && providerAmount !== "") {
    const n = Number(providerAmount);
    if (Number.isFinite(n) && n > 0) return Math.round(n);
  }
  return NaN;
}

const PAYMENT_TYPES = new Set(["shipsite.relay.checkout_completed", "checkout.session.completed"]);
const RENEWAL_TYPES = new Set(["shipsite.relay.renewal_paid"]);
const AMBIGUOUS_PAID_TYPES = new Set(["shipsite.relay.invoice_paid", "invoice.paid"]);
const REFUND_TYPES = new Set(["shipsite.relay.refunded", "charge.refunded", "invoice.refunded"]);
const CANCEL_TYPES = new Set([
  "shipsite.relay.subscription_cancelled",
  "customer.subscription.deleted",
  "customer.subscription.canceled",
]);

// One normalized event shape for both carriers: the direct Stripe webhook and
// the Shipsite relay. `kind` decides what fulfillment does with it.
export function normalizePaidEvent(payload, { projectId = "", digest = "" } = {}) {
  const type = readType(payload);
  const data = readData(payload);
  let kind = null;
  if (PAYMENT_TYPES.has(type)) kind = "payment";
  else if (RENEWAL_TYPES.has(type)) kind = "renewal";
  else if (AMBIGUOUS_PAID_TYPES.has(type)) {
    kind = pick(data.billing_reason, payload.billing_reason) === "subscription_cycle" ? "renewal" : "payment";
  } else if (REFUND_TYPES.has(type)) kind = "refund";
  else if (CANCEL_TYPES.has(type)) kind = "cancel";
  else return { error: "unknown_type" };

  const orderId = pick(
    data.order_id,
    data.orderId,
    data.metadata?.shipsite_order_id,
    payload.metadata?.shipsite_order_id,
    payload.data?.object?.metadata?.shipsite_order_id
  );
  if (!orderId) return { error: "order_missing" };

  // Conflicting project metadata is rejected here, before anything is read or
  // written: an event for another project is acknowledged by the caller with
  // no side effects, and by the relay with 403.
  const payloadProject = readProjectId(payload);
  if (payloadProject && asString(projectId) && payloadProject !== asString(projectId)) {
    return { error: "project_mismatch" };
  }

  const currency = asString(data.currency ?? payload.currency).toLowerCase();
  if (!currency) return { error: "currency_missing" };

  const amountCents = readAmountCents(payload, data);
  if (!Number.isFinite(amountCents) || amountCents <= 0) return { error: "amount_missing" };

  // An event without an id is refused: it cannot be deduplicated, so it can
  // never be granted. (No digest fallback — a replayed id-less body would
  // mint a new id each time the payload changed.)
  const eventId = pick(payload.id, payload.event_id, payload.eventId);
  if (!eventId) return { error: "event_id_missing" };

  return {
    eventId,
    kind,
    livemode: readLivemode(payload),
    mode: readLivemode(payload) ? "live" : "test",
    projectId: asString(projectId),
    orderId,
    email: pick(
      data.customer?.email,
      data.customer_email,
      data.email,
      data.purchaser?.email,
      data.customer_details?.email,
      payload.data?.object?.customer_details?.email,
      data.metadata?.buyer_email
    ),
    tier: pick(data.plan, data.tier, data.metadata?.shipsite_tier_id, payload.metadata?.shipsite_tier_id),
    period: pick(data.period, data.interval, data.metadata?.shipsite_period, payload.metadata?.shipsite_period),
    priceId: pick(data.price_id, data.priceId, data.metadata?.shipsite_price_id, payload.metadata?.shipsite_price_id),
    currency,
    amountCents,
    subscriptionId: pick(
      data.subscription_id,
      data.subscription,
      data.subscriptionId,
      payload.data?.object?.subscription
    ),
    refundId: pick(
      data.refund_id,
      data.refundId,
      data.refunds?.data?.[0]?.id,
      payload.data?.object?.refunds?.data?.[0]?.id
    ),
    periodStart: Number(data.period_start ?? data.periodStart ?? payload.data?.object?.period_start ?? 0) || 0,
    periodEnd: Number(data.period_end ?? data.periodEnd ?? payload.data?.object?.period_end ?? 0) || 0,
    digest,
  };
}

// Retries of the same event carry the same event id, so that is the first
// guard. A second guard keeps a *different* event from granting the same thing
// twice: a refund by its refund id, a cancellation by its subscription, a
// renewal by the period it pays for (the next period is a new payment).
export function dedupeKeyFor(event) {
  if (event.kind === "refund") return `refund:${event.refundId || event.eventId}`;
  if (event.kind === "cancel") return `cancel:${event.subscriptionId || event.orderId}`;
  const period = event.periodStart || event.periodEnd;
  if (period) return `pay:${event.orderId}:${event.kind}:${period}`;
  return `pay:${event.orderId}:${event.kind}:${event.eventId}`;
}

// Every binding the order was saved with has to match the event. A mismatch is
// a rejection, never a grant: pending, refunded, mismatched or unverifiable
// orders stay ungranted.
export function mismatchFor(event, order) {
  if (!order) return "relay_order_not_found";
  const orderProject = asString(order.project_id);
  if (!orderProject || orderProject !== asString(event.projectId)) return "relay_project_mismatch";
  // The order was saved in a mode; the event has to come from the same one, so
  // a test event can never settle a live order (and the relay only ever sends
  // live ones).
  const orderMode = asString(order.mode);
  const eventMode = asString(event.mode);
  if (!orderMode || !eventMode || orderMode !== eventMode) return "relay_mode_mismatch";
  if (asString(order.email).toLowerCase() !== asString(event.email).toLowerCase()) return "relay_purchaser_mismatch";
  if (asString(order.tier) !== asString(event.tier)) return "relay_plan_mismatch";
  if (event.currency !== CURRENCY || asString(order.currency).toLowerCase() !== CURRENCY) {
    return "relay_currency_mismatch";
  }
  const paid = Number(order.amount_cents);
  if (!Number.isFinite(paid) || paid <= 0) return "relay_amount_mismatch";
  if (event.kind === "refund") {
    if (!(event.amountCents > 0 && event.amountCents <= paid)) return "relay_amount_mismatch";
  } else if (event.amountCents !== paid) {
    return "relay_amount_mismatch";
  }
  return null;
}

function patchFor(event, order, now) {
  if (event.kind === "refund") {
    return { status: "refunded", entitlement: "free", refunded_at: now, updated_at: now };
  }
  if (event.kind === "cancel") {
    return { status: "cancelled", entitlement: "free", cancelled_at: now, updated_at: now };
  }
  const patch = { status: "active", entitlement: asString(event.tier) || asString(order.tier) || "free", updated_at: now };
  if (event.periodEnd) patch.entitlement_expires_at = event.periodEnd;
  return patch;
}

// The tier a set of orders earns right now: an order that was refunded or
// cancelled, or whose paid period has ended, restores the free tier.
export function entitlementFor(orders, now = Date.now()) {
  const rows = (Array.isArray(orders) ? orders : [orders]).filter(Boolean);
  const live = rows.filter((row) => {
    if (asString(row.status) !== "active") return false;
    if (row.refunded_at || row.cancelled_at) return false;
    const expires = row.entitlement_expires_at;
    if (expires !== undefined && expires !== null && Number(expires) <= now) return false;
    return true;
  });
  if (!live.length) return "free";
  return live.some((row) => asString(row.tier) === "studio") ? "studio" : "pro";
}

// The one fulfillment path: validate the order's bindings, claim the event so
// it can only be applied once, then apply it. Both the direct webhook and the
// relay call this, so a payment is granted once across both.
export async function applyPayEvent(store, event, { source = "relay", now = Date.now() } = {}) {
  const order = await store.getOrder(event.orderId);
  const mismatch = mismatchFor(event, order);
  if (mismatch) return { status: "rejected", error: mismatch, order_id: event.orderId };

  const claimed = await store.recordEvent({
    event_id: event.eventId,
    dedupe_key: dedupeKeyFor(event),
    kind: event.kind,
    order_id: event.orderId,
    source,
    project_id: event.projectId,
    payload_digest: event.digest || "",
    created_at: now,
  });
  if (!claimed.fresh) {
    return {
      status: claimed.reason === "replay" ? "replayed" : "duplicate",
      fulfilled: false,
      order_id: event.orderId,
      kind: event.kind,
    };
  }

  const patch = patchFor(event, order, now);
  await store.patchOrder(event.orderId, patch);
  return { status: "fulfilled", fulfilled: true, kind: event.kind, order_id: event.orderId, entitlement: patch.entitlement };
}

// ------------------------------------------------------------------- store --

// D1-backed order and event store. Nothing here talks to the payment provider.
export function createD1Store(db) {
  const prepare = (sql) => db.prepare(sql);
  return {
    async getOrder(id) {
      if (!db) throw new Error("database_unavailable");
      return prepare("SELECT * FROM orders WHERE id = ?").bind(asString(id)).first();
    },
    async listOrdersByEmail(email) {
      if (!db) throw new Error("database_unavailable");
      const res = await prepare(
        "SELECT * FROM orders WHERE lower(trim(email)) = lower(trim(?)) ORDER BY created_at DESC"
      )
        .bind(asString(email))
        .all();
      return res?.results ?? [];
    },
    async insertOrder(order) {
      if (!db) throw new Error("database_unavailable");
      await prepare(
        `INSERT INTO orders (id, project_id, stripe_customer_id, stripe_subscription_id, email, tier, status,
           amount_cents, currency, period, price_id, payment_mode, mode, entitlement, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO NOTHING`
      )
        .bind(
          asString(order.id),
          asString(order.project_id),
          asString(order.stripe_customer_id),
          asString(order.stripe_subscription_id),
          asString(order.email),
          asString(order.tier),
          asString(order.status),
          Number(order.amount_cents) || 0,
          asString(order.currency),
          asString(order.period),
          asString(order.price_id),
          asString(order.payment_mode),
          asString(order.mode),
          asString(order.entitlement),
          Number(order.created_at) || Date.now(),
          Number(order.updated_at) || Date.now()
        )
        .run();
    },
    async patchOrder(id, patch) {
      if (!db) throw new Error("database_unavailable");
      const keys = Object.keys(patch).filter((key) => patch[key] !== undefined);
      if (!keys.length) return;
      const sql = `UPDATE orders SET ${keys.map((key) => `${key} = ?`).join(", ")} WHERE id = ?`;
      await prepare(sql)
        .bind(...keys.map((key) => patch[key]), asString(id))
        .run();
    },
    async recordEvent(event) {
      if (!db) throw new Error("database_unavailable");
      try {
        const res = await prepare(
          `INSERT INTO pay_events (event_id, dedupe_key, kind, order_id, source, project_id, payload_digest, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(event_id) DO NOTHING`
        )
          .bind(
            asString(event.event_id),
            asString(event.dedupe_key),
            asString(event.kind),
            asString(event.order_id),
            asString(event.source),
            asString(event.project_id),
            asString(event.payload_digest),
            Number(event.created_at) || Date.now()
          )
          .run();
        const changes = Number(res?.meta?.changes ?? 0);
        if (changes > 0) return { fresh: true };
        return { fresh: false, reason: "replay" };
      } catch (err) {
        // A different event id carrying the same dedupe key: the same order and
        // kind already fulfilled, so this is a duplicate, not a new payment.
        if (/UNIQUE constraint failed/i.test(String(err?.message ?? err))) {
          return { fresh: false, reason: "duplicate" };
        }
        throw err;
      }
    },
  };
}

// ---------------------------------------------------------------- fulfillment --

// The one Stripe fulfillment path, shared by the direct webhook and the owner
// relay. `event` arrives ALREADY VERIFIED (Stripe-Signature or the relay's
// OWNER_RELAY_SECRET was checked by the caller); nothing here looks at either
// credential. Dedup runs by Stripe event id and by order/business effect
// (dedupeKeyFor), so a payment is granted once across both entry points.
// Returns { received: true } only after the DB writes commit; throws when the
// database is unavailable so the caller can answer 503 and Stripe retries.
export async function fulfillStripeEvent(payload, env) {
  const projectId = String(env.SHIPSITE_PROJECT_ID || "");
  // A notification that names another project is acknowledged without any
  // side effect and without reading further.
  const payloadProject = readProjectId(payload);
  if (projectId && payloadProject && payloadProject !== projectId) return { received: true };
  const digest = await sha256Hex(JSON.stringify(payload));
  const event = normalizePaidEvent(payload, { projectId, digest });
  // Unrelated event types are acknowledged without side effects.
  if (event.error) return { received: true };
  if (!env.DB) throw new Error("database_unavailable");
  const result = await applyPayEvent(createD1Store(env.DB), event, { source: "fulfill", now: Date.now() });
  return { received: true, status: result.status, fulfilled: Boolean(result.fulfilled), order_id: event.orderId };
}
