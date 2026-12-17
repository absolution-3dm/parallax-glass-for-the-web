"use client";

import {
  useLayoutEffect, useRef, type CSSProperties, type ReactNode,
} from "react";
import { supportsGlassStage } from "./browser-support";
import { observeNearViewport } from "./viewport-visibility";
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
};

/** A bounded drawable with its own material and at most eight active lenses. */
export function LiquidGlassStage({
  backdrop, children, className, style, settings, renderer = "auto",
  viewport = false, decorativeBackdrop = false, maxPixelRatio = 2, onRendererChange,
}: LiquidGlassStageProps) {
  const host = useRef<HTMLDivElement>(null);
  const source = useRef<HTMLDivElement>(null);
  const runtime = useRef<GlassRenderer | undefined>(undefined);
  const current = useRef({ settings, onRendererChange });
  useLayoutEffect(() => {
    current.current = { settings, onRendererChange };
    runtime.current?.update(settings);
  }, [settings, onRendererChange]);

  useLayoutEffect(() => {
    const stage = host.current;
    const drawable = source.current;
    if (!stage || !drawable) return;
    const report = (mode: "css" | "webgl") => {
      stage.dataset.glassRenderer = mode;
      current.current.onRendererChange?.(mode);
    };
    report("css");
    if (renderer === "css" || !supportsGlassStage()) return;

    let cancelled = false;
    let started = false;
    const stop = observeNearViewport(stage, near => {
      if (!near || started) return;
      started = true;
      rendererModule ??= import("./studio/render-glass");
      void rendererModule.then(async ({ renderGlass }) => {
        // A viewport and its decorative first section can become visible
        // together. Let the viewport register its WebGL context first.
        if (decorativeBackdrop && stage.parentElement?.hasAttribute("data-glass-underlay")) await Promise.resolve();
        if (!cancelled) runtime.current = renderGlass(stage, drawable, current.current.settings, report, viewport, maxPixelRatio);
      }).catch(error => {
        if (!cancelled) console.warn("Using CSS glass", error);
      });
    });
    return () => {
      cancelled = true;
      stop();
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
