// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and the
// footer's own words. A component never writes a sentence inline.
//
// How a page uses it: the page (a server component) knows its language
// (the resolved locale's code, or siteConfig.language) and passes
// `uiStringsFor(language)` to its "use client" tool as a prop; the tool
// renders `t.someKey`. This module imports nothing, so a client component
// that does import it ships only these strings, never lib/site-config.json.
//
// The site's to write and extend: the starter ships it empty.

/** Every string the site's code uses, in the primary language. */
const primary = {
  // --- the header ---
  navToggleLabel: "Menu",
  navCloseLabel: "Close menu",
  accountSignIn: "Sign in",
  accountSignOut: "Sign out",
  accountMenuLabel: "Account menu",
  pricing: "Pricing",
  pricingMenuLabel: "Pricing",

  // --- the footer ---
  headerCta: "Look up a code",
  footerGroupsLabel: "Site map",
  footerHomeLabel: "Hs Code Lookup home",

  // --- the closing call to action on the authored pages ---
  navCta: "Search codes now",
  homeCta: "Search codes now",

  // --- the hts-search tool ---
  htsLabel: "Enter an HTS or HS number",
  htsPlaceholder: "e.g. 6912.00.44 or 6109.10",
  htsHint: "Four to ten digits, with or without dots. The 6-digit version of the code comes back with it.",
  searchLabel: "Describe your product",
  searchPlaceholder: "e.g. stainless steel travel mug",
  searchHint: "Plain English is fine. The search covers descriptions and every chapter of the 2026 HTS.",
  submitCode: "Look up this code",
  submitQuery: "Search the HTS",
  notReadyCode: "Enter a code first",
  notReadyQuery: "Describe your product first",
  resultsLabel: "HTS results",
  resultsCount: "{n} matching lines",
  multipleCandidates: "Multiple candidates — showing {n} of {total} matching lines",
  sourceFor: "View {code} on the official USITC tariff site",
  emptyTitle: "No match",
  emptyBody: "Check the digits, or describe the product in other words.",
  moreRows: "Show {n} more",
  fewerRows: "Show fewer",
  copyCode: "Copy code",
  exportLabel: "Export these results",
  copyAll: "Copy all codes",
  downloadCsv: "Download CSV",
  copied: "Copied",
  copiedCode: "Copied",
  columnCode: "HTS code",
  columnDescription: "Description",
  columnDuty: "General rate",
  columnUnits: "Units",
  sourceNote: "Source: USITC. Rates are the general rate unless a note on the line says otherwise.",
  datasetNote: "Official schedule: {release}, USITC, checked {date}.",
  datasetErrorTitle: "The tariff dataset did not load",
  datasetErrorBody: "Your search was not lost. Reload the page and try the same query again — if it keeps failing, check your connection.",
  queryErrorTitle: "Search could not run",
  queryErrorBody: "Check your connection and press Search again.",
  codeErrorTitle: "That number is not in the schedule",
  codeErrorBody: "Codes read like 6109.10.00.00 — four, six or ten digits, with or without dots.",
  shareTitle: "Share this result",
  shareBody: "Anyone with this link opens the same search, ready to run again.",
  shareCopy: "Copy link",
  shareCopied: "Link copied",
  shareLabel: "Share link",
  shareOpen: "Open",
  shareUnavailable: "Sharing needs a page address, which this preview has none of.",
  toolHeadline: "Find any HTS code in 2026",
  toolLead: "Search by product or enter a 6–10 digit code. USITC HTS 2026 Rev 24, with duty rates and the 6-digit HS version.",
  toolHint: "Free, in your browser — nothing you type leaves this page.",
  examplesTitle: "Try one of these",
  exampleMug: "stainless steel travel mug",
  exampleTshirt: "6109.10.00.00",
  exampleHeater: "8419.11",
  exampleCoffee: "coffee beans",
  exampleKeyboard: "mechanical keyboard",
  loadMoreLabel: "Load more codes",
  loadMoreDone: "That is every match.",
  tableSummary: "HTS lines matching your search",
  rateColumnNote: "General duty rate",
  hsNote: "6-digit HS version",
  copyFailed: "Copying did not work — select the code and copy it by hand.",
  searching: "Searching the schedule…",
  readingDataset: "Reading the tariff schedule…",
  rowMatches: "{n} rows",
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code ("es", "pt"). Written
 * for that market, not translated word for word: its examples, units and
 * genres are the ones its visitors know. A key left out shows the primary
 * text, which QA reports on that locale's pages. */
const translations: Record<string, Partial<UiStrings>> = {};

/** The strings of one language, the primary text filling any key it lacks. */
export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  return { ...primary, ...own } as UiStrings;
}

/** Fill "{name}" slots: formatMessage(t.toolErrorTooLarge, { limit: "50 MB" }). */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => (name in values ? String(values[name]) : slot));
}

/** A number as this language writes it (1,234.5 or 1.234,5). */
export function formatNumber(value: number, language: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language || "en", options).format(value);
}

/** A price in its own currency, as this language writes it (R$ 29,90, 9,99 €). */
export function formatPrice(amount: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language || "en", { style: "currency", currency }).format(amount);
}
