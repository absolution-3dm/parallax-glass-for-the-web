"use client";

import { useRef, type ComponentProps, type PointerEvent } from "react";
import { Slider as Primitive } from "radix-ui";
import { ControlSurface, splitControlProps, thumbMaterial, type GlassControlProps } from "./control-surface";
import { rubberBand, useThumbMotion } from "./thumb-motion";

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
  const motion = useThumbMotion(props.disabled);
  const bounds = useRef({ start: 0, end: 0 });
  const vertical = props.orientation === "vertical";
  const point = (event: PointerEvent) => vertical ? event.clientY : event.clientX;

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
      onPointerDown={event => {
        props.onPointerDown?.(event);
        // Radix composes these handlers. Suppress its value update too.
        if (!event.isPrimary || event.button !== 0) event.preventDefault();
        if (event.defaultPrevented || props.disabled) return;
        const root = event.currentTarget;
        const box = root.getBoundingClientRect();
        bounds.current = vertical ? { start: box.top, end: box.bottom } : { start: box.left, end: box.right };
        // Radix owns capture and focuses the active thumb, even across range crossings.
        motion.press(root, event.pointerId, point(event));
      }}
      onPointerMove={event => {
        props.onPointerMove?.(event);
        if (!event.isPrimary) event.preventDefault();
        if (!motion.owns(event) || event.defaultPrevented) return;
        const p = point(event);
        const { start, end } = bounds.current;
        const clamped = Math.max(start, Math.min(p, end));
        motion.slide(clamped, vertical, rubberBand(p - clamped, 12));
      }}
      onPointerUp={event => {
        props.onPointerUp?.(event);
        if (!event.isPrimary || event.button !== 0) event.preventDefault();
        if (motion.owns(event)) motion.release(155);
      }}
      onPointerCancel={event => {
        props.onPointerCancel?.(event);
        if (motion.owns(event)) motion.reset();
      }}
      onLostPointerCapture={event => {
        props.onLostPointerCapture?.(event);
        if (motion.owns(event)) motion.reset();
      }}
    >
      <Primitive.Track data-slot="slider-track" className="pg-slider-track">
        <span className="pg-slider-travel" data-single={values.length === 1 || undefined}>
          <Primitive.Range data-slot="slider-range" className="pg-slider-range" />
        </span>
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
          <ControlSurface {...glass} material={glass.material ?? thumbMaterial} />
        </Primitive.Thumb>
      ))}
    </Primitive.Root>
  );
}

export { GlassSlider as Slider };
