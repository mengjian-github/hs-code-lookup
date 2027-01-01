import { Faq, Section, Closing, HeroTool, Points } from "@/components/Layout";
import { HtsSearchTool } from "./HtsSearchTool";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { readContent } from "@/lib/content";
import { uiStringsFor } from "@/lib/ui-strings";
import { siteConfig } from "@/lib/site-config";

const content = readContent("home");

// The page shows its data's last-checked date (show_last_updated); every
// observedAt stamp in the home copy is a candidate, newest wins.
const lastUpdated =
  (JSON.stringify(content).match(/20\d{2}-\d{2}-\d{2}/g) ?? []).sort().at(-1) ?? null;

export default function HomePage() {
  const t = uiStringsFor("en");
  const byId = Object.fromEntries(content.sections.map((s) => [s.id, s]));
  const toolSupport = byId["tool-support"] ?? content.sections[0];
  const examples = byId["examples"];
  const freeLimits = byId["free-limits"];
  const goDeeper = byId["go-deeper"];
  const closing = byId["closing"] ?? content.sections[content.sections.length - 1];
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main" className="page page-home">
        <HeroTool
          id="lookup"
          title={content.h1}
          intro={
            <>
              {content.heroText ? <p className="page-lede">{renderCopy(content.heroText)}</p> : null}
              <p>{renderCopy(toolSupport.body)}</p>
              {lastUpdated ? (
                <p className="ss-updated">
                  Last updated{" "}
                  <time dateTime={lastUpdated}>{lastUpdated}</time>
                </p>
              ) : null}
            </>
          }
        >
          <HtsSearchTool
            id="hts-search"
            t={t}
            headline={toolSupport.title}
            examples={["insulated travel mug", "8419.11", "fresh apples"]}
          />
        </HeroTool>

        <Section id={examples.id} title={examples.title}>
          <p>{examples.body}</p>
          {examples.items?.length ? <Points items={examples.items} /> : null}
          {examples.table ? (
            <div className="ss-scroll">
              <table className="ss-table">
                <caption className="ss-visually-hidden">{examples.table.caption}</caption>
                <thead>
                  <tr>
                    {examples.table.columns.map((col) => (
                      <th scope="col" key={col}>{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {examples.table.rows.map((row, i) => (
                    <tr key={i}>
                      {row.cells.map((cell, j) => (
                        <td key={j}>{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </Section>

        <Section
          id={freeLimits.id}
          title={freeLimits.title}
          aside={
            <figure className="ss-figure">
              <div className="ss-code-legend" aria-hidden="true">
                <div><span>84</span>Chapter — machinery and electrical equipment</div>
                <div><span>8419</span>Heading — instantaneous water heaters</div>
                <div><span>8419.11</span>Six-digit HS subheading (international)</div>
                <div><span>2000</span>US statistical suffix (10-digit HTSUS)</div>
              </div>
              <figcaption>How one code <span className="ss-code">8419.11.2000</span> is built, layer by layer.</figcaption>
            </figure>
          }
        >
          <p>{renderCopy(freeLimits.body)}</p>
          {freeLimits.items?.length ? (
            (() => {
              const items = freeLimits.items as Array<{ title?: string; body?: string; group?: string }>;
              const groups = ["It can", "It cannot"]
                .map((label) => ({ label, items: items.filter((item) => item.group === label) }))
                .filter((group) => group.items.length > 0);
              if (!groups.length) return <Points items={freeLimits.items} />;
              return groups.map((group) => (
                <div key={group.label} className="ss-point-group">
                  <h3>{group.label}</h3>
                  <Points items={group.items} />
                </div>
              ));
            })()
          ) : null}
          <figure className="ss-figure ss-flow-figure">
            <div className="ss-flow-diagram" aria-hidden="true">
              <div className="ss-flow-box">Your product phrase</div>
              <div className="ss-flow-arrow">↓</div>
              <div className="ss-flow-box">Matching chapters, headings and 10-digit rows — each with its rate and its USITC source</div>
              <div className="ss-flow-arrow">↓</div>
              <div className="ss-flow-box">You confirm the code against the section and chapter notes</div>
            </div>
            <figcaption>What one free search gives you, end to end.</figcaption>
          </figure>
        </Section>

        <Section id={goDeeper.id} title={goDeeper.title}>
          <p>{renderCopy(goDeeper.body)}</p>
        </Section>

        {content.faq?.length ? <Faq items={content.faq} /> : null}

        <Closing
          id="closing"
          title={closing.title}
          line={closing.body}
          action={
            <a className="ss-button" href="#hts-search">{t.navCta ?? "Search codes now"}</a>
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
