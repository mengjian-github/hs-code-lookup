"use client";

import { useSearchParams } from "next/navigation";

const MESSAGES: Record<string, { title: string; body: string }> = {
  unavailable: {
    title: "Online checkout is not open yet.",
    body: "No payment was taken, and paid plans cannot be bought online right now. The free HS code lookup works without payment.",
  },
  canceled: {
    title: "Checkout was not completed.",
    body: "Your online checkout was canceled and no payment was taken. The free HS code lookup works without payment whenever you need it.",
  },
  failed: {
    title: "Checkout was not completed.",
    body: "Online checkout could not be completed and no payment was taken. The free HS code lookup works without payment whenever you need it.",
  },
  manage_unavailable: {
    title: "Subscription management is not available online yet.",
    body: "You can manage or cancel your subscription once online billing is open. No charge was made, and your plan was not changed.",
  },
  no_subscription: {
    title: "No active subscription was found.",
    body: "Sign in with the email you used to buy, or look up your purchase with your order reference. The free HS code lookup works without a subscription.",
  },
};

export default function CheckoutStatusBanner() {
  const searchParams = useSearchParams();
  const key = searchParams.get("checkout") || "";
  const copy = MESSAGES[key];
  if (!copy) return null;
  return (
    <div className="checkout-notice" role="status" aria-live="polite">
      <p><strong>{copy.title}</strong> {copy.body}</p>
      <p><a href="/#hts-search">Use the free HTS code lookup</a></p>
      {key === "no_subscription" && (
        <p><a href="/pricing/">Back to pricing</a></p>
      )}
    </div>
  );
}
