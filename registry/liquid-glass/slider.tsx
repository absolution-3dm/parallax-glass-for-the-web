"use client";

import type { ComponentProps } from "react";
import { Slider as Primitive } from "radix-ui";
import { ControlSurface, splitControlProps, type GlassControlProps } from "./control-surface";

export type GlassSliderProps = Omit<ComponentProps<typeof Primitive.Root>, "asChild" | "children"> &
  GlassControlProps & { thumbLabels?: readonly string[] };

export function GlassSlider({
  value, defaultValue, min = 0, max = 100, className = "", thumbLabels,
  "aria-label": label,
  "aria-labelledby": labelledBy, "aria-valuetext": valueText, ...rest
}: GlassSliderProps) {
  const { glass, props } = splitControlProps(rest);
  const initial = defaultValue ?? [min];
  const values = value ?? initial;
  return (
    <Primitive.Root
      data-slot="slider"
      data-mode={glass.materialMode}
      className={`pg-slider ${className}`.trim()}
      value={value}
      defaultValue={initial}
      min={min}
      max={max}
      {...props}
    >
      <Primitive.Track data-slot="slider-track" className="pg-slider-track">
        <Primitive.Range data-slot="slider-range" className="pg-slider-range" />
      </Primitive.Track>
      {values.map((_, index) => (
        <Primitive.Thumb
          key={index}
          data-slot="slider-thumb"
          data-glass-control=""
          className="pg-slider-thumb"
          aria-label={thumbLabels?.[index] ?? label}
          aria-labelledby={thumbLabels?.[index] ? undefined : labelledBy}
          aria-valuetext={valueText}
        >
          <ControlSurface {...glass} />
        </Primitive.Thumb>
      ))}
    </Primitive.Root>
  );
}

export { GlassSlider as Slider };
