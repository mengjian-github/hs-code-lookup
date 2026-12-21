// The lookup engine: it reads the bundled USITC schedule and answers a
// query with the rows that match it. Runs in the visitor's browser; nothing
// the visitor types is sent anywhere.
//
// The dataset is `lib/hts/data.json` (24,485 lines of HTS 2026 Revision 24,
// written by scripts/fetch-hts.mjs from the USITC's own export).

import raw from "./data.json";

export type DutyLine = { kind: string; note: string };
export type HtsRow = { code: string; description: string; duty: DutyLine[] };
export type HtsData = { release: string; lastCheckedAt: string; rows: HtsRow[] };

export type Hit = {
  row: HtsRow;
  /** How the row was found: an exact code, a code prefix, or a word match. */
  matched: "code" | "description";
  /** Words of the query that appear in the row's description, for the score. */
  score: number;
};

export type QueryResult =
  | { kind: "code"; query: string; hits: Hit[] }
  | { kind: "text"; query: string; total: number; hits: Hit[] }
  | { kind: "unknown-code"; query: string }
  | { kind: "empty"; query: string };

const data = raw as HtsData;
const rows: HtsRow[] = data.rows;

/** Every row's description, lower-cased once, so search does not allocate. */
const lower: string[] = rows.map((row) => row.description.toLowerCase());

export function dataset(): HtsData {
  return data;
}

export function datasetSize(): number {
  return rows.length;
}

/** Digits only, so "6109 10 00" and "6109.10.00" read the same. */
function digits(value: string): string {
  return value.replace(/\D+/g, "");
}

const CHAPTERS = new Map<string, string>();
for (const row of rows) {
  if (row.code.length <= 4) CHAPTERS.set(digits(row.code), row.description);
}

/** The chapter a code sits in, and the rows that form its hierarchy. */
export function hierarchy(code: string): HtsRow[] {
  const d = digits(code);
  if (d.length < 4) return [];
  const prefix = d.slice(0, 4);
  const out: HtsRow[] = [];
  for (const row of rows) {
    const rd = digits(row.code);
    if (rd.length > d.length) continue;
    if (d.startsWith(rd) && rd.startsWith(prefix)) out.push(row);
  }
  return out;
}

/** Code → row, walked by pathOf without rescanning the table. */
const byDigits = new Map<string, HtsRow>();
for (const row of rows) {
  const d = digits(row.code);
  if (!byDigits.has(d)) byDigits.set(d, row);
}

/** The 6-digit international layer of a 10-digit US code, and its rate. */
export function hsSix(code: string): { code: string; description: string; duty: DutyLine[] } | null {
  const d = digits(code);
  if (d.length < 6) return null;
  const six = d.slice(0, 6);
  const exact = rows.find((row) => digits(row.code) === six);
  if (exact) return { code: exact.code, description: exact.description, duty: exact.duty };
  // The schedule prints the 6-digit line as 1234.56.00 in most chapters.
  const dotted = `${six.slice(0, 4)}.${six.slice(4, 6)}.00`;
  const found = rows.find((row) => row.code === dotted);
  if (found) return { code: found.code, description: found.description, duty: found.duty };
  return null;
}

const STOP = new Set([
  "a", "an", "and", "the", "of", "for", "in", "on", "with", "or", "to", "by",
  "from", "into", "is", "are", "be", "as", "at", "it", "its", "this", "that",
]);

function tokens(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 1 && !STOP.has(word));
}

/** A query that is only digits (and separators) is a code lookup. */
export function looksLikeCode(query: string): boolean {
  const d = digits(query);
  return d.length >= 4 && /^[\d\s.]+$/.test(query.trim());
}
export function lookupCode(query: string): QueryResult {
  const d = digits(query);
  const exact: Hit[] = [];
  const related: Hit[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    const rd = digits(rows[i].code);
    if (rd === d) exact.push({ row: rows[i], matched: "code", score: 100 });
    // The whole subtree and its ancestors answer a code lookup, closest first:
    // 8419.11 gives 8419.11.00, then 8419.11.00.10, then the 8419 heading.
    else if ((rd.startsWith(d) || d.startsWith(rd)) && rd.length >= 4) related.push({ row: rows[i], matched: "code", score: 50 - Math.abs(rd.length - d.length) });
  }
  const hits = exact.length ? exact : related.sort((a, b) => b.score - a.score);
  if (!hits.length) return { kind: "unknown-code", query };
  return { kind: "code", query, hits: hits.slice(0, 80) };
}

