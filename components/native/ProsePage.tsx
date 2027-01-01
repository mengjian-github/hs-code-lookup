import type { ReactNode } from "react";
import { Faq, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import type { FaqItem, PageContent } from "@/lib/content";
import { loadPage } from "@/lib/content";
import { siteConfig } from "@/lib/site-config";
import { Body } from "./Body";

/**
 * A reading page (legal, terms, privacy, cookies, refund): the hero with the H1 and the heroText,
 * then the approved sections in order, then the FAQ and the Closing action back to the tool.
 * The page's h1 comes from its content; the sections render exactly the approved copy.
 */

type SectionNode = PageContent["sections"][number];

function tableFor(section: SectionNode): ReactNode {
  const table = (section as { table?: ReactNode }).table;
  if (!table) return null;
  const t = table as {
    columns?: string[];
    rows?: Array<Array<string | ReactNode>>;
    caption?: string;
  };
  if (!t.columns?.length || !t.rows?.length) return null;
  return (
    <div className="ss-scroll">
      <table>
        {t.caption ? <caption>{t.caption}</caption> : null}
        <thead>
          <tr>
            {t.columns.map((col) => (
              <th scope="col" key={col}>
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {t.rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={j}>{typeof cell === "string" ? <Body text={cell} /> : cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function sectionBody(section: SectionNode): ReactNode {
  const items = (section as { items?: Array<{ title: string; body: string }> }).items;
  const table = (section as { table?: ReactNode }).table;
  return (
    <>
      {section.body ? <Body text={section.body} id={section.id} /> : null}
      {items?.length ? (
        <ul className="prose-list">
          {items.map((item, i) => (
            <li key={i}>
              <strong>{item.title}</strong>
              {item.body ? <Body text={item.body} /> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {table ? tableFor(section) : null}
    </>
  );
}

export function ProsePage({ content, toolHref = "/", toolVerb = "Look up an HS code now", related }: {
  content: PageContent;
  toolHref?: string;
  toolVerb?: string;
  related?: { href: string; label: string } | Array<{ href: string; label: string }>;
}) {
  const relatedLinks = related ? (Array.isArray(related) ? related : [related]) : [];
  const faq = (content.faq as FaqItem[] | undefined) ?? [];
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main" className="page prose-page">
        <header className="prose-hero">
          <h1>{content.h1}</h1>
          {content.heroText ? <p className="prose-lede">{renderCopy(content.heroText)}</p> : null}
          {content.lastCheckedAt ? (
            <p className="ss-updated">
              Last updated <time dateTime={content.lastCheckedAt}>{content.lastCheckedAt}</time>
            </p>
          ) : null}
        </header>

        {content.sections.map((section) => (
          <Section id={section.id} title={section.title} key={section.id} className="prose-section">
            {sectionBody(section)}
          </Section>
        ))}

        {faq.length ? (
          <Section id="faq" title="Questions" className="prose-section">
            <Faq items={faq} />
          </Section>
        ) : null}

        <Section id="back-to-tool" title="Start with the lookup" className="prose-section prose-close">
          <p>
            Enter a product description or a 6-digit/10-digit code and the lookup returns the heading,
            its parents and children, and the official USITC description.
          </p>
          {relatedLinks.length ? (
            <p>
              {relatedLinks.map((link, i) => (
                <span key={link.href}>
                  {i > 0 ? " · " : null}
                  <a href={link.href}>{link.label}</a>
                </span>
              ))}
            </p>
          ) : null}
          <p>
            <a className="ss-button ss-button-primary" href={toolHref}>
              {toolVerb}
            </a>
          </p>
        </Section>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}

export default ProsePage;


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
