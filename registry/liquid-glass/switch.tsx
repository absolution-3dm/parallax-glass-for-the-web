"use client";

import type { ComponentProps } from "react";
import { Switch as Primitive } from "radix-ui";
import { ControlSurface, type GlassControlProps } from "./control-surface";

export type GlassSwitchProps = Omit<ComponentProps<typeof Primitive.Root>, "asChild" | "children"> &
  GlassControlProps & { size?: "sm" | "default" };

export function GlassSwitch({
  className = "", size = "default", material, materialMode = "dark", renderer, ...props
}: GlassSwitchProps) {
  return (
    <Primitive.Root
      data-slot="switch"
      data-size={size}
      data-mode={materialMode}
      className={`pg-switch ${className}`.trim()}
      {...props}
    >
      <ControlSurface material={material} materialMode={materialMode} renderer={renderer} />
      <Primitive.Thumb data-slot="switch-thumb" className="pg-switch-thumb" />
    </Primitive.Root>
  );
}

export { GlassSwitch as Switch };
