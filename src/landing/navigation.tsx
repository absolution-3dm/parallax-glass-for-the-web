"use client";

import { LiquidGlass } from "../../registry/liquid-glass/liquid-glass";
import { topNavigationItems } from "../playground/data";
import { Link, useRouter } from "../playground/router";
import { SiteMobileNav } from "../playground/site-mobile-nav";
import { getSeoRoute } from "../seo";

export function Navigation() {
  const { path } = useRouter();
  const route = getSeoRoute(path);
  const current = "parent" in route ? route.parent : route.path;

  return (
    <header className="landing-nav">
      <Link className="site-brand" to="/">Parallax Glass</Link>
      <LiquidGlass className="site-nav-glass" material="navigation" pointerAttraction={false}
        width="max-content" height={46} borderRadius={23}>
        <nav className="site-nav-links" aria-label="Primary">
          {topNavigationItems.map(({ href, label }) => (
            <Link key={href} to={href} aria-current={current === href ? "page" : undefined}>
              {label}
            </Link>
          ))}
        </nav>
      </LiquidGlass>
      <div className="landing-mobile"><SiteMobileNav activePath={current} /></div>
    </header>
  );
}
