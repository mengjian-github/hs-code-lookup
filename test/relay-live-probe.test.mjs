// Offline verification of the real POST /api/pay/relay handler (backend/api.mjs
// -> handleRelay in backend/pay-relay.mjs) with a temporary key and the exact
// raw body the task specifies. No network, no store, no mutations: the probe
// path is checked to run entirely outside the store, before any transaction
// or order validation, and every refusal answers as a JSON Response with an
// encoded body (or the required 204 header on success).
import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, timingSafeEqual } from "node:crypto";
import { handleRelay, RELAY_PROBE_TYPE } from "../backend/pay-relay.mjs";

const PROJECT = "prj_cf96174f-4ef";
const HOST = "hscode-lookup.com";
const SECRET = "rk_test_offline_relay_secret_0123456789";
const NOW_SECONDS = 1_900_000_000;

// Site config only; no zone, no route, no credential — the handler derives the
// expected project and hostname from its own configuration, never the probe.
const env = {
  NEXT_PUBLIC_SITE_URL: "https://" + HOST,
  SHIPSITE_PROJECT_ID: PROJECT,
  OWNER_RELAY_SECRET: SECRET,
};

// The exact body the task requires the real handler to answer for.
const RAW_BODY = JSON.stringify({
  type: "shipsite.relay.probe",
  project: PROJECT,
  host: HOST,
});

function signRaw(rawBody, secret, t) {
  const mac = createHmac("sha256", secret).update(t + "." + rawBody, "utf8").digest("hex");
  return "t=" + t + ",v1=" + mac;
}

// A store that fails the test if the probe touches it: no probe may read or
// write orders, so any read/write on this store is a defect.
function throwingStore() {
  const trap = function () {
    throw new Error("the relay probe touched the store");
  };
  return {
    orders: new Map(),
    orderById: trap,
    ordersForBuyer: trap,
    upsertOrder: trap,
    saveOrder: trap,
    entitlement: trap,
    setEntitlement: trap,
    updateEntitlement: trap,
    saveCheckout: trap,
    getCheckout: trap,
    customerForEmail: trap,
    customerForBuyer: trap,
    upsertCustomer: trap,
    markSessionUsed: trap,
    sessionUsed: trap,
    recentEvents: trap,
    markEventSeen: trap,
    eventSeen: trap,
    refundSeen: trap,
    markRefundSeen: trap,
    countByKind: trap,
    latestByKind: trap,
    list: trap,
    get: trap,
    put: trap,
    delete: trap,
    listKeys: trap,
  };
}

async function relay(rawBody, signature, origin, nowSeconds) {
  return handleRelay({
    rawBody: rawBody,
    signature: signature,
    env: env,
    store: throwingStore(),
    nowSeconds: nowSeconds === undefined ? NOW_SECONDS : nowSeconds,
    now: (nowSeconds === undefined ? NOW_SECONDS : nowSeconds) * 1000,
    origin: origin === undefined ? "https://" + HOST : origin,
  });
}

test("the exact signed probe answers 204 with X-Shipsite-Relay-Host: hscode-lookup.com", async () => {
  const res = await relay(RAW_BODY, signRaw(RAW_BODY, SECRET, NOW_SECONDS));
  assert.equal(res.status, 204);
  assert.equal(res.headers.get("x-shipsite-relay-host"), HOST);
  assert.equal(res.body, null, "204 carries no body");
});

test("a wrong host signed over its own body returns 403 and never reaches the store", async () => {
  const wrongHostBody = JSON.stringify({
    type: RELAY_PROBE_TYPE,
    project: PROJECT,
    host: "https://evil.example",
  });
  const res = await relay(wrongHostBody, signRaw(wrongHostBody, SECRET, NOW_SECONDS));
  assert.equal(res.status, 403);
  const payload = JSON.parse(await res.text());
  assert.ok(payload.error, "the refusal is a JSON Response with an encoded body");
});

