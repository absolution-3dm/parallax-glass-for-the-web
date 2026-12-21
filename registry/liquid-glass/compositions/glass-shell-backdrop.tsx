"use client";

import { useLayoutEffect, useRef } from "react";
import { CssGlassPaint, useCssGlass, useGlassSettings } from "../paint/glass-paint";
import { studioFallback, studioShell } from "../paint/studio-fallback";
import type { StudioSettings } from "../studio/studio-settings";
import { bindGlassPointer, glassBackdropFilter, glassSurfaceCssVars } from "../surface";
import { resolveGlassMaterial, type GlassMaterialInput, type GlassMaterialMode } from "../materials/materials";
import { useMorphMenuOptional } from "./morph-menu/context";
import "../liquid-glass.css";
import "./liquid-glass-compositions.css";

export type GlassShellBackdropProps = {
  /** Used outside MorphMenu. Menu shells supply their own radius. */
  borderRadius?: number;
  material?: GlassMaterialInput;
  materialMode?: GlassMaterialMode;
  /** Match the stage's optics on CSS shells, including its blur radius. */
  fallbackSettings?: Partial<StudioSettings>;
};

/** Apply material to the surrounding glass shell. */
export function GlassShellBackdrop({
  material = "navigation", materialMode = "dark", borderRadius, fallbackSettings,
}: GlassShellBackdropProps) {
  const insideMenu = Boolean(useMorphMenuOptional());
  const paint = useRef<HTMLDivElement>(null);
  const css = useCssGlass(paint, true);
  const { settings, usePresetBlur, blendWithBackdrop } = useGlassSettings(paint, undefined, fallbackSettings, true);
  const studio = css ? settings : undefined;
  const lens = !!studio && blendWithBackdrop;
  const mode = studio ? (lens ? "lens" : "shell") : undefined;
  const { blur, tint, fill } = resolveGlassMaterial(material, materialMode);

  const cssBlur = usePresetBlur || (typeof material === "object" && material.blur !== undefined) ? blur : undefined;

  useLayoutEffect(() => {
    const shell = paint.current?.parentElement;
    if (!shell) return;
    const profile = studio && (lens
      ? { filter: "none", vars: studioFallback(studio, materialMode === "light", cssBlur) }
      : studioShell(studio, materialMode === "light", fill, tint, cssBlur));
    const filter = profile?.filter ?? (css ? glassBackdropFilter(blur) : "none");
    const vars = {
      ...glassSurfaceCssVars({ blur, tint, fill }),
      ...profile?.vars,
      "backdrop-filter": filter,
      "-webkit-backdrop-filter": filter,
    };
    const previous = Object.keys(vars).map(key => [key, shell.style.getPropertyValue(key)] as const);
    const previousMode = shell.dataset.glassMode;
    const hadClass = shell.classList.contains("glass-shell");
    shell.classList.add("glass-shell");
    shell.dataset.glassMode = materialMode;
    for (const [key, value] of Object.entries(vars)) shell.style.setProperty(key, String(value));
    const unbind = css ? bindGlassPointer(shell) : undefined;
    return () => {
      unbind?.();
      if (!hadClass) shell.classList.remove("glass-shell");
      if (previousMode === undefined) delete shell.dataset.glassMode;
      else shell.dataset.glassMode = previousMode;
      for (const [key, value] of previous) shell.style.setProperty(key, value);
    };
  }, [css, blur, tint, fill, materialMode, studio, cssBlur, lens]);

  return (
    <div ref={paint} aria-hidden className="glass-shell__paint" data-glass-studio={mode} style={{
      position: "absolute", inset: 0, pointerEvents: "none",
      borderRadius: insideMenu ? "inherit" : borderRadius ?? "inherit",
    }}>
      {css && <div className="glass-surface__lens"><CssGlassPaint mode={mode} /></div>}
      {css && <div className="glass-pointer-highlight" />}
    </div>
  );
}
