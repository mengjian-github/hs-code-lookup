"use client";

// The hts-search tool: one input, one primary action, the tariff lines as the
// answer. The engine (lib/hts/search.ts) runs in the browser; nothing the
// visitor types leaves the page. Every word comes from lib/ui-strings.ts.

import { useMemo, useState } from "react";
import { Field, PrimaryAction, ToolFrame } from "@/components/Layout";
import { runQuery, looksLikeCode, dutyText, pathOf, datasetSize, dataset, type Hit, type QueryResult } from "@/lib/hts/search";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";
import { track } from "@/lib/shipsite-events";

const VISIBLE_ROWS = 12;

function codeLooksValid(query: string): boolean {
  if (!looksLikeCode(query)) return true;
  const d = query.replace(/\D+/g, "");
  return d.length >= 4;
}

export function HtsSearchTool({ t, id, headline, lead, hint, examples }: {
  t: UiStrings;
  id: string;
  headline?: string;
  lead?: string;
  hint?: string;
  examples?: readonly string[];
}) {
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<QueryResult | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [badCode, setBadCode] = useState(false);
  const [copied, setCopied] = useState(false);

  const ready = query.trim().length > 0;
  const isCode = useMemo(() => looksLikeCode(query), [query]);

  function run(event: React.FormEvent) {
    event.preventDefault();
    if (!ready) return;
    setExpanded(false);
    if (!codeLooksValid(query)) {
      setBadCode(true);
      setResult(null);
      return;
    }
    setBadCode(false);
    track("task_start", { tool: id, query_kind: isCode ? "code" : "text" });
    const outcome = runQuery(query);
    const outcomeHits = outcome.kind !== "empty" && outcome.kind !== "unknown-code" ? outcome.hits : [];
    if (outcomeHits.length > 0) {
      track("task_complete", { tool: id, hits: outcomeHits.length });
    } else {
      track("task_error", { tool: id, kind: outcome.kind });
    }
    setResult(outcome);
  }

  const hits: Hit[] = result && result.kind !== "empty" && result.kind !== "unknown-code" ? result.hits : [];

  function copyCodes() {
    const text = hits.map((hit) => hit.row.code).join("\n");
    navigator.clipboard?.writeText(text).then(
      () => { setCopied(true); setTimeout(() => setCopied(false), 2000); },
      () => {},
    );
  }

  function downloadCsv() {
    const esc = (value: string) => '"' + value.replace(/"/g, '""') + '"';
    const lines = ["code,description,duty", ...hits.map((hit) => [esc(hit.row.code), esc(hit.row.description), esc(dutyText(hit.row.duty))].join(","))];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "hts-" + (query.trim().replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase() || "results") + ".csv";
    link.click();
    URL.revokeObjectURL(url);
  }
  const total = result && result.kind === "text" ? result.total : hits.length;
  const shown = expanded ? hits : hits.slice(0, VISIBLE_ROWS);

  const state = badCode ? "error" : !ready && !result ? "idle" : result ? (hits.length ? "success" : "error") : "idle";

  const summary = result
    ? result.kind === "unknown-code"
      ? null
      : total > 12
        ? formatMessage(t.multipleCandidates, { n: shown.length, total })
        : formatMessage(t.resultsCount, { n: hits.length })
    : null;

  return (
    <div id="tool-support" data-capability="hts-search" data-capability-id="hts-search-dataset-query" data-operation="dataset-query" data-state={state}>
    <ToolFrame
      id={id}
      label={t.resultsLabel}
      state={state}
      error={!badCode && result && hits.length === 0 ? (result.kind === "unknown-code" ? "unknown-code" : "no-match") : badCode ? "invalid-code" : undefined}
      input={
        <form className="ss-hts-form" onSubmit={run}>
          {headline ? <h2 className="ss-tool-headline">{headline}</h2> : null}
          {lead ? <p className="ss-tool-lead">{lead}</p> : null}
          <Field label={isCode && ready ? t.htsLabel : t.searchLabel} htmlFor={`${id}-q`} className="ss-hts-field">
            <input
              id={`${id}-q`}
              name="query"
              data-tool-input="query"
              type="text"
              inputMode="search"
              autoComplete="off"
              placeholder={t.searchPlaceholder}
              value={query}
              aria-describedby={`${id}-hint`}
              onChange={(e) => { setQuery(e.target.value); setBadCode(false); }}
            />
          </Field>
          {badCode ? (
            <p className="ss-hint ss-hint-error" id={`${id}-hint`} role="alert">{t.codeErrorBody}</p>
          ) : (
            <p className="ss-hint" id={`${id}-hint`}>{t.searchHint}</p>
          )}
          <PrimaryAction
            type="submit"
            className="primary"
            data-jtbd-action=""
            aria-disabled={!ready}
            hint={ready ? undefined : t.notReadyQuery}
            onClick={ready ? undefined : (e) => e.preventDefault()}
          >
            {isCode && ready ? t.submitCode : t.submitQuery}
          </PrimaryAction>
          <p className="ss-tool-hint">{hint ?? t.toolHint}</p>
          {(examples ?? []).length > 0 && (
          <div className="ss-examples">
            <span className="ss-examples-label">{t.examplesTitle}</span>
            {(examples ?? []).map((example) => (
              <button key={example} type="button" className="ss-chip" onClick={() => { setQuery(example); setBadCode(false); }}>
                {example}
              </button>
            ))}
          </div>
          )}
        </form>
      }
      result={
        result ? (
          <div className="ss-hts-result" data-tool-output="">
            <p className="ss-result-count" role="status">
              {result.kind === "unknown-code" ? (
                <><strong>{t.codeErrorTitle}</strong> {t.codeErrorBody}</>
              ) : hits.length === 0 ? (
                <><strong>{t.emptyTitle}</strong> {t.emptyBody}</>
              ) : (
                summary
              )}
            </p>
            {hits.length > 0 ? (
              <div className="ss-scroll">
                <table className="ss-hts-table">
                  <caption className="ss-visually-hidden">{t.tableSummary}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{t.columnCode}</th>
                      <th scope="col">{t.columnDescription}</th>
                      <th scope="col">{t.columnDuty}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((hit) => (
                      <tr key={hit.row.code}>
                        <td className="ss-code">
                          <a href={`https://hts.usitc.gov/?release=${encodeURIComponent(datasetRelease())}&search=${encodeURIComponent(hit.row.code)}`} target="_blank" rel="noopener noreferrer" aria-label={formatMessage(t.sourceFor, { code: hit.row.code })}>
                            {hit.row.code}
                          </a>
                        </td>
                        <td>
                          <span className="ss-desc">{hit.row.description}</span>
                          <span className="ss-path">{pathOf(hit.row.code).join(" › ")}</span>
                        </td>
                        <td className="ss-code ss-duty">{dutyText(hit.row.duty)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            {hits.length > VISIBLE_ROWS ? (
              <button type="button" className="ss-secondary ss-more" onClick={() => setExpanded(!expanded)}>
                {expanded ? t.fewerRows : formatMessage(t.moreRows, { n: Math.min(hits.length - VISIBLE_ROWS, 40) })}
              </button>
            ) : null}
            {hits.length > 0 ? (
              <div className="ss-export" role="group" aria-label={t.exportLabel}>
                <button
                  type="button"
                  className="ss-secondary"
                  onClick={copyCodes}
                  data-action="copy-codes"
                  aria-label={copied ? t.copied : t.copyAll}
                >
                  {copied ? t.copied : t.copyAll}
                </button>
                <button
                  type="button"
                  className="ss-secondary"
                  onClick={downloadCsv}
                  data-action="download-csv"
                  data-shipsite-export="csv"
                  aria-label={t.downloadCsv}
                >
                  {t.downloadCsv}
                </button>
              </div>
            ) : null}
            {hits.length > 0 ? <p className="ss-source-note">{t.sourceNote}</p> : null}
            {hits.length > 0 ? (
              <details className="ss-feedback-invite" data-shipsite-review-prompt="">
                <summary>Did this answer your question?</summary>
                <p>
                  Tell us how the search worked through the <a href="/contact/">contact page</a> —
                  what you looked for and whether the result was clear. That is
                  what shapes the site next.
                </p>
              </details>
            ) : null}
          </div>
        ) : null
      }
    />
    </div>
  );
}

let release: string | null = null;
export function datasetRelease(): string {
  if (release === null) release = datasetSize() > 0 ? dataset().release : "2026";
  return release;
}
