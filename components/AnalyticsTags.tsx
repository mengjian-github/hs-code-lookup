"use client";

// The owner's analytics tags, rendered from lib/site-config.json's
// `analyticsTags` key (GA4, Clarity, Google Tag Manager, Cloudflare Web
// Analytics and Plausible; owner-accounts.md § Analytics). This component
// renders nothing and installs each tag the owner has configured on the
// production build only — never on a preview, and never by hard-coding an
// id here, so a new id in the owner's settings ships without a code change.
import { useEffect } from "react";
import siteConfig from "../lib/site-config.json";

type AnalyticsTags = {
  ga4?: string | null;
  clarity?: string | null;
  cloudflare?: string | null;
  gtm?: string | null;
  plausible?: { src?: string | null; domain?: string | null } | null;
};

/** One script tag to append to document.head, or null to skip this tag. */
type Tag = { src: string; attrs?: Record<string, string> } | null;

function load(src: string, attrs?: Record<string, string>): void {
  const script = document.createElement("script");
  script.src = src;
  script.async = true;
  if (attrs) {
    for (const [name, value] of Object.entries(attrs)) script.setAttribute(name, value);
  }
  document.head.appendChild(script);
}

export function AnalyticsTags() {
  useEffect(() => {
    // Production only: this gate is the site's only one (isPreviewDeployment
    // in lib/site-config.ts reads the same env var at build time).
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;

    const tags: AnalyticsTags = (siteConfig as { analyticsTags?: AnalyticsTags }).analyticsTags ?? {};
    const ga4 = typeof tags.ga4 === "string" ? tags.ga4 : "";
    const clarity = typeof tags.clarity === "string" ? tags.clarity : "";
    const cloudflare = typeof tags.cloudflare === "string" ? tags.cloudflare : "";
    const gtm = typeof tags.gtm === "string" ? tags.gtm : "";
    const plausible = tags.plausible ?? null;

    // GA4 — the bootstrap is ordinary code here, never script text; gtag
    // pushes its arguments object itself (a rest parameter would push an
    // array, which gtag.js ignores and GA4 records nothing).
    if (ga4) {
      const w = window as unknown as {
        dataLayer?: unknown[];
        gtag?: (...args: unknown[]) => void;
      };
      w.dataLayer = w.dataLayer || [];
      w.gtag = function () {
        (w.dataLayer as unknown[]).push(arguments);
      };
      (w.gtag as (...args: unknown[]) => void)("js", new Date());
      (w.gtag as (...args: unknown[]) => void)("config", ga4);
      load(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4)}`);
    }

    // Microsoft Clarity — the queue bootstrap, then the tag.
    if (clarity) {
      const w = window as unknown as {
        clarity?: (...args: unknown[]) => void;
        clarityQueue?: unknown[];
      };
      w.clarity =
        w.clarity ||
        function () {
          (w.clarityQueue = w.clarityQueue || []).push(arguments);
        };
      load(`https://www.clarity.ms/tag/${encodeURIComponent(clarity)}`);
    }

    // Google Tag Manager — dataLayer bootstrap, then the container loader.
    if (gtm) {
      const w = window as unknown as { dataLayer?: unknown[] };
      w.dataLayer = w.dataLayer || [];
      w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      load(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtm)}`);
    }

    // Cloudflare Web Analytics — the beacon, carrying its token.
    if (cloudflare) {
      load("https://static.cloudflareinsights.com/beacon.min.js", {
        "data-cf-beacon": JSON.stringify({ token: cloudflare }),
      });
    }

    // Plausible — its src comes from the config and is never written here;
    // a non-https or unparsable URL is skipped.
    if (plausible?.src && plausible.domain) {
      try {
        if (new URL(plausible.src).protocol === "https:") {
          load(plausible.src, { "data-domain": plausible.domain });
        }
      } catch {
        /* an unparsable src is skipped */
      }
    }
  }, []);

  return null;
}
