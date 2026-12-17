"use client";

import { LiquidGlass } from "../../registry/liquid-glass/liquid-glass";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight02Icon } from "@hugeicons/core-free-icons";
import { Link } from "./router";
import { ShowcaseCard } from "./showcase-card";

// Rendered from the original lens settings in scripts/material-previews.
const previews = [
  ["dispersion", "Dispersion"],
  ["reflections", "Edge reflections"],
  ["refraction", "Refraction"],
  ["splay", "Splay"],
  ["blur", "Blur & tint"],
] as const;

export function MaterialAttributesGrid() {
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

      <div className="material-grid">
        <ShowcaseCard
          title="Pointer highlight"
          fallbackTitle="Pointer highlight · CSS"
          background="/images/Carousel Background/03-edge.png"
        >
          <LiquidGlass
            width="min(250px, calc(100% - 32px))"
            height={128}
            borderRadius={64}
            material={{ preset: "control", tint: 0.32 }}
            pointerHighlight
          >
            <span className="installation-preview__label">Hover or press</span>
          </LiquidGlass>
        </ShowcaseCard>
        {previews.map(([name, title]) => (
          <article key={name} className="showcase-card material-preview">
            <picture>
              <source
                media="(390px < width <= 620px), (787px <= width <= 900px)"
                srcSet={`/images/materials/${name}-wide.webp`}
              />
              <img
                src={`/images/materials/${name}.webp`}
                alt=""
                decoding="async"
                fetchPriority="low"
                draggable={false}
              />
            </picture>
            <h3 className="showcase-card__copy">{title}</h3>
          </article>
        ))}
      </div>
    </section>
  );
}