/** Words visitors use for what the schedule calls something else, so
 * "stainless steel travel mug" still reaches 9617 (vacuum flasks). */
const SYNONYMS: Record<string, string[]> = {
  mug: ["vacuum", "flask", "vessel"],
  mugs: ["vacuum", "flask", "vessel"],
  thermos: ["vacuum", "flask", "vessel"],
  flask: ["vessel"],
  sneaker: ["footwear"],
  sneakers: ["footwear"],
  tshirt: ["shirts", "knit"],
  "t-shirt": ["shirts", "knit"],
  hoodie: ["sweaters"],
  sweater: ["knit"],
  backpack: ["travel", "sports"],
  laptop: ["computers"],
  headphone: ["telephones"],
  headphones: ["telephones"],
};

/** Search descriptions. Caps at 60 rows: enough to scan, small enough to read. */
export function search(query: string, limit = 60): QueryResult {
  const words = tokens(query);
  for (const word of [...words]) {
    const extra = SYNONYMS[word];
    if (extra) words.push(...extra);
  }
  if (!words.length) return { kind: "empty", query };
  const scored: Hit[] = [];
  const counts: number[] = new Array(rows.length).fill(0);
  const seen: Array<Set<string>> = [];
  for (const word of words) {
    for (let i = 0; i < rows.length; i += 1) {
      const desc = lower[i];
      let at = desc.indexOf(word);
      if (at < 0) continue;
      // A word at the start of the description is a better sign than one in
      // the middle of a clause; a second occurrence adds less than the first.
      const seenHere = seen[i] ?? (seen[i] = new Set());
      if (!seenHere.has(word)) {
        seenHere.add(word);
        counts[i] += at === 0 ? 3 : 1;
      }
    }
  }
  for (let i = 0; i < rows.length; i += 1) {
    if (counts[i] > 0) scored.push({ row: rows[i], matched: "description", score: counts[i] });
  }
  scored.sort((a, b) => b.score - a.score);
  const total = scored.length;
  return { kind: "text", query, total, hits: scored.slice(0, limit) };
}

/** The full answer for one query: a code number reads as a code, else words. */
export function runQuery(query: string, limit = 60): QueryResult {
  const trimmed = query.trim();
  if (!trimmed) return { kind: "empty", query: trimmed };
  let asCode: QueryResult | null = null;
  if (looksLikeCode(trimmed)) {
    asCode = lookupCode(trimmed);
    // "6109" on its own is a heading: fall through to a word search when the
    // code finds nothing at all, so a mistyped number still gets an answer.
    if (asCode.kind !== "unknown-code") return asCode;
  }
  const byText = search(trimmed, limit);
  if (byText.kind === "text" && byText.total > 0) return byText;
  if (asCode) return asCode;
  return { kind: "empty", query: trimmed };
}

/** The rate as a visitor reads it: "Free", "2%", "6.5¢/kg + 4.4%". */
export function dutyText(duty: DutyLine[]): string {
  if (!duty.length) return "—";
  return duty
    .map((line) => {
      if (line.kind === "free") return "Free";
      if (line.kind === "ad") return `Ad valorem ${line.note}`;
      if (line.kind === "specific") return line.note;
      if (line.kind === "compound") return line.note;
      return line.note;
    })
    .join(" + ");
}

/** A row's place in the schedule, as a path: 61 → 6109 → 6109.10 → … */
export function pathOf(code: string): string[] {
  const d = digits(code);
  const parts: string[] = [];
  const widths = [2, 4, 6, 8, 10];
  let previous = "";
  for (const width of widths) {
    if (width > d.length) break;
    const piece = d.slice(0, width);
    if (piece === previous) continue;
    previous = piece;
    const line = byDigits.get(piece);
    if (line) parts.push(line.description.replace(/:$/, ""));
  }
  return parts;
}
