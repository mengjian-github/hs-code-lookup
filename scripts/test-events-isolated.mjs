// Isolated test for POST /api/_site/events (owner-accounts.md, "Events" and
// "Analytics — Event storage contract").
//
// Runs the real route handler against an isolated SQLite file, never against a
// site's preview or production database and never against a Worker address.
// The schema (scripts/test-events-isolated.sql) is applied here with the
// built-in sqlite3 CLI, so no wrangler process is ever involved: the route
// reads the same file the schema was applied to, and there is no WAL another
// process holds open to lose writes against.
//
//   node scripts/test-events-isolated.mjs
//
// It posts one permitted page_view (consent given, no privacy signal, no probe
// header, entrance retained, server-stamped site_version_id) and asserts it
// persists exactly once; then it posts rejected payloads (server-only name;
// missing name) and an invalid body, and asserts nothing was persisted.
// Every write goes to the isolated file; no production or preview write, and
// nothing is posted to any site address.
import { events } from "../backend/api.mjs";
import { readFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import path from "node:path";

const require = createRequire(import.meta.url);
const initSqlJs = require("sql.js");
const dbFile = path.resolve(".cache/shipsite-events-test.sqlite3");
const schemaFile = path.resolve("scripts/test-events-isolated.sql");

// Build the isolated database from scratch with the sqlite3 CLI: the schema
// and every event the route persists land in the one file this process reads,
// with no wrangler process holding a WAL open beside it.
if (existsSync(dbFile)) rmSync(dbFile);
if (!existsSync(path.dirname(dbFile))) mkdirSync(path.dirname(dbFile), { recursive: true });
execFileSync("sqlite3", [dbFile, readFileSync(schemaFile, "utf8")]);

const SQL = await initSqlJs({ locateFile: (f) => path.join(path.dirname(require.resolve("sql.js")), f) });
// Open the file itself: nothing else holds it open, so the route's writes and
// these reads share one connection state, WAL checkpointed on close.
const db = new SQL.Database(readFileSync(dbFile));

function first(sql, args = []) {
  const stmt = db.prepare(sql);
  stmt.bind(args);
  if (!stmt.step()) { stmt.free(); return null; }
  const row = stmt.getAsObject();
  stmt.free();
  return row;
}
function run(sql, args = []) {
  const stmt = db.prepare(sql);
  stmt.bind(args);
  stmt.step();
  stmt.free();
  return { success: true };
}
const env = {
  DB: {
    prepare(sql) {
      return { bind: (...args) => ({ first: async () => first(sql, args), run: async () => run(sql, args) }) };
    },
  },
  SHIPSITE_RATE_LIMIT: 0,
  // The Worker var that stamps the build which rendered the page
  // (owner-accounts.md, "Events"): the route copies it onto every stored
  // event's props.site_version_id and never takes it from visitor input.
  SHIPSITE_EVENT_VERSION: "ver_2026-12-23.events-test",
};

function post(body, headers = {}) {
  return events(
    new Request("https://preview.example/api/_site/events", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    }),
    env,
  );
}
const countRows = () => first("SELECT COUNT(*) AS n FROM shipsite_events")?.n ?? -1;
let failures = 0;
function check(label, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"} ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
}

check("the isolated schema is present before any event", first("SELECT name FROM sqlite_master WHERE type='table' AND name='shipsite_events'") !== null);

const allowed = { name: "page_view", path: "/", props: { entrance: true, referrer: "search.example" }, sid: "" };
const r1 = await post(allowed);
const body1 = await r1.json().catch(() => null);
check("permitted page_view answers 200", r1.status === 200, `status=${r1.status}`);
check("permitted page_view acknowledges {ok:true}", body1?.ok === true, JSON.stringify(body1));
check("permitted page_view persists exactly once", countRows() === 1, `rows=${countRows()}`);

const r3 = await post({ name: "checkout_expired", path: "/pricing", props: {}, sid: "" });
const body3 = await r3.json().catch(() => null);
check("server-only name is rejected", r3.status === 400 && body3?.ok === false, `status=${r3.status} body=${JSON.stringify(body3)}`);
check("server-only name persists nothing", countRows() === 1, `rows=${countRows()}`);

const r4 = await post({ path: "/", props: {}, sid: "" });
const body4 = await r4.json().catch(() => null);
check("payload without a name is rejected", r4.status === 400 && body4?.ok === false, `status=${r4.status} body=${JSON.stringify(body4)}`);
check("unvalidated payload persists nothing", countRows() === 1, `rows=${countRows()}`);

const r5 = await events(
  new Request("https://preview.example/api/_site/events", { method: "POST", headers: { "content-type": "application/json" }, body: "{not json" }),
  env,
);
check("invalid JSON is rejected", r5.status === 400, `status=${r5.status}`);
check("invalid JSON persists nothing", countRows() === 1, `rows=${countRows()}`);

const row = first("SELECT name, path, props, occurrence, payload FROM shipsite_events");
const payload = JSON.parse(row?.payload ?? "{}");
check("the persisted row keeps its page path", row?.path === "/", `path=${row?.path}`);
check(
  "the persisted row keeps name, props and occurrence",
  row?.name === "page_view" && row?.occurrence === "page_view" && typeof row?.props === "string",
  `name=${row?.name} occurrence=${row?.occurrence}`,
);
check(
  "the persisted row keeps entrance and a stamped site_version_id",
  payload?.props?.entrance === true && /^ver_[a-zA-Z0-9_.-]{1,124}$/.test(payload?.props?.site_version_id ?? ""),
  `props=${JSON.stringify(payload?.props ?? {})}`,
);

db.close();
if (failures) {
  console.error(`\n${failures} assertion(s) failed`);
  process.exit(1);
}
console.log("\nAll events-route assertions passed against the isolated database.");
