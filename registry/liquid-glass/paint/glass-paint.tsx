"use client";

import { useCallback, useId, useSyncExternalStore, type RefObject } from "react";
import { watchGlassPaint } from "../surface";
import { edgeBandOpacities } from "./edge-highlight";
import { GlassLightingPaint } from "./edge-highlight-paint";
import "./glass-paint.css";

// Keep SSR and the first frame usable before the stage loads. Subscribe to
// the one shell that owns this paint, even when the shell is a menu parent.
export function useCssGlass(ref: RefObject<HTMLElement | null>, parent = false) {
  const shell = useCallback(() => parent ? ref.current?.parentElement : ref.current, [ref, parent]);
  const subscribe = useCallback((notify: () => void) => {
    const node = shell();
    return node ? watchGlassPaint(node, notify) : () => {};
  }, [shell]);
  return useSyncExternalStore(subscribe, () => !shell()?.dataset.glassOptics, () => true);
}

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

/** CSS material only. Keep text and controls outside this paint stack. */
export function CssGlassPaint() {
  return (
    <span className="glass-kit-paint" aria-hidden="true">
      <GlassFillPaint className="glass-kit-base" />
      <GlassFillPaint className="glass-kit-luminosity" />
      <GlassLightingPaint />
    </span>
  );
}
