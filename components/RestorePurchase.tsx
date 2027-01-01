"use client";

// Guest-purchase restore: a visitor who bought while signed out (guest checkout)
// signs in with the same email they paid with and restores the plan on any
// device. The server matches the verified session email to the order's paid
// email; this component never sends an email, tier or return URL to grant it.

import { useCallback, useEffect, useState } from "react";

type RestoreReply = {
  restored?: boolean;
  tier?: string;
  email?: string;
  error?: string;
};

type Config = { sign_in_ready?: boolean };
type Me = { signedIn?: boolean; signed_in?: boolean; email?: string };
type State = "idle" | "busy" | "signed-out" | "done" | "none" | "error";

const TIER_NAMES: Record<string, string> = {
  pro: "Pro",
  studio: "Studio",
  free: "Free",
};

export default function RestorePurchase() {
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [state, setState] = useState<State>("idle");
  const [message, setMessage] = useState("");

  const restore = useCallback(async () => {
    setState("busy");
    setMessage("");
    try {
      const res = await fetch("/api/pay/restore", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        redirect: "error",
        headers: { "x-requested-with": "fetch" },
      });
      if (res.status === 401) {
        setState("signed-out");
        setMessage("Sign in with the email you used at checkout, then restore your purchase.");
        return;
      }
      if (!res.ok) {
        setState("error");
        setMessage("We could not check your purchase just now. Please try again.");
        return;
      }
      const data = (await res.json()) as RestoreReply;
      if (data.restored) {
        const name = TIER_NAMES[data.tier || ""] || "Paid";
        setState("done");
        setMessage(`${name} is now active on this account — the same plan works on every device you sign in to.`);
      } else {
        setState("none");
        setMessage("No active paid plan was found for this account's email. If you bought with a different email, sign in with that one.");
      }
    } catch {
      setState("error");
      setMessage("We could not check your purchase just now. Please try again.");
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [cfgRes, meRes] = await Promise.all([
          fetch("/api/auth/config", { credentials: "same-origin", cache: "no-store" }),
          fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store" }),
        ]);
        const cfg = (await cfgRes.json().catch(() => ({}))) as Config;
        const me = (await meRes.json().catch(() => ({}))) as Me;
        if (cancelled) return;
        setReady(Boolean(cfg.sign_in_ready));
        const isSignedIn = Boolean(me.signedIn || me.signed_in);
        setSignedIn(isSignedIn);
        if (isSignedIn) void restore();
      } catch {
        /* Keep the action visible and usable when the probes fail. */
      }
    })();
    return () => { cancelled = true; };
  }, [restore]);

  const here = typeof window === "undefined"
    ? "/pricing/"
    : `${window.location.pathname}${window.location.search}#payments`;

  let control;
  if (signedIn) {
    control = (
      <button
        type="button"
        className="ss-button"
        data-shipsite-restore-purchase=""
        disabled={state === "busy"}
        onClick={() => { void restore(); }}
      >
        {state === "busy" ? "Checking your purchase…" : "Restore my purchase"}
      </button>
    );
  } else if (ready) {
    control = (
      <a
        className="ss-button"
        data-shipsite-restore-purchase=""
        href={`/api/auth/google/start?returnTo=${encodeURIComponent(here)}`}
      >
        Restore a guest purchase
      </a>
    );
  } else {
    control = (
      <button
        type="button"
        className="ss-button"
        data-shipsite-restore-purchase=""
        disabled
        title="Sign-in is not available yet"
      >
        Restore a guest purchase
      </button>
    );
  }

  return (
    <div className="restore-purchase" style={{ display: "grid", gap: "8px", marginTop: "12px" }}>
      {control}
      <p role="status" aria-live="polite" style={{ margin: 0, fontSize: "0.9375rem" }}>
        {message || `Bought as a guest? Sign in with the email you used at checkout and your plan returns on any device.${ready || signedIn ? "" : " Sign-in opens on this site once available."}`}
      </p>
    </div>
  );
}
