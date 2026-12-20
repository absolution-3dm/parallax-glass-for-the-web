"use client";

import type { ComponentProps } from "react";
import { Switch as Primitive } from "radix-ui";
import { ControlSurface, splitControlProps, type GlassControlProps } from "./control-surface";

export type GlassSwitchProps = Omit<ComponentProps<typeof Primitive.Root>, "asChild" | "children"> &
  GlassControlProps & { size?: "sm" | "default" };

export function GlassSwitch({
  className = "", size = "default", ...rest
}: GlassSwitchProps) {
  const { glass, props } = splitControlProps(rest);
  return (
    <Primitive.Root
      data-slot="switch"
      data-size={size}
      data-mode={glass.materialMode}
      data-glass-control=""
      className={`pg-switch ${className}`.trim()}
      {...props}
    >
      <ControlSurface {...glass} />
      <Primitive.Thumb data-slot="switch-thumb" className="pg-switch-thumb" />
    </Primitive.Root>
  );
}

export { GlassSwitch as Switch };
