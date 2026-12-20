"use client";

import type { ReactNode } from "react";
import LiquidGlass, { type GlassControlProps } from "../liquid-glass";
import "./liquid-glass-compositions.css";

export type GlassIconPillProps = GlassControlProps & {
  children?: ReactNode;
  size?: number;
  className?: string;
};

export function GlassIconPill({
  children,
  size = 48,
  className = "",
  material = "navigation",
  ...glass
}: GlassIconPillProps) {
  return (
    <LiquidGlass
      width={size}
      height={size}
      borderRadius={size / 2}
      material={material}
      {...glass}
      className={`glass-pill-surface ${className}`.trim()}
    >
      {children}
    </LiquidGlass>
  );
}