test("a wrong project signed over its own body returns 403 with a JSON body", async () => {
  const wrongProjectBody = JSON.stringify({
    type: RELAY_PROBE_TYPE,
    project: "prj_other_project",
    host: HOST,
  });
  const res = await relay(wrongProjectBody, signRaw(wrongProjectBody, SECRET, NOW_SECONDS));
  assert.equal(res.status, 403);
  const payload = JSON.parse(await res.text());
  assert.equal(payload.error, "relay_project_mismatch");
});

test("a wrong signature returns a refusal status with a JSON body", async () => {
  const forged = "t=" + NOW_SECONDS + ",v1=" + "0".repeat(64);
  const res = await relay(RAW_BODY, forged);
  assert.ok([400, 401, 403].includes(res.status), "got " + res.status);
  const payload = JSON.parse(await res.text());
  assert.ok(payload.error);
});

test("a signature over the wrong bytes (tampered body) is refused", async () => {
  const tampered = RAW_BODY.replace(HOST, "hscode-lookup.com.evil");
  const res = await relay(tampered, signRaw(RAW_BODY, SECRET, NOW_SECONDS));
  assert.ok([400, 401, 403].includes(res.status));
});

test("a stale or future timestamp is refused before the body is read", async () => {
  const stale = await relay(RAW_BODY, signRaw(RAW_BODY, SECRET, NOW_SECONDS - 400), undefined, NOW_SECONDS);
  assert.ok([400, 401, 403].includes(stale.status), "stale got " + stale.status);
  const future = await relay(RAW_BODY, signRaw(RAW_BODY, SECRET, NOW_SECONDS + 400), undefined, NOW_SECONDS);
  assert.ok([400, 401, 403].includes(future.status), "future got " + future.status);
});

test("without OWNER_RELAY_SECRET the handler fails closed for every request", async () => {
  const bare = Object.assign({}, env);
  delete bare.OWNER_RELAY_SECRET;
  const res = await handleRelay({
    rawBody: RAW_BODY,
    signature: signRaw(RAW_BODY, SECRET, NOW_SECONDS),
    env: bare,
    store: throwingStore(),
    nowSeconds: NOW_SECONDS,
    now: NOW_SECONDS * 1000,
    origin: "https://" + HOST,
  });
  assert.ok([400, 401, 403].includes(res.status));
  const payload = JSON.parse(await res.text());
  assert.equal(payload.error, "relay_secret_missing");
});

test("a replayed probe (same signed bytes twice) never mutates state and both calls answer 204", async () => {
  const sig = signRaw(RAW_BODY, SECRET, NOW_SECONDS);
  const first = await relay(RAW_BODY, sig);
  const second = await relay(RAW_BODY, sig);
  assert.equal(first.status, 204);
  assert.equal(second.status, 204);
  assert.equal(second.headers.get("x-shipsite-relay-host"), HOST);
});

test("the signature digest compares equal only to the expected bytes", async () => {
  const expected = createHmac("sha256", SECRET).update(NOW_SECONDS + "." + RAW_BODY, "utf8").digest();
  const wrong = Buffer.from(expected);
  wrong[0] = wrong[0] ^ 0xff;
  assert.equal(timingSafeEqual(expected, expected), true);
  assert.equal(timingSafeEqual(expected, wrong), false);
});

test("the signed probe is the only body accepted without an id; a real event without an id is refused", async () => {
  // The signed probe is handled before transaction validation, so its missing
  // transaction id never reaches the order checks.
  const probeNoId = await relay(RAW_BODY, signRaw(RAW_BODY, SECRET, NOW_SECONDS));
  assert.equal(probeNoId.status, 204);

  // A real (non-probe) event with no id is refused with a JSON body.
  const realEvent = JSON.stringify({ type: "checkout.session.completed", project: PROJECT });
  const res = await relay(realEvent, signRaw(realEvent, SECRET, NOW_SECONDS));
  assert.ok([400, 401, 403].includes(res.status));
  const payload = JSON.parse(await res.text());
  assert.ok(payload.error);
});
