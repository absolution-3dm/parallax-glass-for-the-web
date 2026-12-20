"use client";

import type { ComponentProps } from "react";
import { Slot } from "radix-ui";
import { useButtonPress } from "./compositions/ios-pointer";
import { ControlSurface, splitControlProps, type GlassControlProps } from "./control-surface";

export type GlassButtonProps = ComponentProps<"button"> & GlassControlProps & {
  asChild?: boolean;
  /** Disable magnetic motion without disabling the lens or its pointer light. */
  pointerAttraction?: boolean;
  size?: "xs" | "sm" | "default" | "lg" | "icon-xs" | "icon-sm" | "icon" | "icon-lg";
  variant?: "default" | "primary" | "secondary" | "outline" | "destructive" | "ghost" | "link";
};

export function GlassButton({
  asChild = false, size = "default", variant = "default", children,
  className = "", type, pointerAttraction = true, ...rest
}: GlassButtonProps) {
  const { glass, props } = splitControlProps(rest);
  const elastic = pointerAttraction && variant !== "link" && !props.disabled &&
    props["aria-disabled"] !== true && props["aria-disabled"] !== "true" &&
    props.draggable !== true && props.draggable !== "true";
  useButtonPress(elastic);
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      type={asChild ? type : type ?? "button"}
      data-slot="button"
      data-size={size}
      data-variant={variant}
      data-mode={glass.materialMode}
      data-glass-control={variant === "link" ? undefined : ""}
      data-ios-pointer-target={elastic ? "" : undefined}
      className={`pg-button ${className}`.trim()}
      {...props}
    >
      {variant !== "link" && (
        <ControlSurface
          {...glass}
          material={glass.material ?? (variant === "primary" ? "primary" : "control")}
          renderer={variant === "ghost" ? "css" : glass.renderer}
        />
      )}
      <Slot.Slottable>{children}</Slot.Slottable>
    </Comp>
  );
}

export { GlassButton as Button };
