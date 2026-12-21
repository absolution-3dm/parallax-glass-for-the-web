"use client";

import { LiquidGlass, type GlassControlProps } from "./liquid-glass";
import { getGlassMaterialSource } from "./materials/materials";
import "./controls.css";

export type { GlassControlProps } from "./liquid-glass";

/** Lifted thumbs use the clear pressed tint with the usual control blur. */
export const thumbMaterial = { preset: "selectionPressed", blur: getGlassMaterialSource("control").blur } as const;

/** Keep optical props off the underlying DOM or Radix element. */
export function splitControlProps<T extends GlassControlProps>({
  material, materialMode = "dark", renderer, pointerHighlight, reflectionWidth, ...props
}: T) {
  return { props, glass: { material, materialMode, renderer, pointerHighlight, reflectionWidth } };
}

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
