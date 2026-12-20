"use client";

import { ArrowUpRight, ArrowRight } from "lucide-react";
import { IOSPointer } from "../../registry/liquid-glass/compositions/ios-pointer";
import { GlassRoot } from "../../registry/liquid-glass/glass-root";
import { HomeGuides, SiteFooter } from "../seo-pages";
import { useGlassSupport } from "../playground/glass-support";
import { PageShell } from "../playground/page-motion";
import { Link } from "../playground/router";
import { Opening } from "./opening";
import { Installation } from "./installation";
import { Navigation } from "./navigation";
import "./landing.css";

const optics = [
  ["pointer", "Pointer highlight", "A soft glow follows the tip of a mouse pointer."],
  ["dispersion", "Dispersion", "A white curve splits into red, green and blue at the edge."],
  ["reflections", "Edge reflections", "Blue and amber highlights along opposite sides of a pill."],
  ["refraction", "Refraction", "Black and white stripes bend beneath the glass."],
  ["splay", "Splay", "Vertical lines fan out toward the corners of a rounded panel."],
  ["blur", "Blur & tint", "A blue tint softens a bright line behind the glass."],
];

export function Materials() {
  return (
    <section id="customize" className="catalog" aria-labelledby="optics-heading">
      <h2 id="optics-heading">
        <Link to="/customize" className="catalog-link">Customize <ArrowRight aria-hidden /></Link>
      </h2>
      <p>Adjust blur, tint and reflections in the customizer. Drag the lens to compare WebGL 2 refraction with the CSS fallback.</p>
      <div className="optics-gallery">
        {optics.map(([id, name, caption]) => (
          <figure key={id}>
            <picture>
              <source media="(max-width: 580px)" srcSet={`/images/materials/${id}-wide.webp`} />
              <img src={`/images/materials/${id}.webp`} alt={caption} decoding="async" fetchPriority="low" />
            </picture>
            <figcaption>{name}</figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

export function LandingPage() {
  const { failed, ...support } = useGlassSupport();
  return (
    <>
      <IOSPointer />
      <GlassRoot quality={failed ? "css" : "auto"} {...support}>
        <PageShell className="landing">
          <Navigation />
          <main id="top">
            <Opening />
            <Materials />
            <section id="installation" className="catalog" aria-labelledby="install-heading">
              <h2 id="install-heading">Install React components</h2>
              <p>
                Choose a component, run the command at your shadcn project root, then copy a TSX example.
                <a href="/liquid-glass-shadcn">Installation guide <ArrowUpRight size={16} aria-hidden /></a>
              </p>
              <Installation />
            </section>
            <HomeGuides />
            <SiteFooter />
          </main>
        </PageShell>
      </GlassRoot>
    </>
  );
}
