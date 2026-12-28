import { Section, Closing, Points, Faq } from "@/components/Layout";
import { HtsSearchTool } from "./HtsSearchTool";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { Body } from "./Body";
import { readContent } from "@/lib/content";
import { getEngine } from "@/lib/hts/search";
import { uiStringsFor } from "@/lib/ui-strings";
import { siteConfig } from "@/lib/site-config";

const content = readContent("hts-code-lookup");

export default async function HtsCodeLookupPage() {
  const t = uiStringsFor("en");
  // The tariff data's own last-checked stamp (show_last_updated), as on the home page.
  const engine = await getEngine();
  const lastUpdated = engine.dataset().lastCheckedAt.slice(0, 10);
  const byId = Object.fromEntries(content.sections.map((s) => [s.id, s]));
  const toolSupport = byId["tool-support"];
  const usVsInternational = byId["us-vs-international"];
  const workedExample = byId["worked-example"];
  const readTenDigitResult = byId["read-ten-digit-result"];
  const searchEmpty = byId["search-empty"];
  const sixVsTenBoundary = byId["six-vs-ten-boundary"];
  const closing = byId["closing"];
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main" className="page page-tool">
        <section className="page-head page-head-tool">
          <h1>{content.h1}</h1>
        </section>

        <HtsSearchTool
          id="hts-search"
          t={t}
          headline={toolSupport.title}
          examples={["insulated travel mug", "8419.11", "fresh apples"]}
        />

        <section className="page-intro">
          {content.heroText ? <p className="page-lede">{renderCopy(content.heroText)}</p> : null}
          <p>{renderCopy(toolSupport.body)}</p>
          {lastUpdated ? (
            <p className="ss-updated">
              Last updated{" "}
              <time dateTime={lastUpdated}>{lastUpdated}</time>
            </p>
          ) : null}
        </section>

        <Section
          id={usVsInternational.id}
          title={usVsInternational.title}
          aside={
            <>
              <figure className="ss-figure">
                <div className="ss-code-legend" aria-hidden="true">
                  <div><span>09</span>Chapter — coffee, tea, maté and spices</div>
                  <div><span>0901</span>Heading — coffee</div>
                  <div><span>0901.21</span>Six-digit HS subheading (international)</div>
                  <div><span>.00</span>US statistical suffix (10-digit HTSUS)</div>
                </div>
                <figcaption>The same coffee reads <span className="ss-code">0901.21.00</span> in the US HTS: the international six digits stay, the US adds the statistical suffix.</figcaption>
              </figure>
              <p>
                <a href="/how-hs-codes-are-assigned/">How HS codes are assigned and classified</a>
              </p>
              <p>
                <a href="/hts-chapter-notes/">How to read HTS chapter notes</a>
              </p>
            </>
          }
        >
          <Body text={usVsInternational.body} id={usVsInternational.id} />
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
                  <p>{renderCopy(step.body)}</p>
                </li>
              ))}
            </ol>
          ) : null}
        </Section>

        <Section id={readTenDigitResult.id} title={readTenDigitResult.title}>
          <p>{renderCopy(readTenDigitResult.body)}</p>
          {readTenDigitResult.items?.length ? (
            <Points items={readTenDigitResult.items} />
          ) : null}
        </Section>

        <Section id={searchEmpty.id} title={searchEmpty.title}>
          <p>{renderCopy(searchEmpty.body)}</p>
          {searchEmpty.items?.length ? (
            <Points items={searchEmpty.items} />
          ) : null}
        </Section>

        <Section id={sixVsTenBoundary.id} title={sixVsTenBoundary.title}>
          <p>{renderCopy(sixVsTenBoundary.body)}</p>
          {sixVsTenBoundary.items?.length ? (
            <Points items={sixVsTenBoundary.items} />
          ) : null}
        </Section>

        {content.faq?.length ? <Faq items={content.faq} /> : null}

        <Closing
          id={closing.id}
          title={closing.title}
          line={renderCopy(closing.body)}
          action={
            <a className="ss-button" href="#hts-search">{t.homeCta ?? "Search codes now"}</a>
          }
        />
      </main>
      <SiteFooter config={siteConfig} />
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
