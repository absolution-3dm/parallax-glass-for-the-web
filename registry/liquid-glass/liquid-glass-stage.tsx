"use client";

import {
  useLayoutEffect, useMemo, useRef, type CSSProperties, type ReactNode,
} from "react";
import { supportsGlassStage } from "./browser-support";
import { isElementNearViewport, observeNearViewport } from "./viewport-visibility";
import { GlassMaterialContext } from "./paint/glass-paint";
import { pixelRatioLimit, type StudioSettings } from "./studio/studio-settings";
import type { GlassLayer } from "./studio/glass-layers";
import type { GlassRenderer } from "./studio/render-glass";

let rendererModule: Promise<typeof import("./studio/render-glass")> | undefined;

export type LiquidGlassLayer = GlassLayer & {
  /** Original controls above this material. Higher stages see them through their glass. */
  foreground?: ReactNode;
};

export type LiquidGlassStageProps = {
  /** Independent lower stages, back to front. Children form the last stage. */
  layers?: readonly LiquidGlassLayer[];
  /** The original surface to draw, filling the stage. Never pass a copy of the page. */
  backdrop: ReactNode;
  /** Foreground controls remain in the DOM above the drawable. */
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  settings?: Partial<StudioSettings>;
  /** Upper bound for the WebGL backing resolution, in device pixels per CSS pixel. */
  maxPixelRatio?: number;
  renderer?: "auto" | "css";
  /** Keep controls fixed over an in-flow backdrop that scrolls with the document. */
  viewport?: boolean;
  /** Static art with no interaction. Can supply a texture inside a viewport stage. */
  decorativeBackdrop?: boolean;
  /** Inside a viewport, pass this decorative layer once to another decorative
   * stage as its backdrop. Keep the same wrapper mounted across updates. */
  wrapBackdrop?: (layer: ReactNode) => ReactNode;
  /** An open native popover whose glass shell is portaled outside the foreground. */
  popover?: HTMLElement | null;
  /** A foreground glass shell mounted in an external UI portal. */
  portalSurface?: HTMLElement | null;
  onRendererChange?: (renderer: "css" | "webgl") => void;
  /** Automatic refraction failed, excluding startup CSS and explicit CSS mode. */
  onRendererFallback?: () => void;
};

/** A bounded drawable with its own material and at most eight active lenses. */
export function LiquidGlassStage({
  backdrop, children, className, style, settings, layers, renderer = "auto",
  viewport = false, decorativeBackdrop = false, wrapBackdrop, popover, portalSurface, maxPixelRatio = 2, onRendererChange, onRendererFallback,
}: LiquidGlassStageProps) {
  const host = useRef<HTMLDivElement>(null);
  const source = useRef<HTMLDivElement>(null);
  const runtime = useRef<GlassRenderer | undefined>(undefined);
  const wrapped = !!wrapBackdrop && decorativeBackdrop && !viewport;
  // Rebuild only when the drawable slots themselves change. Replacing
  // controls or editing the material keeps both context and DOM alive.
  const structure = JSON.stringify(layers?.filter(item => item.foreground != null).map(item => item.id) ?? []);
  const current = useRef({ layers, settings, popover, portalSurface, onRendererChange, onRendererFallback });
  useLayoutEffect(() => {
    current.current = { layers, settings, popover, portalSurface, onRendererChange, onRendererFallback };
    runtime.current?.update(settings, popover, portalSurface, layers);
  }, [layers, settings, popover, portalSurface, onRendererChange, onRendererFallback]);

  useLayoutEffect(() => {
    const stage = host.current;
    const drawable = source.current;
    if (!stage || !drawable) return;
    const report = (mode: "css" | "webgl") => {
      stage.dataset.glassRenderer = mode;
      current.current.onRendererChange?.(mode);
    };
    report("css");
    if (renderer === "css") return;
    const fallback = () => current.current.onRendererFallback?.();
    if (!supportsGlassStage()) {
      fallback();
      return;
    }

    const nested = decorativeBackdrop && !viewport && !!stage.parentElement?.closest("[data-glass-viewport]");
    // Only a viewport provides sibling sources for both layers. Outside one,
    // keep CSS on the inner layer to avoid nesting native drawable canvases.
    if (wrapped && !nested) return;
    const lifetime = new AbortController();
    const underlay = nested && stage.parentElement?.hasAttribute("data-glass-underlay");
    const preview = nested && !underlay;
    let started = false;
    const probe = () => start(isElementNearViewport(stage, 1.5 * window.innerHeight));
    const start = (near: boolean) => {
      if (!near || started) return;
      started = true;
      window.removeEventListener("scroll", probe);
      window.removeEventListener("resize", probe);
      rendererModule ??= import("./studio/render-glass");
      void rendererModule.then(async ({ renderGlass, preparePreview }) => {
        // A viewport and its decorative first section can become visible
        // together. Let the viewport register its WebGL context first.
        if (underlay) await Promise.resolve();
        const prepared = preview ? await preparePreview(lifetime.signal) : undefined;
        if (lifetime.signal.aborted) return prepared?.discard();
        if (preview && !prepared) return fallback();
        runtime.current = renderGlass(stage, drawable, current.current.settings, report,
          viewport, maxPixelRatio, prepared, { layers: current.current.layers, onFallback: fallback, popover: current.current.popover, portalSurface: current.current.portalSurface });
        if (!runtime.current) fallback();
      }).catch(error => {
        if (lifetime.signal.aborted) return;
        fallback();
        console.warn("Using CSS glass", error);
      });
    };
    // The enclosing drawable clips intersections to the visible canvas,
    // even with a root margin. Check only until this preview has started.
    if (preview) probe();
    if (preview && !started) {
      window.addEventListener("scroll", probe, { passive: true, signal: lifetime.signal });
      window.addEventListener("resize", probe, { signal: lifetime.signal });
    }
    const stop = started ? undefined : observeNearViewport(stage, start);
    return () => {
      lifetime.abort();
      stop?.();
      runtime.current?.dispose();
      runtime.current = undefined;
    };
  }, [renderer, viewport, decorativeBackdrop, maxPixelRatio, wrapped, structure]);

  const material = useMemo(() => ({ settings, layers }), [settings, layers]);
  const controls = <GlassMaterialContext.Provider value={material}>{children}</GlassMaterialContext.Provider>;
  const layer = (
    <div style={viewport ? undefined : { position: "absolute", inset: 0, zIndex: -1, overflow: "hidden", borderRadius: "inherit" }}>
      <div ref={source} inert={decorativeBackdrop}
        style={{ position: "relative", width: "100%", height: viewport ? "auto" : "100%" }}>
        <GlassMaterialContext.Provider value={null}>{backdrop}</GlassMaterialContext.Provider>
      </div>
    </div>
  );
  return (
    <div ref={host} data-glass-renderer="css" data-glass-viewport={viewport ? "" : undefined} className={className}
      style={{ position: "relative", isolation: "isolate", "--glass-max-pixel-ratio": pixelRatioLimit(maxPixelRatio), ...style } as CSSProperties}>
      {layers?.map(item => item.foreground == null ? null : (
        <div key={item.id} data-glass-slot="" style={{ display: "contents" }}>
          <div data-glass-layer={item.id} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}>
            <GlassMaterialContext.Provider value={{ ...material, layer: item.id }}>{item.foreground}</GlassMaterialContext.Provider>
          </div>
        </div>
      ))}
      {viewport && controls}
      {wrapped ? wrapBackdrop(layer) : layer}
      {!viewport && controls}
    </div>
  );
}
