"use client";

import { useState } from "react";
import { Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { loadPage } from "@/lib/content";
import { siteConfig } from "@/lib/site-config";

type ContactContent = {
  title: string;
  description: string;
  h1: string;
  heroText?: string;
  ctas?: { label: string; href: string; primary?: boolean }[];
  sections: { id: string; title: string; body: string; items?: { title: string; body: string }[] }[];
  faq?: { question: string; answer: string }[];
};

function SectionBody({ body }: { body: string }) {
  const parts = body.split(/\[([^\]]+)\]\(([^)]+)\)/g);
  if (parts.length === 1) return <p>{body}</p>;
  const out: React.ReactNode[] = [parts[0]];
  for (let i = 1; i < parts.length; i += 3) {
    out.push(<a key={i} href={parts[i + 1]}>{parts[i]}</a>, parts[i + 2]);
  }
  return <p>{out}</p>;
}

export default function ContactPage() {
  const content = loadPage("contact") as ContactContent;
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: String(data.get("message") ?? ""),
          email: String(data.get("email") ?? ""),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && (json as { ok?: boolean }).ok) {
        setStatus("Thanks — your message is stored and we will reply by email.");
        form.reset();
      } else {
        setStatus("The message could not be stored. Please try again in a moment.");
      }
    } catch {
      setStatus("The message could not be sent — check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const form = content.sections.find((s) => s.id === "form");
  const what = content.sections.find((s) => s.id === "what-to-send");
  const rest = content.sections.filter((s) => s.id !== "form" && s.id !== "what-to-send");

  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main" className="page">
        <div className="page-head">
          <h1>{content.h1}</h1>
          {content.heroText ? <p className="page-lede">{renderCopy(content.heroText)}</p> : null}
        </div>
        {what ? (
          <Section id={what.id} title={what.title}>
            <SectionBody body={what.body} />
          </Section>
        ) : null}
        {form ? (
          <Section id={form.id} title={form.title}>
            <SectionBody body={form.body} />
            <form className="contact-form" data-shipsite-contact onSubmit={submit}>
              <label className="contact-field">
                <span className="contact-label">Your email — we reply here</span>
                <input type="email" name="email" required autoComplete="email" />
              </label>
              <label className="contact-field">
                <span className="contact-label">Message</span>
                <textarea name="message" rows={7} required />
              </label>
              <button type="submit" className="btn-primary" disabled={busy} aria-busy={busy}>
                {busy ? "Sending…" : "Send message"}
              </button>
              <p className="contact-status" data-shipsite-status role="status" aria-live="polite">
                {status ?? ""}
              </p>
            </form>
          </Section>
        ) : null}
        {rest.map((s) => (
          <Section key={s.id} id={s.id} title={s.title}>
            <SectionBody body={s.body} />
          </Section>
        ))}
        <div className="page-close">
          <a className="btn-primary" href="/">Back to the HTS lookup</a>
        </div>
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
