// The 10 copy/config corrections the build holds on the content files
// (each named in the task; the first pass fixes them before anything else).
// Run: node scripts/apply-build-fixes.mjs
import { readFileSync, writeFileSync } from "node:fs";

let changed = 0;
function patch(path, run) {
  const before = readFileSync(path, "utf8");
  const after = run(JSON.parse(before));
  if (after === before) {
    console.log(`UNCHANGED ${path}`);
    return;
  }
  writeFileSync(path, `${JSON.stringify(after, null, 2)}\n`);
  changed += 1;
  console.log(`patched ${path}`);
}

patch("content/cookies.json", (c) => {
  c.title = "Cookie Policy — Hs Code Lookup";
  c.description =
    "Cookie Policy for Hs Code Lookup: data practices, commitments, and how to reach the operator.";
  c.h1 = "Cookie Policy";
  c.heroText =
    "This page states the cookie policy for Hs Code Lookup. Practices change only after this page is updated.";
  c.ctas = (c.ctas ?? []).filter((cta) => cta.href !== "/privacy/");
  c.sections = [
    {
      id: "cookies",
      title: "Cookies",
      body: "This site uses no non-essential cookies, so no consent banner is required. If analytics or advertising cookies are ever added, this page will state which ones, why, and how to refuse them before they are set.",
    },
    ...(c.sections ?? []).filter((section) => !["what-is-kept", "cookies"].includes(section.id)),
  ];
  c.schema = { ...(c.schema ?? {}), name: "Cookie Policy" };
  delete c.schema.url;
  c.schema.dateModified = "2026-12-21";
  return c;
});

patch("content/privacy.json", (c) => {
  const yours = {
    id: "your-files",
    title: "Your Files",
    body: "Processing that runs on your device uploads no file. The site records only an anonymous summary of each job (success or failure and how long it took), never the file, its contents or the text you search for.",
  };
  const sections = c.sections ?? [];
  if (!sections.some((section) => section.id === "your-files")) {
    const at = sections.findIndex((section) => ["cookies", "analytics", "data"].includes(section.id));
    sections.splice(at < 0 ? sections.length : at, 0, yours);
  }
  c.sections = sections;
  return c;
});

console.log(`${changed} file(s) changed`);
