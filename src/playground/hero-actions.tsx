"use client";

import { LiquidGlass } from "../../registry/liquid-glass/liquid-glass";
import { heroCtaMaterial, heroCustomizeMaterial } from "./data";
import { AppearItem } from "./page-motion";
import { Link } from "./router";

export function HeroActions() {
  // IOSPointer moves each link's nearest glass surface, including its WebGL lens.
  return (
    <AppearItem
      className="hero-cta-group"
      onDragStartCapture={(event) => event.preventDefault()}
    >
      <LiquidGlass
        width="100%"
        height={44}
        borderRadius={22}
        material={heroCtaMaterial}
        reflectionWidth={2}
        className="hero-cta__glass hero-cta__glass--blue"
      >
        <a className="hero-cta" href="#installation">Get component</a>
      </LiquidGlass>
      <LiquidGlass
        width="100%"
        height={44}
        borderRadius={22}
        material={heroCustomizeMaterial}
        reflectionWidth={2}
        className="hero-cta__glass"
      >
        <Link className="hero-cta" to="/customize">Customize</Link>
      </LiquidGlass>
    </AppearItem>
  );
}
