"use client";

import { useState } from "react";

/** The site's one contact form: email + message, stored through /api/_site/contact. */
export function ContactForm() {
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

  return (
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
  );
}
