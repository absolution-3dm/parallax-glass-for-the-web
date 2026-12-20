"use client";

import { motion } from "motion/react";
import type { HTMLMotionProps } from "motion/react";
import type { CSSProperties, ReactNode } from "react";
import LiquidGlass, { type GlassControlProps } from "../liquid-glass";
import { useGlassSquish } from "./use-glass-squish";
import "./liquid-glass-compositions.css";

export type LiquidGlassCapsuleProps = GlassControlProps & {
  /** Resting dimensions in CSS pixels. */
  width?: number;
  height?: number;
  borderRadius?: number;
  /** Starting position relative to the containing block. */
  initial?: { x: number; y: number };
  /** Limit drag to a parent ref or pixel bounds. Default: unconstrained. */
  dragConstraints?: HTMLMotionProps<"div">["dragConstraints"];
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
};

/** GlassRoot tracks the moving lens while the label keeps its original scale. */
export function LiquidGlassCapsule({
  width = 210,
  height = 150,
  borderRadius = 75,
  initial,
  dragConstraints,
  material = "navigation",
  className = "",
  style,
  children,
  ...glass
}: LiquidGlassCapsuleProps) {
  const { pressed, velocityX: squishVelocityX, scaleX, scaleY, boxShadow } = useGlassSquish();

  return (
    <motion.div
      onPointerDown={(event) => {
        if (event.pointerType === "mouse" && event.button !== 0) return;
        pressed.set(true);
      }}
      drag
      dragConstraints={dragConstraints}
      dragMomentum={false}
      onDrag={(_, info) => squishVelocityX.set(info.velocity.x)}
      onDragEnd={() => squishVelocityX.set(0)}
      className={`absolute cursor-grab touch-none select-none active:cursor-grabbing ${className}`.trim()}
      style={{ width, height, left: initial?.x, top: initial?.y, ...style }}
    >
      {/* Only the shell deforms. */}
      <motion.div
        style={{
          width: "100%",
          height: "100%",
          borderRadius,
          scaleX,
          scaleY,
          boxShadow,
        }}
      >
        <LiquidGlass
          width={width}
          height={height}
          borderRadius={borderRadius}
          material={material}
          {...glass}
          className="glass-pill-surface"
        />
      </motion.div>

      {/* The label stays sharp at its original scale. */}
      {children ? (
        <div className="liquid-glass-capsule__content">{children}</div>
      ) : null}
    </motion.div>
  );
}
