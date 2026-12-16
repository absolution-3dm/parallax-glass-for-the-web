"use client";

import type { ReactNode } from "react";
import { LiquidGlass, type GlassMaterialInput } from "../../registry/liquid-glass/liquid-glass";
import type { StudioSettings } from "../../registry/liquid-glass/studio/studio-settings";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight02Icon } from "@hugeicons/core-free-icons";
import { Link } from "./router";
import {
  ShowcaseCarousel,
  ShowcaseCarouselCard,
  ShowcaseCarouselItem,
} from "./showcase-carousel";

type MaterialAttributeCardConfig = {
  title: string;
  background: ReactNode;
  material: GlassMaterialInput;
  settings?: Partial<StudioSettings>;
  fallbackTitle?: string;
  pointerHighlight: boolean;
};

const CAROUSEL_BG = "/images/Carousel Background";

const materialAttributeCards: ReadonlyArray<MaterialAttributeCardConfig> = [
  {
    title: "Pointer highlight",
    fallbackTitle: "Pointer highlight · CSS",
    background: `${CAROUSEL_BG}/03-edge.png`,
    material: { preset: "control", tint: 0.32 },
    pointerHighlight: true,
  },
  {
    title: "Dispersion",
    fallbackTitle: "Thin tint · CSS",
    background: <div className="optics-scene optics-scene--dispersion" aria-hidden />,
    material: "thin",
    settings: {
      refThickness: 38,
      refDispersion: 26,
      blurRadius: 1,
      reflectionStrength: 0,
      glareFactor: 62,
    },
    pointerHighlight: false,
  },
  {
    title: "Edge reflections",
    fallbackTitle: "Edge lighting · CSS",
    background: <div className="optics-scene optics-scene--reflections" aria-hidden />,
    material: { preset: "control", tint: 0.35 },
    settings: {
      reflectionWidth: 12,
      glareFactor: 36,
      refDistance: 0.022,
      refDispersion: 0,
    },
    pointerHighlight: false,
  },
  {
    title: "Refraction",
    fallbackTitle: "Soft glow · CSS",
    background: <div className="optics-scene optics-scene--refraction" aria-hidden />,
    material: "regular",
    settings: {
      refThickness: 44,
      refDistance: 0.078,
      refDispersion: 0,
      reflectionStrength: 0,
      blurRadius: 1,
    },
    pointerHighlight: false,
  },
  {
    title: "Blur & tint",
    fallbackTitle: "Blur & tint · CSS",
    background: `${CAROUSEL_BG}/06-blur.png`,
    material: { preset: "panel", blur: 8, tint: 0.5, fill: "#15233d" },
    settings: { blurRadius: 32, tintOpacity: 18, tintColor: "#487aff" },
    pointerHighlight: false,
  },
];

export function MaterialAttributesCarousel() {
  return (
    <section className="component-section" id="customize">
      <div className="section-heading">
        <Link to="/customize" className="section-heading__link">
          <h2 className="section-heading__title">
            <span className="section-heading__title-text">Customize</span>
            <span className="section-heading__title-arrow" aria-hidden>
              <HugeiconsIcon
                icon={ArrowRight02Icon}
                size={28}
                color="currentColor"
                strokeWidth={2}
              />
            </span>
          </h2>
        </Link>
        <p>
          Hover or press the first lens to move the light. Open the customizer
          to tune WebGL refraction and compare the CSS fallback.
        </p>
      </div>

      <ShowcaseCarousel aria-label="Liquid glass material attributes">
        {materialAttributeCards.map((attribute) => (
          <ShowcaseCarouselItem key={attribute.title}>
            <ShowcaseCarouselCard
              title={attribute.title}
              background={attribute.background}
              fallbackTitle={attribute.fallbackTitle}
              settings={attribute.settings}
            >
              <LiquidGlass
                width="min(250px, calc(100% - 32px))"
                height={128}
                borderRadius={64}
                material={attribute.material}
                pointerHighlight={attribute.pointerHighlight}
              >
                {attribute.pointerHighlight && (
                  <span className="installation-preview__label">Hover or press</span>
                )}
              </LiquidGlass>
            </ShowcaseCarouselCard>
          </ShowcaseCarouselItem>
        ))}
      </ShowcaseCarousel>
    </section>
  );
}
