"use client";

import { memo, useState } from "react";
import { LiquidGlassStage } from "../registry/liquid-glass/liquid-glass-stage";
import { IOSPointer } from "../registry/liquid-glass/compositions/ios-pointer";
import { tahoeWallpaper } from "./playground/data";
import { HeroActions } from "./playground/hero-actions";
import { useHeroGlassSettings } from "./playground/hero-glass";
import { useGlassSupport } from "./playground/glass-support";
import { HeroFloatStage, heroLayers } from "./playground/hero-float-stage";
import { ComponentsShowcase } from "./playground/installation-showcase";
import { MaterialAttributesGrid } from "./playground/material-attributes-grid";
import { Appear, AppearItem, PageShell } from "./playground/page-motion";
import { popupSettings } from "./playground/popup-glass";
import { SiteNavigation } from "./playground/site-navigation";
import { HomeGuides, SiteFooter } from "./seo-pages";

// An empty override keeps the navigation on stage defaults while the menu is open.
const menuLayers = [{ id: "navigation", settings: {} }];

export function Playground() {
  const support = useGlassSupport();
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <PageShell>
      <IOSPointer />
      <div className="static-backdrop" aria-hidden />
      <LiquidGlassStage
        viewport
        layers={menuOpen ? menuLayers : undefined}
        settings={menuOpen ? popupSettings : undefined}
        backdrop={<HomeContent />}
        {...support}
      >
        <SiteNavigation menuOpen={menuOpen} onMenuOpenChange={setMenuOpen} />
      </LiquidGlassStage>
    </PageShell>
  );
}

// Opening the mobile menu changes the foreground optics only.
const HomeContent = memo(function HomeContent() {
  const support = useGlassSupport();
  const heroSettings = useHeroGlassSettings();

  return (
    <main id="top" data-glass-regions="">
      <section className="hero" id="menu" data-glass-underlay="">
        <LiquidGlassStage
          {...support}
          decorativeBackdrop
          layers={heroLayers}
          maxPixelRatio={1.5}
          style={{ height: "100%" }}
          settings={heroSettings}
          backdrop={
            <div className="hero-media" aria-hidden="true">
              <img
                className="hero-media__scene"
                src={tahoeWallpaper}
                alt=""
                decoding="async"
                fetchPriority="high"
              />
              <div className="hero-media__veil" />
            </div>
          }
        >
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
        </LiquidGlassStage>
      </section>

      <div className="home-region"><MaterialAttributesGrid /></div>
      <ComponentsShowcase />
      <div className="home-region">
        <HomeGuides />
        <SiteFooter />
      </div>
    </main>
  );
});
