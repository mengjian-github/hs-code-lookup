/**
 * Fetch the USITC Harmonized Tariff Schedule (HTS) into lib/hts/data.json
 * for this site's dataset-query tool.
 *
 * Source: https://hts.usitc.gov/reststop/exportList (official, current release).
 * NOTE: a browser-like User-Agent gets an Akamai 403 — call with NO UA headers.
 */
import fs from "node:fs/promises";
import path from "node:path";

const RELEASES_URL = "https://hts.usitc.gov/reststop/releaseList";
const EXPORT_URL = "https://hts.usitc.gov/reststop/exportList";

async function getJson(url) {
  const res = await fetch(url); // no custom headers: a UA triggers a 403
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

function normalize(text) {
  return String(text ?? "").replace(/\s+/g, " ").trim();
}

function parseDuty(general) {
  const value = normalize(general);
  if (!value) return [];
  if (/^free$/i.test(value)) return [{ kind: "free", note: "" }];
  const parts = value.split("+").map((part) => part.trim()).filter(Boolean);
  const duty = parts.map((part) => {
    const percent = part.match(/^([\d.]+)\s*%$/);
    if (percent) return { kind: "percent", rate: Number(percent[1]), note: part };
    const amount = part.match(/^(\$?\d+(?:\.\d+)?\s*(?:¢|c|cents|cents per|kg|g|l|litre|liter|doz|dozen|pc|piece|m|metre|meter|ft|foot)?(?:\/|\s+per\s+)\s*\w+)$/i);
    if (amount) return { kind: "amount", note: part };
    return { kind: "other", note: part };
  });
  return duty;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const releases = await getJson(RELEASES_URL);
const release = releases.find((r) => r.status === "current") ?? releases[0];
if (!release) throw new Error("no release found");
console.log(`release: ${release.name} (${release.description ?? ""})`);

// One call returns the whole schedule (35,819 entries, chapters 01–98):
// paginating by numeric windows once dropped chapters 90–98 (9617 included).
const entries = await getJson(`${EXPORT_URL}?from=0&to=999999&format=JSON&styles=false`);
if (!Array.isArray(entries) || entries.length === 0) throw new Error("exportList returned nothing");

const rows = [];
const seen = new Set();
for (const entry of entries) {
    const code = normalize(entry.htsno);
    const description = normalize(entry.description);
    if (!code || !description) continue;
    const digits = code.replace(/[^0-9.]/g, "");
    // Skip chapter/heading group headings (they carry no rate of their own).
    if ((digits.replace(/\./g, "").length % 2) !== 0) continue;
    const key = code;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({
      code,
      description,
      duty: parseDuty(entry.general),
    });
}

const data = {
  release: release.name,
  releaseDescription: release.description ?? "",
  lastCheckedAt: new Date().toISOString(),
  rows,
};

const out = path.join(process.cwd(), "lib", "hts", "data.json");
await fs.mkdir(path.dirname(out), { recursive: true });
await fs.writeFile(out, JSON.stringify(data));
console.log(`rows: ${rows.length} -> ${out}`);
