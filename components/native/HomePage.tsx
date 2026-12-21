import { Faq, Section, Points, Closing } from "@/components/Layout";
import { HtsSearchTool } from "./HtsSearchTool";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { readContent } from "@/lib/content";
import { uiStringsFor } from "@/lib/ui-strings";
import { siteConfig } from "@/lib/site-config";

const content = readContent("home");

export default function HomePage() {
  const t = uiStringsFor("en");
  const [toolSupport, examples, aboutThisSite, closing] = content.sections;
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main" className="page page-home">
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

        <Section id={examples.id} title={examples.title}>
          <p>{examples.body}</p>
          {examples.items?.length ? (
            <ul className="ss-point-list">
              {examples.items.map((item) => (
                <li key={item.title}>
                  <strong>{item.title}</strong>
                  <p>{item.body}</p>
                </li>
              ))}
            </ul>
          ) : null}
        </Section>

        <Section id={aboutThisSite.id} title={aboutThisSite.title}>
          <p>{aboutThisSite.body}</p>
          {aboutThisSite.table ? (
            <div className="ss-scroll">
              <table className="ss-table">
                <caption className="ss-visually-hidden">{aboutThisSite.table.caption}</caption>
                <thead>
                  <tr>
                    {aboutThisSite.table.columns.map((col) => (
                      <th scope="col" key={col}>{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {aboutThisSite.table.rows.map((row, i) => (
                    <tr key={i}>
                      {row.map((cell, j) => (
                        <td key={j}>{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </Section>

        <Faq items={content.faq} />

        <Closing>
          <h2>{closing.title}</h2>
          <p>{closing.body}</p>
          <p className="closing-actions">
            <a className="ss-button" href="#hts-search">{t.navCta ?? "Search codes now"}</a>
          </p>
        </Closing>
      </main>
      <SiteFooter />
    </>
  );
}
