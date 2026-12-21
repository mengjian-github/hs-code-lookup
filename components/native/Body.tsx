import type { ReactNode } from "react";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import type { PageContent } from "@/lib/content";

// Minimal inline-markdown renderer for approved copy: links, bold, code.
function inlineText(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*|`([^`]+)`/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1] !== undefined) {
      out.push(
        <a key={`${keyBase}-${i++}`} href={m[2]}>
          {m[1]}
        </a>,
      );
    } else if (m[3] !== undefined) {
      out.push(<strong key={`${keyBase}-${i++}`}>{m[3]}</strong>);
    } else if (m[4] !== undefined) {
      out.push(<code key={`${keyBase}-${i++}`}>{m[4]}</code>);
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Render a frozen copy body: paragraphs split on blank lines, inline markdown. */
export function Body({ text, id }: { text: string; id?: string }) {
  const parts = text.split(/\n\n+/);
  return (
    <>
      {parts.map((part, i) => (
        <p key={`${id ?? "p"}-${i}`}>{inlineText(part, `${id ?? "p"}-${i}`)}</p>
      ))}
    </>
  );
}
