import type { Metadata } from "next";
import { Suspense } from "react";
import content from "@/content/pricing.json";
import { Faq, PlanCard, Plans, Section } from "@/components/Layout";
import RestorePurchase from "@/components/RestorePurchase";
import { FeedbackInvite } from "@/components/FeedbackInvite";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { loadPage } from "@/lib/content";
import { siteConfig } from "@/lib/site-config";
import CheckoutStatusBanner from "./CheckoutStatusBanner";

export const metadata: Metadata = {
  title: content.title,
  description: content.description,
};

/**
 * Pricing: four plan cards (Free, Pro and Studio in both billing periods) under the
 * monthly/yearly toggle, then the page's approved sections and questions, ending at the tool.
 */
export default function PricingPage() {
  const plans = content.sections.find((s) => s.id === "plans");
  const payments = content.sections.find((s) => s.id === "payments");
  const rest = content.sections.filter((s) => s.id !== "plans" && s.id !== "payments");

  const features = (tier: string): readonly string[] => {
    const item = plans?.items?.find((i) => i.title.toLowerCase() === tier);
    return item ? [item.body] : [];
  };

  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main" className="page">
        <div className="page-head">
          <h1>{content.h1}</h1>
          {content.heroText ? <p className="page-lede">{renderCopy(content.heroText)}</p> : null}
        </div>

        <Suspense fallback={null}>
          <CheckoutStatusBanner />
        </Suspense>

        {plans ? (
          <Section id="plans" title={plans.title}>
            <Plans periods={{ month: "Monthly", year: "Yearly", label: "Billing period" }}>
              <PlanCard
                name="Free"
                price="$0"
                period="forever"
                billing="month"
                features={features("free")}
                action={
                  <a className="ss-button ss-button-primary" href="/">
                    Open the free lookup
                  </a>
                }
              />
              <PlanCard
                name="Pro"
                price="$1"
                period="first month, then $9.99/mo"
                terms={<><strong>$1 first month</strong> for new customers, then <del>$9.99</del> $9.99/mo — the intro is one per customer, code-free.</>}
                billing="month"
                featured
                features={features("pro")}
                action={
                  <a className="ss-button ss-button-primary" href="/api/pay/checkout?plan=pro" data-shipsite-checkout data-product="pro">
                    Get Pro — $1 first month
                  </a>
                }
              />
              <PlanCard
                name="Studio"
                price="$29.99"
                period="per month"
                billing="month"
                features={features("studio")}
                action={
                  <a className="ss-button ss-button-primary" href="/api/pay/checkout?plan=studio" data-shipsite-checkout data-product="studio">
                    Get Studio
                  </a>
                }
              />
              <PlanCard
                name="Pro"
                price="$8.33"
                period="per month, billed $99.90 yearly"
                terms={<><del>$119.88</del> <strong>$99.90</strong> a year — save 17% versus the regular monthly price ($9.99/mo), two months free.</>}
                billing="year"
                features={features("pro")}
                action={
                  <a className="ss-button ss-button-primary" href="/api/pay/checkout?plan=pro-annual" data-shipsite-checkout data-product="pro-annual">
                    Get Pro yearly
                  </a>
                }
              />
              <PlanCard
                name="Studio"
                price="$24.99"
                period="per month, billed $299.90 yearly"
                terms={<><del>$359.88</del> <strong>$299.90</strong> a year — save 17% versus the regular monthly price ($29.99/mo), two months free.</>}
                billing="year"
                features={features("studio")}
                action={
                  <a className="ss-button ss-button-primary" href="/api/pay/checkout?plan=studio-annual" data-shipsite-checkout data-product="studio-annual">
                    Get Studio yearly
                  </a>
                }
              />
            </Plans>
            <p className="price-foot">
              The lookup itself is free on every plan; paid tiers lift the CSV export cap and add saved
              searches. <time dateTime="2026-12-21">Prices as of 21 December 2026</time>.
            </p>
          </Section>
        ) : null}

        {payments ? (
          <>
            <Section
              id="payments"
              title={payments.title}
              aside={
                <p className="price-manage">
                  Already on Pro or Studio?{" "}
                  <a href="/api/pay/portal" data-shipsite-billing-portal="">Manage your subscription or cancel</a>{" "}
                  — the same Stripe billing portal that opens from “Manage subscription” in your account menu.
                </p>
              }
            >
              <p>{renderCopy(payments.body)}</p>
              <RestorePurchase />
              {payments.items?.length ? (
                <ul>
                  {payments.items.map((i, index) => (
                    <li key={index}>{i.title ? `${i.title}: ${i.body}` : String(i)}</li>
                  ))}
                </ul>
              ) : null}
            </Section>
            {payments.table ? (
              <Section>
                <div className="ss-scroll">
                  <table className="ss-table">
                    <caption className="ss-visually-hidden">{payments.table.caption}</caption>
                    <thead>
                      <tr>
                        {payments.table.columns.map((col) => (
                          <th scope="col" key={col}>{col}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {payments.table.rows.map((row, i) => (
                        <tr key={i}>
                          {row.cells.map((cell, j) => (
                            <td key={j}>{renderCopy(cell)}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Section>
            ) : null}
          </>
        ) : null}

        {rest.map((s) => (
          <Section key={s.id} id={s.id} title={s.title}>
            {/* Trust: the reproducible paid-outcome example is marked so the funnel
                records proof_view when a visitor reads it. */}
            <p data-shipsite-proof={s.id === "pro-example" ? "" : undefined}>
              {renderCopy(s.body)}
            </p>
          </Section>
        ))}

        {content.faq?.length ? (
          <Section id="questions" title="Pricing questions">
            <Faq items={content.faq} />
          </Section>
        ) : null}

        <div className="page-close">
          <a className="btn-primary" href="/">
            Back to the free HTS lookup
          </a>
        </div>
      </main>
      <SiteFooter config={siteConfig} />
      {/* Owner 2026-12-21 「成功后邀请评价」: the visitor is invited after success, not before. */}
      <FeedbackInvite />
    </>
  );
}


function renderCopy(value: string) {
  const text = String(value ?? "");
  const chunks = text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/g);
  return chunks.map((chunk, index) => {
    const bold = /^\*\*([^*]+)\*\*$/.exec(chunk);
    if (bold) return <strong key={index}>{bold[1]}</strong>;
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(chunk);
    if (!link) return chunk;
    const label = link[1];
    const href = link[2];
    if (href.startsWith("https://")) {
      return <a key={index} href={href} data-prose-link="" rel="nofollow noopener" target="_blank">{label}</a>;
    }
    return <a key={index} href={href} data-prose-link="">{label}</a>;
  });
}
