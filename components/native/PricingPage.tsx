import type { Metadata } from "next";
import content from "@/content/pricing.json";
import { Faq, Plans, Section } from "@/components/Layout";
import { loadPage } from "@/lib/content";
import { Page } from "./Body";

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
    const card = plans?.cards?.find((c) => c.tier === tier);
    if (card) return card.features;
    const item = plans?.items?.find((i) => i.tier === tier);
    return item ? item.features ?? [item.body] : [];
  };

  return (
    <Page content={content}>
      <main id="main" className="page">
        <div className="page-head">
          <h1>{content.h1}</h1>
          {content.heroText ? <p className="page-lede">{content.heroText}</p> : null}
        </div>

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
                terms="**$1 first month** for new customers, then ~~$9.99~~ $9.99/mo — the intro is one per customer, code-free."
                billing="month"
                featured
                features={features("pro")}
                action={
                  // Free-first launch: no checkout yet — the plan stays readable,
                  // buying opens with the payment launch.
                  <span className="ss-button ss-button-primary" data-shipsite-coming-soon={tier}>
                    Coming soon
                  </span>
                }
              />
              <PlanCard
                name="Studio"
                price="$29.99"
                period="per month"
                billing="month"
                features={features("studio")}
                action={
                  <span className="ss-button ss-button-primary" data-shipsite-coming-soon={tier}>
                    Coming soon
                  </span>
                }
              />
              <PlanCard
                name="Pro"
                price="$8.33"
                period="per month, billed $99.90 yearly"
                terms="~~$119.88~~ **$99.90** a year — save 17% (two months free)."
                billing="year"
                features={features("pro")}
                action={
                  <span className="ss-button ss-button-primary" data-shipsite-coming-soon={tier}>
                    Coming soon
                  </span>
                }
              />
              <PlanCard
                name="Studio"
                price="$24.99"
                period="per month, billed $299.90 yearly"
                terms="~~$359.88~~ **$299.90** a year — save 17% (two months free)."
                billing="year"
                features={features("studio")}
                action={
                  <span className="ss-button ss-button-primary" data-shipsite-coming-soon={tier}>
                    Coming soon
                  </span>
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
          <Section id="payments" title={payments.title}>
            <p>{payments.body}</p>
            {payments.items?.length ? (
              <ul>
                {payments.items.map((i) => (
                  <li key={i.title ?? i}>{i.title ? `${i.title}: ${i.body}` : i}</li>
                ))}
              </ul>
            ) : null}
          </Section>
        ) : null}

        {rest.map((s) => (
          <Section key={s.id} id={s.id} title={s.title}>
            <p>{s.body}</p>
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
    </Page>
  );
}
