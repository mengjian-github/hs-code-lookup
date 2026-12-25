/**
 * The owner's conversion check step 6 (Trust): 「先展示套餐价值和实际样例，成功后邀请评价」 —
 * the example is shown with the plans, and the visitor is invited to review after they have
 * got their result (or reached the paid plans), never before. No testimonial is written here
 * and no review is claimed: the invite is a link the visitor takes to a review site when one
 * is configured in lib/site-config.json; without one it simply does not render.
 */
import { siteConfig } from "@/lib/site-config";

type ReviewSite = { name?: string; url?: string };

export function FeedbackInvite() {
  const sites: ReviewSite[] = Array.isArray((siteConfig as { reviewSites?: unknown }).reviewSites)
    ? ((siteConfig as { reviewSites?: ReviewSite[] }).reviewSites || [])
    : [];
  const list = sites.filter((s) => typeof s?.name === "string" && typeof s?.url === "string" && s.name && s.url);
  if (!list.length) {
    // No review site is configured yet: the invite goes to the site's own
    // contact form instead of inventing a review destination. No review, user
    // count or refund promise is claimed here.
    return (
      <div className="page-close feedback-invite">
        <h2 className="feedback-invite-title">Tell us what you need</h2>
        <p data-shipsite-review-prompt="">
          Reached the plans after using the free lookup? If a plan is missing
          something or a sample does not match your product, tell us through
          the <a href="/contact/">contact page</a> — that is what shapes the
          paid plans next.
        </p>
      </div>
    );
  }
  return (
    <div className="page-close feedback-invite">
      <h2 className="feedback-invite-title">Used the lookup?</h2>
      <p data-shipsite-review-prompt="">
        Once you have a result, tell others what the search did for you. Reviews from real
        searches, written after the fact, are what this site will quote — never before then.
      </p>
      <ul className="feedback-invite-list">
        {list.map((s) => (
          <li key={s.url}>
            <a href={s.url} rel="nofollow noopener noreferrer" target="_blank" data-shipsite-review-prompt="">
              Review {s.name}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
