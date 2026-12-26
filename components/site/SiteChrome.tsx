"use client";

// The site's shared chrome: the header and the footer every page renders.
// The look is the customs-ledger recipe (cool paper, navy ink, one action
// blue); the words come from lib/ui-strings.ts, the links from lib/site-config.json.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Brand, Footer, Header } from "@/components/Layout";
import { AccountArea } from "@/components/AccountArea";
import type { SiteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";

function currentPath(href: string, path: string | null): boolean {
  if (!path) return false;
  return href === path || (href !== "/" && path.startsWith(href));
}

// Free-first launch ended: the header shows the account area (sign-in turns on
// when /api/auth/config reports it ready); the words stay the site's own.
export function SiteHeader({ config, path }: { config: SiteConfig; path?: string | null }) {
  const t = uiStringsFor(config.language);
  const here = usePathname() ?? path ?? null;
  return (
    <div className="ss-chrome-head">
      <Header
        brand={
          <Brand
            name={config.brandName}
            logo={config.brandLogo ? <img src={config.brandLogo} alt="" width={30} height={30} /> : undefined}
            href="/"
          />
        }
        links={config.nav.map((entry) => (
          <Link
            key={entry.href}
            href={entry.href}
            aria-current={currentPath(entry.href, here) ? "page" : undefined}
          >
            {entry.label}
          </Link>
        ))}
        actions={
          <>
            <AccountArea />
            <Link className="ss-header-cta" href={here === "/" ? "#tool-support" : "/#tool-support"}>
              {t.headerCta}
            </Link>
          </>
        }
        menuLabel={t.navToggleLabel}
        group={{
          label: t.footerGroupsLabel,
          links: (() => {
            const seen = new Set(config.nav.map((entry) => entry.href));
            const seenNodes: React.ReactNode[] = [];
            for (const group of config.footerGroups ?? []) {
              const kept = group.links.filter((link) => {
                if (seen.has(link.href)) return false;
                seen.add(link.href);
                return true;
              });
              if (kept.length === 0) continue;
              seenNodes.push(
                <div key={group.title} className="ss-phone-group">
                  <p className="ss-phone-group-title">{group.title}</p>
                  {kept.map((link) => (
                    <Link key={link.href} href={link.href}>
                      {link.label}
                    </Link>
                  ))}
                </div>,
              );
            }
            // The header's CTA travels inside the drawer too, where the row's
            // copy of it is hidden; on the desktop row only the Site map menu
            // carries it, so no action appears twice in one place.
            return [
              <Link key="menu-cta" className="ss-menu-cta" href={here === "/" ? "#tool-support" : "/#tool-support"}>
                {t.headerCta}
              </Link>,
              ...seenNodes,
            ];
          })(),
        }}
      />
    </div>
  );
}

export function SiteFooter({ config }: { config: SiteConfig }) {
  const t = uiStringsFor(config.language);
  return (
    <Footer smallprint={<span>{config.footerNote}</span>}>
      <div className="ss-footer-grid">
        {(config.footerGroups ?? []).map((group) => (
          <nav key={group.title} aria-label={group.title} className="ss-footer-group">
            <p className="ss-footer-title">{group.title}</p>
            <ul>
              {group.links.map((link) => (
                <li key={link.href}>
                  <Link href={link.href}>{link.label}</Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
        <div className="ss-footer-note">
          <Link href="/">{t.footerHomeLabel}</Link>
        </div>
      </div>
    </Footer>
  );
}
