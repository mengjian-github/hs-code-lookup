import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import HomePage from "./HomePage";
import ContactPage from "./ContactPage";
import CookiesPage from "./CookiesPage";
import HtsCodeLookupPage from "./HtsCodeLookupPage";
import HowToFindHsCodePage from "./HowToFindHsCodePage";
import HtsChapterNotesPage from "./HtsChapterNotesPage";
import HtsUpdatesPage from "./HtsUpdatesPage";
import HowHsCodesAreAssignedPage from "./HowHsCodesAreAssignedPage";
import PricingPage from "./PricingPage";
import PrivacyPage from "./PrivacyPage";
import RefundPage from "./RefundPage";
import TermsPage from "./TermsPage";

// AUTO-COMPOSED by the per-route native authoring pass — entries are
// merged per route from each accepted patch; hand edits are overwritten.
// An unregistered route renders the deterministic composition.

export type NativeRouteProps = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

export const nativeRoutes: Record<string, ComponentType<NativeRouteProps>> = {
  "/": HomePage,
  "/contact/": ContactPage,
  "/cookies/": CookiesPage,
  "/hts-code-lookup/": HtsCodeLookupPage,
  "/how-to-find-hs-code/": HowToFindHsCodePage,
  "/hts-chapter-notes/": HtsChapterNotesPage,
  "/hts-revisions/": HtsUpdatesPage,
  "/hts-updates/": HtsUpdatesPage,
  "/how-hs-codes-are-assigned/": HowHsCodesAreAssignedPage,
  "/pricing/": PricingPage,
  "/privacy/": PrivacyPage,
  "/refund/": RefundPage,
  "/terms/": TermsPage,
};

