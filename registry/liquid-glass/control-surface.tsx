"use client";

import { LiquidGlass, type LiquidGlassProps } from "./liquid-glass";
import "./controls.css";

export type GlassControlProps = Pick<LiquidGlassProps, "material" | "materialMode" | "renderer">;

/** Keep the native control in charge of layout, events, focus and refs. */
export function ControlSurface({ material = "control", ...props }: GlassControlProps) {
  return (
    <LiquidGlass
      as="span"
      className="pg-surface"
      material={material}
      width="100%"
      height="100%"
      borderRadius={999}
      {...props}
    />
  );
}
