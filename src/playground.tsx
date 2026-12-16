"use client";

import { LiquidGlassStage } from "../registry/liquid-glass/liquid-glass-stage";
import { IOSPointer } from "../registry/liquid-glass/compositions/ios-pointer";
import { HeroActions } from "./playground/hero-actions";
import { HeroFloatStage } from "./playground/hero-float-stage";
import { ComponentsShowcase, InstallationShowcase } from "./playground/installation-showcase";
import { MaterialAttributesCarousel } from "./playground/material-attributes-carousel";
import { Appear, AppearItem, PageShell } from "./playground/page-motion";
import { SiteNavigation } from "./playground/site-navigation";
import { HomeSeoContent, SiteFooter } from "./seo-pages";

// Keep the light crossing the five overlapping panes in focus.
const heroSettings = {
  blurRadius: 1,
  refThickness: 24,
  refDistance: 0.032,
  refDispersion: 9.5,
  reflectionWidth: 8,
  glareAngle: -23,
  refFresnelFactor: 14,
};

export function Playground() {
  return (
    <PageShell>
      <IOSPointer />
      <div className="static-backdrop" aria-hidden />
      <LiquidGlassStage viewport backdrop={<HomeContent />}>
        <SiteNavigation />
      </LiquidGlassStage>
    </PageShell>
  );
}

function HomeContent() {
  return (
    <main id="top" data-glass-regions="">
      <section className="hero" id="menu">
        <LiquidGlassStage
          decorativeBackdrop
          style={{ height: "100%" }}
          settings={heroSettings}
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

      <div className="home-region"><MaterialAttributesCarousel /></div>
      <div className="home-region"><ComponentsShowcase /></div>
      <div className="home-region"><InstallationShowcase /></div>
      <div className="home-region">
        <HomeSeoContent />
        <SiteFooter />
      </div>
    </main>
  );
}
