"use client";

import {
  useLayoutEffect, useRef, type CSSProperties, type ReactNode,
} from "react";
import { supportsGlassStage } from "./browser-support";
import { isElementNearViewport, observeNearViewport } from "./viewport-visibility";
import type { StudioSettings } from "./studio/studio-settings";
import type { GlassRenderer } from "./studio/render-glass";

let rendererModule: Promise<typeof import("./studio/render-glass")> | undefined;

export type LiquidGlassStageProps = {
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
  onRendererChange?: (renderer: "css" | "webgl") => void;
  /** Automatic refraction failed, excluding startup CSS and explicit CSS mode. */
  onRendererFallback?: () => void;
};

/** A bounded drawable with its own material and at most eight active lenses. */
export function LiquidGlassStage({
  backdrop, children, className, style, settings, renderer = "auto",
  viewport = false, decorativeBackdrop = false, maxPixelRatio = 2, onRendererChange, onRendererFallback,
}: LiquidGlassStageProps) {
  const host = useRef<HTMLDivElement>(null);
  const source = useRef<HTMLDivElement>(null);
  const runtime = useRef<GlassRenderer | undefined>(undefined);
  const current = useRef({ settings, onRendererChange, onRendererFallback });
  useLayoutEffect(() => {
    current.current = { settings, onRendererChange, onRendererFallback };
    runtime.current?.update(settings);
  }, [settings, onRendererChange, onRendererFallback]);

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

    const lifetime = new AbortController();
    const nested = decorativeBackdrop && !viewport && !!stage.parentElement?.closest("[data-glass-viewport]");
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
        runtime.current = renderGlass(stage, drawable, current.current.settings, mode => {
          report(mode);
          if (mode === "css") fallback();
        }, viewport, maxPixelRatio, prepared);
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
  }, [renderer, viewport, decorativeBackdrop, maxPixelRatio]);

  return (
    <div ref={host} data-glass-renderer="css" data-glass-viewport={viewport ? "" : undefined} className={className}
      style={{ position: "relative", isolation: "isolate", ...style }}>
      {viewport && children}
      <div style={viewport ? undefined : { position: "absolute", inset: 0, zIndex: -1, overflow: "hidden", borderRadius: "inherit" }}>
        <div ref={source} inert={decorativeBackdrop}
          style={{ position: "relative", width: "100%", height: viewport ? "auto" : "100%" }}>
          {backdrop}
        </div>
      </div>
      {!viewport && children}
    </div>
  );
}
