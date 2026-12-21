"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import {
  resolveGlassMaterial,
  type GlassMaterialInput,
  type GlassMaterialMode,
} from "./materials/materials";
import { studioFallback, studioShell } from "./paint/studio-fallback";
import { GlassShadow } from "./paint/edge-highlight-paint";
import type { StudioSettings } from "./studio/studio-settings";
import { CssGlassPaint, useCssGlass, useGlassSettings } from "./paint/glass-paint";
import { bindGlassPointer, glassBackdropFilter, glassSurfaceCssVars } from "./surface";
import "./liquid-glass.css";

export { resolveGlassMaterial } from "./materials/materials";
export type {
  GlassMaterialInput,
  GlassMaterialKey,
  GlassMaterialMode,
  GlassMaterialName,
  GlassMaterialParams,
  GlassPhysicalMaterialName,
  GlassSemanticMaterialName,
} from "./materials/materials";

export type PointerHighlightPreview = {
  /** Horizontal preview position normalized to the surface, 0–1. */
  x: number;
  /** Vertical preview position normalized to the surface, 0–1. */
  y: number;
  /** Optional fixed highlight strength; defaults to the hover strength. */
  strength?: number;
};

export type LiquidGlassProps = {
  /** Use phrasing content for a decorative surface inside a button or thumb. */
  as?: "div" | "span";
  children?: ReactNode;
  /** Selection chrome between the material and sharp content. */
  stateLayer?: ReactNode;
  /** Press feedback layer for interactive controls. */
  overlayLayer?: ReactNode;
  width?: number | string;
  height?: number | string;
  borderRadius?: number;
  materialMode?: GlassMaterialMode;
  /** Set false to disable the CSS backdrop sampler. */
  backdrop?: boolean;
  /** Width of the WebGL reflection band in CSS pixels. Defaults to the stage setting. */
  reflectionWidth?: number;
  /** Use a named lower stage for a material-only surface. */
  layer?: string;
  pointerAttraction?: boolean;
  /** Drive the light at normalized coordinates instead of following pointer events. */
  pointerHighlightPreview?: PointerHighlightPreview;
  className?: string;
  style?: CSSProperties;

  /** Use the nearest GlassRoot or explicit stage when supported. */
  renderer?: "auto" | "css";
  material?: GlassMaterialInput;
  /** Match the stage's material and cubic corners on the CSS path.
   * An explicit material.blur overrides the converted lens blur. */
  fallbackSettings?: Partial<StudioSettings>;
  /** CSS expression from 0 to 1 controlling blur and saturation. */
  materialProgress?: string;
  pointerHighlight?: boolean;
};

/** Optical props common to the native controls and animated compositions. */
export type GlassControlProps = Pick<LiquidGlassProps,
  "material" | "materialMode" | "renderer" | "pointerHighlight" | "reflectionWidth">;

export function LiquidGlass({
  as: Tag = "div", children, stateLayer, overlayLayer, width = 200, height = 80, borderRadius = 20,
  material = "regular", materialMode = "dark", materialProgress, pointerAttraction = true,
  pointerHighlight, pointerHighlightPreview, backdrop = true, className = "", style,
  renderer, reflectionWidth, layer, fallbackSettings,
}: LiquidGlassProps) {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const decorative = Tag === "span" && children == null;
  const resolved = resolveGlassMaterial(material, materialMode);
  const css = useCssGlass(surfaceRef);
  const { settings, usePresetBlur, blendWithBackdrop } = useGlassSettings(surfaceRef, layer, fallbackSettings);
  const studio = backdrop && settings;
  const mode = studio ? (blendWithBackdrop ? "lens" : "shell") : undefined;
  const blur = usePresetBlur || (typeof material === "object" && material.blur !== undefined)
    ? resolved.blur : undefined;
  const shell = css && studio && !blendWithBackdrop
    ? studioShell(studio, materialMode === "light", resolved.fill, resolved.tint, blur, materialProgress)
    : undefined;
  const filter = shell?.filter ?? (css && backdrop && !studio ? glassBackdropFilter(resolved.blur, materialProgress) : "none");
  const preview = pointerHighlightPreview;
  const interactive = pointerHighlight !== false && !preview;
  useEffect(() => {
    const surface = surfaceRef.current;
    if (css && surface && interactive) return bindGlassPointer(surface);
  }, [css, interactive]);

  return (
    <Tag
      ref={surfaceRef}
      aria-hidden={decorative || undefined}
      data-glass-layer={layer}
      data-glass-studio={mode}
      data-glass-mode={materialMode}
      data-glass-backdrop={backdrop}
      data-glass-reflection-width={reflectionWidth}
      data-glass-css={renderer === "css" || preview ? "" : undefined}
      data-glass-pointer={interactive}
      data-ios-pointer-attraction-disabled={pointerAttraction ? undefined : ""}
      className={`glass-surface ${className}`.trim()}
      style={{
        ...style, width, height, borderRadius,
        ...glassSurfaceCssVars(resolved),
        ...(shell?.vars ?? (css && studio && studioFallback(studio, materialMode === "light", blur))),
        backdropFilter: filter,
        WebkitBackdropFilter: filter,
      }}
    >
      {css && studio && blendWithBackdrop && <GlassShadow
        x={studio.shadowX} y={studio.shadowY}
        spread={studio.shadowExpand} strength={studio.shadowFactor}
      />}
      <Tag className="glass-surface__material">
        {css && <Tag className="glass-surface__lens" aria-hidden><CssGlassPaint mode={mode} /></Tag>}
        {stateLayer ? <Tag className="glass-surface__state">{stateLayer}</Tag> : null}
        {css && pointerHighlight !== false && (
          <Tag className="glass-pointer-highlight" aria-hidden style={preview ? {
            "--glass-pointer-x": `${preview.x * 100}%`,
            "--glass-pointer-y": `${preview.y * 100}%`,
            "--glass-highlight-strength": preview.strength ?? 0.34,
          } as CSSProperties : undefined} />
        )}
      </Tag>
      {overlayLayer ? <Tag className="glass-surface__overlay">{overlayLayer}</Tag> : null}
      {!decorative && <Tag className="glass-surface__content">{children}</Tag>}
    </Tag>
  );
}

export default LiquidGlass;
