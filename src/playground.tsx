"use client";

import { useEffect, useState } from "react";
import { LiquidGlassStage } from "../registry/liquid-glass/liquid-glass-stage";
import { IOSPointer } from "../registry/liquid-glass/compositions/ios-pointer";
import { HeroActions } from "./playground/hero-actions";
import { useGlassFallback } from "./playground/glass-support";
import { HeroFloatStage } from "./playground/hero-float-stage";
import { ComponentsShowcase, InstallationShowcase } from "./playground/installation-showcase";
import { MaterialAttributesGrid } from "./playground/material-attributes-grid";
import { Appear, AppearItem, PageShell } from "./playground/page-motion";
import { SiteNavigation } from "./playground/site-navigation";
import { HomeSeoContent, SiteFooter } from "./seo-pages";

// A deeper bevel bends the scene and rear panes. Keep the expensive
// eight-sample reflection band narrow.
const heroSettings = {
  blurRadius: 5,
  refThickness: 32,
  refDistance: 0.055,
  refFactor: 1.85,
  refSplay: 55,
  refDispersion: 7,
  reflectionWidth: 4,
  refFresnelFactor: 14,
};

// A full desktop ray can cross several bevels on the smaller mobile faces.
const compactHeroSettings = {
  ...heroSettings,
  refThickness: 25,
  refDistance: 0.042,
  refDispersion: 4,
  refSplay: 45,
};

export function Playground() {
  const onFallback = useGlassFallback();
  return (
    <PageShell>
      <IOSPointer />
      <div className="static-backdrop" aria-hidden />
      <LiquidGlassStage viewport backdrop={<HomeContent />} onRendererFallback={onFallback}>
        <SiteNavigation />
      </LiquidGlassStage>
    </PageShell>
  );
}

function HomeContent() {
  const onFallback = useGlassFallback();
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const layout = matchMedia("(max-width: 720px)");
    const sync = () => setCompact(layout.matches);
    sync();
    layout.addEventListener("change", sync);
    return () => layout.removeEventListener("change", sync);
  }, []);

  return (
    <main id="top" data-glass-regions="">
      <section className="hero" id="menu" data-glass-underlay="">
        <LiquidGlassStage
          onRendererFallback={onFallback}
          decorativeBackdrop
          maxPixelRatio={1.5}
          style={{ height: "100%" }}
          settings={compact ? compactHeroSettings : heroSettings}
          backdrop={
            <div className="hero-media" aria-hidden="true">
              <img
                className="hero-media__scene"
                src="/images/hero-titanium.webp"
                alt=""
                decoding="async"
                fetchPriority="high"
              />
              <div className="hero-media__veil" />
            </div>
          }
        >
          <div className="hero-inner">
            <Appear className="hero-copy">
              <AppearItem as="h1">Liquid Glass for the Web</AppearItem>
              <AppearItem as="p" className="hero-lede">
                Open-source React controls with WebGL 2 refraction, reflections,
                and light that follows your pointer. CSS glass takes over on unsupported browsers.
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
      <div className="home-region"><ComponentsShowcase /></div>
      <div className="home-region"><InstallationShowcase /></div>
      <div className="home-region">
        <HomeSeoContent />
        <SiteFooter />
      </div>
    </main>
  );
}
