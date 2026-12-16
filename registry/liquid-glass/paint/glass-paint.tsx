"use client";

import { useId } from "react";
import { edgeBandOpacities } from "./edge-highlight";
import { GlassLightingPaint } from "./edge-highlight-paint";
import "./glass-paint.css";

/** Keep the mask mounted while resizing; no per-frame image URL decoding. */
function GlassFillPaint({ className }: { className: string }) {
  const maskId = `glass-fill-${useId().replace(/:/g, "")}`;
  return (
    <svg className={className} data-glass-fill width="100%" height="100%" aria-hidden focusable="false">
      <defs>
        <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%" style={{ maskType: "luminance" }}>
          <rect width="100%" height="100%" fill="white" />
          {(["top", "bottom"] as const).flatMap(side => edgeBandOpacities.map((opacity, index) => (
            <path key={`${side}-${index}`} fill="black" opacity={opacity} />
          )))}
        </mask>
      </defs>
      <rect width="100%" height="100%" mask={`url(#${maskId})`} />
    </svg>
  );
}

/** Shared glass layers. Keep text and controls outside this paint stack. */
export function GlassPaint() {
  return (
    <span className="glass-kit-paint" aria-hidden="true">
      <GlassFillPaint className="glass-kit-base" />
      <GlassFillPaint className="glass-kit-luminosity" />
      <GlassLightingPaint />
    </span>
  );
}
