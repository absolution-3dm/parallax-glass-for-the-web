"use client";

import type { ComponentProps } from "react";
import { Slot } from "radix-ui";
import { ControlSurface, type GlassControlProps } from "./control-surface";

export type GlassButtonProps = ComponentProps<"button"> & GlassControlProps & {
  asChild?: boolean;
  size?: "xs" | "sm" | "default" | "lg" | "icon-xs" | "icon-sm" | "icon" | "icon-lg";
  variant?: "default" | "secondary" | "outline" | "destructive" | "ghost" | "link";
};

export function GlassButton({
  asChild = false, size = "default", variant = "default", children,
  material, materialMode = "dark", renderer, className = "", type, ...props
}: GlassButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      type={asChild ? type : type ?? "button"}
      data-slot="button"
      data-size={size}
      data-variant={variant}
      data-mode={materialMode}
      className={`pg-button ${className}`.trim()}
      {...props}
    >
      {variant !== "link" && (
        <ControlSurface material={material} materialMode={materialMode} renderer={variant === "ghost" ? "css" : renderer} />
      )}
      <Slot.Slottable>{children}</Slot.Slottable>
    </Comp>
  );
}

export { GlassButton as Button };
