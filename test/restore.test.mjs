// Restore-on-another-device fixtures: a guest buys on device A (order bound to
// their email in D1), then signs in on device B. The restore must match the
// verified session's email to the paid order server-side — never from a return
// URL. No network, no secrets; the D1 store is a fixture.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { handleApi } from "../backend/api.mjs";
import { entitlementFor } from "../backend/pay.mjs";

const EMAIL = "guest.buyer@example.com";
const TOKEN_B = "device-b-session-token";
const hashB = createHash("sha256").update(TOKEN_B).digest("hex");

const DEVICE_A_ORDER = {
  id: "ord_device_a_001",
  email: "  Guest.Buyer@Example.com ", // device A typed it with different case/space
  tier: "pro",
  status: "active",
  amount_cents: 999,
  currency: "usd",
  period: "monthly",
  entitlement_expires_at: null,
};

function mockDb(orders) {
  return {
    prepare(sql) {
      const q = String(sql);
      return {
        bind(..._args) {
          return {
            async first() {
              if (q.includes("shipsite_sessions")) {
                return { id: "s_b", user_sub: "sub-device-b", user_email: EMAIL, expires_at: new Date(Date.now() + 864e5).toISOString() };
              }
              return null;
            },
            async all() {
              if (q.includes("FROM orders")) return { results: orders };
              return { results: [] };
            },
          };
        },
      };
    },
  };
}

const env = { DB: mockDb([DEVICE_A_ORDER]) };

test("restore on another device: device B session email matches device A paid order, server-side", async () => {
  const request = new Request("https://site.test/api/pay/restore", {
    method: "POST",
    headers: { cookie: `shipsite_session=${TOKEN_B}` },
  });
  const res = await handleApi(request, env, undefined);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.restored, true);
  assert.equal(body.tier, "pro");
  assert.equal(body.email, EMAIL);
});

test("restore is refused without a verified session (never granted from a return URL)", async () => {
  const res = await handleApi(new Request("https://site.test/api/pay/restore", { method: "POST" }), env, undefined);
  assert.equal(res.status, 401);
  const body = await res.json();
  assert.equal(body.error, "sign_in_required");
});

test("a session with no paid orders restores nothing (free stays free)", async () => {
  const empty = { DB: mockDb([]) };
  const request = new Request("https://site.test/api/pay/restore", {
    method: "POST",
    headers: { cookie: `shipsite_session=${TOKEN_B}` },
  });
  const res = await handleApi(request, empty, undefined);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.restored, false);
  assert.equal(body.tier, "free");
});

test("the same email's entitlement is read the same way /api/auth/me does", async () => {
  const request = new Request("https://site.test/api/auth/me", {
    headers: { cookie: `shipsite_session=${TOKEN_B}` },
  });
  const res = await handleApi(request, env, undefined);
  const body = await res.json();
  assert.equal(body.signedIn, true);
  assert.equal(body.plan, "pro");
  assert.equal(body.subscription, true);
});

test("entitlementFor: refunded and expired fixtures never grant a tier", () => {
  const now = Date.now();
  const refunded = { ...DEVICE_A_ORDER, refunded_at: now - 1000 };
  const expired = { ...DEVICE_A_ORDER, entitlement_expires_at: now - 1000 };
  const cancelled = { ...DEVICE_A_ORDER, cancelled_at: now - 1000 };
  const notPaid = { ...DEVICE_A_ORDER, status: "pending" };
  for (const row of [refunded, expired, cancelled, notPaid]) {
    assert.equal(entitlementFor([row]), "free");
  }
  assert.equal(entitlementFor([DEVICE_A_ORDER]), "pro");
});
