"use client";

import { Button, type GlassButtonProps } from "./button";

export type GlassIconButtonProps = Omit<GlassButtonProps, "size"> & {
  size?: "xs" | "sm" | "default" | "lg";
} & ({ "aria-label": string } | { "aria-labelledby": string });

export function GlassIconButton({ size = "default", ...props }: GlassIconButtonProps) {
  return (
    <Button
      data-slot="icon-button"
      size={size === "default" ? "icon" : `icon-${size}`}
      {...props}
    />
  );
}

export { GlassIconButton as IconButton };
