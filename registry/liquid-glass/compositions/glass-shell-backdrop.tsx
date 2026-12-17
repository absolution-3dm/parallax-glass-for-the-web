"use client";

import { useLayoutEffect, useRef } from "react";
import { CssGlassPaint, useCssGlass } from "../paint/glass-paint";
import { bindGlassPointer, glassBackdropFilter, glassSurfaceCssVars } from "../surface";
import { resolveGlassMaterial, type GlassMaterialInput, type GlassMaterialMode } from "../materials/materials";
import { useMorphMenuOptional } from "./morph-menu";
import "../liquid-glass.css";
import "./liquid-glass-compositions.css";

export type GlassShellBackdropProps = {
  /** Used outside MorphMenu. The animated container supplies its own radius. */
  borderRadius?: number;
  material?: GlassMaterialInput;
  materialMode?: GlassMaterialMode;
};

/** Sample on the moving shell so the material follows the entire spring. */
export function GlassShellBackdrop({
  material = "navigation", materialMode = "dark", borderRadius,
}: GlassShellBackdropProps) {
  const shellRef = useMorphMenuOptional()?.shellRef;
  const paint = useRef<HTMLDivElement>(null);
  const css = useCssGlass(paint, true);
  const { blur, tint, fill } = resolveGlassMaterial(material, materialMode);

  useLayoutEffect(() => {
    // The parent's React ref may not be attached yet on the initial layout pass.
    const shell = shellRef?.current ?? paint.current?.parentElement;
    if (!shell) return;
    const filter = css ? glassBackdropFilter(blur) : "none";
    const vars = {
      ...glassSurfaceCssVars({ blur, tint, fill }),
      "backdrop-filter": filter,
      "-webkit-backdrop-filter": filter,
    };
    const previous = Object.keys(vars).map(key => [key, shell.style.getPropertyValue(key)] as const);
    const previousMode = shell.dataset.glassMode;
    const hadClass = shell.classList.contains("glass-shell");
    shell.classList.add("glass-shell");
    shell.dataset.glassMode = materialMode;
    for (const [key, value] of Object.entries(vars)) shell.style.setProperty(key, value);
    const unbind = css ? bindGlassPointer(shell) : undefined;
    return () => {
      unbind?.();
      if (!hadClass) shell.classList.remove("glass-shell");
      if (previousMode === undefined) delete shell.dataset.glassMode;
      else shell.dataset.glassMode = previousMode;
      for (const [key, value] of previous) shell.style.setProperty(key, value);
    };
  }, [css, shellRef, blur, tint, fill, materialMode]);

  return (
    <div ref={paint} aria-hidden style={{
      position: "absolute", inset: 0, pointerEvents: "none",
      borderRadius: shellRef ? "inherit" : borderRadius ?? "inherit",
    }}>
      {css && <div className="glass-surface__lens"><CssGlassPaint /></div>}
      {css && <div className="glass-pointer-highlight" />}
    </div>
  );
}
