// The site's own visual recipe, written by the design stage and owned by the
// site's engineer from then on. PageRenderer links it in every page's <head>.
// The page's geometry is the platform's layout kit (app/frame.css); the site's
// look is this recipe and the styles its engineer writes. Rules that fetch,
// execute or cover the page are not allowed in it.
//
// Design: a customs ledger. Cool paper, navy ink, one action blue, the code
// and the rate set in tabular mono, surfaces separated by tone steps.
export const recipeStyles: string = `:root{--background:#eef2f7;--surface:#ffffff;--surface-alt:#e3eaf3;--surface-deep:#1d3557;--surface-deep-2:#24466e;--text:#1d3557;--text-strong:#12253c;--text-muted:#4a6079;--on-deep:#f2f6fb;--on-deep-muted:#a9bfd8;--accent:#2b6cb0;--accent-deep:#20568f;--on-accent:#ffffff;--accent-soft:#ddeafa;--accent-line:#9fc0e2;--line:#c9d5e3;--line-strong:#8ba3bd;--ok:#2f855a;--warn:#b7791f;--bad:#c53030;--radius:10px;--radius-sm:7px;--font-text:'Source Sans 3','Source Sans Pro',system-ui,sans-serif;--font-display:'Barlow Semi Condensed','Source Sans 3',system-ui,sans-serif;--font-mono:ui-monospace,'SFMono-Regular','Menlo','Consolas',monospace;--step-display:clamp(2.1rem,4vw,3.3rem);--step-title:1.7rem;--step-heading:1.2rem;--step-body:1.0625rem;--step-small:0.875rem}
html,body{background:var(--background);color:var(--text);font-family:var(--font-text);line-height:1.6}
h1,h2,h3,h4{font-family:var(--font-display);font-weight:600;letter-spacing:0;color:var(--text-strong);text-wrap:balance}
p{text-wrap:pretty}
a{color:var(--accent);text-underline-offset:2px}
a:hover{color:var(--accent-deep)}
::selection{background:var(--accent);color:var(--on-accent)}
button.ss-primary{background:var(--accent);color:var(--on-accent);border:0;border-radius:var(--radius-sm);min-height:48px;font-weight:600;font-family:var(--font-text)}
button.ss-primary:hover{background:var(--accent-deep)}
button.ss-primary:active{background:#1a487a}
button.ss-primary:disabled,button.ss-primary[aria-disabled=true]{opacity:0.5;cursor:not-allowed}
button.ss-secondary{background:var(--surface);color:var(--text-strong);border:2px solid var(--line-strong);border-radius:var(--radius-sm);min-height:44px;font-weight:500}
button.ss-secondary:hover{border-color:var(--accent);color:var(--accent-deep)}
.ss-tool{background:var(--surface);border:1px solid var(--line-strong);border-radius:var(--radius)}
/* Field edges sit on white and must read at 3:1 (WCAG 1.4.11); --line-strong alone is 2.6:1. */
:root{--field-line:#64748b}
.ss-field input,.ss-field select{background:var(--surface);border:1.5px solid var(--field-line);border-radius:var(--radius-sm);color:var(--text-strong);font-family:inherit}
.ss-field input:focus-visible,.ss-field select:focus-visible{outline:2px solid var(--accent);outline-offset:1px;border-color:var(--accent)}
.ss-code{font-family:var(--font-mono);font-variant-numeric:tabular-nums;letter-spacing:0.01em}
table{border-collapse:collapse;width:100%}
th,td{text-align:left;padding:0.55rem 0.75rem}
thead{border-bottom:2px solid var(--text-strong)}
tbody tr+tr{border-top:1px solid var(--line)}
tbody tr:nth-child(even){background:var(--surface-alt)}
/* Inner-page heads (prose pages + plain page-head pages): the h1 was inheriting
   body size and sat flush under the header; the lede sat tight under it. Scoped
   to these two heads only — never a global h1 change. */
main.page.prose-page > header.prose-hero > h1,
main.page > .page-head:not(.page-head-tool) > h1 {
  margin: 0;
  font-family: var(--font-display);
  font-weight: 700;
  font-size: clamp(1.875rem, 1.5rem + 1.4vw, 2.75rem);
  line-height: 1.12;
  text-wrap: balance;
  overflow-wrap: anywhere;
}
main.page.prose-page > header.prose-hero { padding-block-start: clamp(24px, 3vw, 40px); }
main.page.prose-page > header.prose-hero > p,
main.page > .page-head:not(.page-head-tool) > p {
  margin: 14px 0 0;
  max-width: 70ch;
  line-height: 1.55;
}
/* Section rhythm on prose pages: one interval of 32–48px between sections
   (the adjacent section's top padding stays 0), never stacked gaps. */
main.page.prose-page .ss-section { padding-block: clamp(32px, 4vw, 48px); }
main.page.prose-page .ss-section + .ss-section { padding-block-start: 0; }
.ss-updated{color:var(--text-soft,var(--text-strong));font-size:0.875rem;margin:8px 0 0}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
`;
