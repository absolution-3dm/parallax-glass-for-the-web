"use client";

import { GlassMaterial, GlassRoot } from "../registry/liquid-glass/glass-root";
import { IOSPointer } from "../registry/liquid-glass/compositions/ios-pointer";
import { tahoeWallpaper } from "./playground/data";
import { HeroActions } from "./playground/hero-actions";
import { useHeroGlassSettings } from "./playground/hero-glass";
import { useGlassSupport } from "./playground/glass-support";
import { HeroFloatStage } from "./playground/hero-float-stage";
import { ComponentsShowcase } from "./playground/installation-showcase";
import { MaterialAttributesGrid } from "./playground/material-attributes-grid";
import { Appear, AppearItem, PageShell } from "./playground/page-motion";
import { SiteNavigation } from "./playground/site-navigation";
import { HomeGuides, SiteFooter } from "./seo-pages";

export function Playground() {
  const { failed, ...support } = useGlassSupport();
  return (
    <PageShell>
      <IOSPointer />
      <div className="static-backdrop" aria-hidden />
      {/* A lost page context must stay on CSS when individual previews scroll into view. */}
      <GlassRoot {...support} quality={failed ? "css" : "auto"}>
        <div className="home-page">
          <SiteNavigation />
          <main id="top" data-glass-regions="native">
            <Hero />
            <div className="home-region"><MaterialAttributesGrid /></div>
            <ComponentsShowcase />
            <div className="home-region">
              <HomeGuides />
              <SiteFooter />
            </div>
          </main>
        </div>
      </GlassRoot>
    </PageShell>
  );
}

function Hero() {
  const settings = useHeroGlassSettings();
  return (
    <section className="hero" id="menu">
      <div className="scene-art" inert>
        <div className="hero-media" aria-hidden="true">
          <img className="hero-media__scene" src={tahoeWallpaper} alt="" decoding="async" fetchPriority="high" />
          <div className="hero-media__veil" />
        </div>
      </div>
      <GlassMaterial settings={settings}>
        <div className="hero-inner">
          <Appear className="hero-copy" data-glass-ink="64">
            <AppearItem as="h1">Liquid Glass for the Web</AppearItem>
            <AppearItem as="p" className="hero-lede">
              Build glass buttons, menus and navigation with open-source React
              components. Tune the refraction and lighting, then copy the JSX.
            </AppearItem>
            <HeroActions />
          </Appear>
          <Appear className="hero-orbit">
            <AppearItem className="hero-orbit__appear">
              <HeroFloatStage />
            </AppearItem>
          </Appear>
        </div>
      </GlassMaterial>
    </section>
  );
}
