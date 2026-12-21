import { Section, Closing, Points, Faq } from "@/components/Layout";
import { HtsSearchTool } from "./HtsSearchTool";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { readContent } from "@/lib/content";
import { uiStringsFor } from "@/lib/ui-strings";

const content = readContent("hts-code-lookup");

export default function HtsCodeLookupPage() {
  const t = uiStringsFor("en");
  const [toolSupport, usVsInternational, workedExample, closing] = content.sections;
  return (
    <>
      <SiteHeader />
      <main id="main" className="page page-tool">
        <section className="page-head page-head-tool">
          <h1>{content.h1}</h1>
          {content.heroText ? <p className="page-lede">{content.heroText}</p> : null}
        </section>

        <HtsSearchTool
          id="hts-search"
          t={t}
          headline={toolSupport.title}
          lead={toolSupport.body}
          examples={["insulated travel mug", "8419.11", "fresh apples"]}
        />

        <Section id={usVsInternational.id} title={usVsInternational.title}>
          <p>{usVsInternational.body}</p>
          {usVsInternational.items?.length ? (
            <Points items={usVsInternational.items} />
          ) : null}
        </Section>

        <Section id={workedExample.id} title={workedExample.title}>
          <p>{workedExample.body}</p>
          {workedExample.items?.length ? (
            <ol className="ss-steps">
              {workedExample.items.map((step) => (
                <li key={step.title}>
                  <strong>{step.title}</strong>
                  <p>{step.body}</p>
                </li>
              ))}
            </ol>
          ) : null}
        </Section>

        <Faq items={content.faq} />

        <Closing>
          <h2>{closing.title}</h2>
          <p>{closing.body}</p>
          <p className="closing-actions">
            <a className="ss-button" href="#hts-search">{t.homeCta ?? "Search codes now"}</a>
          </p>
        </Closing>
      </main>
      <SiteFooter />
    </>
  );
}
