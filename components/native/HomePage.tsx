import { Faq, Section, Points, Closing } from "@/components/Layout";
import { HtsSearchTool } from "./HtsSearchTool";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { ContactForm } from "@/components/site/ContactForm";
import { Body } from "./Body";
import { readContent } from "@/lib/content";
import { uiStringsFor } from "@/lib/ui-strings";
import { siteConfig } from "@/lib/site-config";

const content = readContent("home");

export default function HomePage() {
  const t = uiStringsFor("en");
  const byId = Object.fromEntries(content.sections.map((s) => [s.id, s]));
  const review = byId["review"];
  const toolSupport = byId["tool-support"] ?? content.sections[0];
  const examples = byId["examples"];
  const howToRead = byId["how-to-read"];
  const workedExample = byId["worked-example"];
  const verifyUsitc = byId["verify-usitc"];
  const freeLimits = byId["free-limits"];
  const sixOrTen = byId["six-or-ten"];
  const nextChapterNotes = byId["next-chapter-notes"];
  const aboutThisSite = byId["about-this-site"];
  const closing = byId["closing"] ?? content.sections[content.sections.length - 1];
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main" className="page page-home">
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
        </section>

        <Section id={examples.id} title={examples.title}>
          <p>{examples.body}</p>
          {examples.items?.length ? (
            <ul className="ss-point-list">
              {examples.items.map((item) => (
                <li key={item.title}>
                  <strong>{item.title}</strong>
                  <p>{renderCopy(item.body)}</p>
                </li>
              ))}
            </ul>
          ) : null}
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

        <Section id={howToRead.id} title={howToRead.title}>
          <Prose text={howToRead.body} id={howToRead.id} />
        </Section>

        <Section id={workedExample.id} title={workedExample.title}>
          <Prose text={workedExample.body} id={workedExample.id} />
          {workedExample.items?.length ? (
            <ul className="ss-point-list">
              {workedExample.items.map((item) => (
                <li key={item.title}>
                  <strong>{item.title}</strong>
                  <p>{renderCopy(item.body)}</p>
                </li>
              ))}
            </ul>
          ) : null}
        </Section>

        <Section id={verifyUsitc.id} title={verifyUsitc.title}>
          <Prose text={verifyUsitc.body} id={verifyUsitc.id} />
        </Section>

        <Section id={freeLimits.id} title={freeLimits.title}>
          <p>{renderCopy(freeLimits.body)}</p>
          {freeLimits.items?.length ? (
            <ul className="ss-point-list">
              {freeLimits.items.map((item) => (
                <li key={item.title}>
                  <strong>{item.title}</strong>
                  <p>{renderCopy(item.body)}</p>
                </li>
              ))}
            </ul>
          ) : null}
        </Section>

        <Section id={sixOrTen.id} title={sixOrTen.title}>
          <p>{renderCopy(sixOrTen.body)}</p>
        </Section>

        {content.faq?.length ? <Faq items={content.faq} /> : null}

        <Section id={nextChapterNotes.id} title={nextChapterNotes.title}>
          <p>{renderCopy(nextChapterNotes.body)}</p>
        </Section>

        <Section id={aboutThisSite.id} title={aboutThisSite.title}>
          <Body text={aboutThisSite.body} id={aboutThisSite.id} />
        </Section>

        {review ? (
          <Section id={review.id} title={review.title}>
            <Body text={review.body} id={review.id} />
            <ContactForm />
          </Section>
        ) : null}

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


/** Approved copy that mixes paragraphs and "- " bullet lines: bullets become a list, inline markdown stays live. */
function Prose({ text, id }: { text: string; id: string }) {
  const blocks = String(text ?? "").split(/\n\n+/);
  return (
    <>
      {blocks.map((block, i) => {
        const lines = block.split("\n");
        if (lines.length > 1 && lines.every((line) => line.trim().startsWith("- "))) {
          return (
            <ul key={`${id}-${i}`} className="prose-list">
              {lines.map((line, j) => (
                <li key={`${id}-${i}-${j}`}>{renderCopy(line.trim().slice(2))}</li>
              ))}
            </ul>
          );
        }
        return <p key={`${id}-${i}`}>{renderCopy(block.replace(/\n/g, " "))}</p>;
      })}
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
