"use client";

import {
  createContext, useCallback, useContext, useId, useLayoutEffect, useMemo, useState,
  useSyncExternalStore, type RefObject,
} from "react";
import { watchGlassPaint } from "../surface";
import type { GlassLayer } from "../studio/glass-layers";
import { resolveSettings, type StudioSettings } from "../studio/studio-settings";
import { edgeBandOpacities } from "./edge-highlight";
import { GlassLightingPaint } from "./edge-highlight-paint";
import "./glass-paint.css";

type StageMaterial = {
  blendWithBackdrop?: boolean;
  register?: (surface: HTMLElement, local?: Partial<StudioSettings>) => () => void;
  local?: Partial<StudioSettings>;
  layer?: string; settings?: Partial<StudioSettings>; layers?: readonly GlassLayer[] };
export const GlassMaterialContext = createContext<StageMaterial | null>(null);

// Match partitionLayers: an explicit layer replaces the stage overrides,
// and both resolve against the same defaults as the WebGL passes.
export function useGlassSettings(ref: RefObject<HTMLElement | null>, layer?: string, override?: Partial<StudioSettings>, parentShell = false) {
  const stage = useContext(GlassMaterialContext);
  const [ancestor, setAncestor] = useState<string>();
  const layers = stage?.layers;
  // Context follows React portals. Only mounted controls from this tree
  // can register, even when their DOM is attached directly to the body.
  const register = stage?.register;
  const local = stage?.local;
  useLayoutEffect(() => {
    // A shell backdrop applies its parent's class in a later layout effect.
    const node = parentShell ? ref.current?.parentElement : ref.current;
    if (node && register) return register(node, local);
  }, [ref, register, local, parentShell]);
  useLayoutEffect(() => {
    if (layers?.length && !layer) {
      setAncestor(ref.current?.closest<HTMLElement>("[data-glass-layer]")?.dataset.glassLayer);
    }
  }, [ref, layers, layer]);
  const settings = layers?.find(item => item.id === (layer ?? ancestor ?? stage?.layer))?.settings ?? stage?.settings;
  const enabled = !!stage || !!override;
  const resolved = useMemo(() => {
    if (enabled) return resolveSettings(override ? { ...settings, ...override } : settings);
  }, [enabled, settings, override]);
  // Local lens overrides predate GlassMaterial. An explicit region policy
  // applies to both surfaces and parent shells, including React portals.
  const blendWithBackdrop = stage?.blendWithBackdrop ?? (!!override && !parentShell);
  return { settings: resolved, blendWithBackdrop, usePresetBlur: !override && settings?.blurRadius === undefined };
}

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
export function CssGlassPaint({ mode }: { mode?: "shell" | "lens" }) {
  return (
    <span className="glass-kit-paint" data-glass-paint={mode} aria-hidden="true">
      <GlassFillPaint className="glass-kit-base" />
      <GlassFillPaint className="glass-kit-luminosity" />
      <GlassLightingPaint />
    </span>
  );
}
