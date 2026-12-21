"use client";

import { useEffect, useRef, type PointerEvent } from "react";

/** Only the artwork stretches. Radix keeps its original measurements and values. */
export function rubberBand(distance: number, limit: number) {
  return distance * limit / (limit + Math.abs(distance));
}

// Two components of a damped spring, integrated in seconds so that the
// response is the same at 60 and 120 Hz. A signed impulse lets a stop or
// reversal briefly compress the lens without moving the underlying value.
export function sliderSpring(stretch: number, momentum: number, delta: number, seconds: number) {
  const damping = 6, frequency = 9;
  const decay = Math.exp(-damping * seconds);
  const cos = Math.cos(frequency * seconds), sin = Math.sin(frequency * seconds);
  const impulse = Math.max(-0.18, Math.min(0.18, delta * 0.00675));
  return {
    stretch: decay * (stretch * cos + momentum * sin) + impulse,
    momentum: decay * (momentum * cos - stretch * sin) - impulse * damping / frequency,
  };
}

export function useThumbMotion(disabled?: boolean) {
  const held = useRef<{
    root: HTMLElement;
    id: number;
    start: number;
    time: number;
    point: number;
    spring?: { stretch: number; momentum: number };
    frame?: number;
    reduced: boolean;
  } | null>(null);
  const fade = useRef<number>(undefined);

  function reset() {
    clearTimeout(fade.current);
    const root = held.current?.root;
    if (!root) return;
    if (held.current?.frame !== undefined) cancelAnimationFrame(held.current.frame);
    root.removeAttribute("data-pg-lifted");
    root.removeAttribute("data-pg-preview");
    root.removeAttribute("data-pg-swing");
    root.style.removeProperty("--pg-drag");
    root.style.removeProperty("--pg-stretch");
    root.style.removeProperty("--pg-pull");
    held.current = null;
  }

  useEffect(() => {
    if (disabled) reset();
    return reset;
  }, [disabled]);

  function press(root: HTMLElement, id: number, point: number) {
    reset();
    const now = performance.now();
    held.current = { root, id, point, start: now, time: now, reduced: matchMedia("(prefers-reduced-motion: reduce)").matches };
    root.setAttribute("data-pg-lifted", "");
  }

  function slide(point: number, vertical: boolean, pull: number) {
    const grip = held.current;
    if (!grip || grip.reduced) return;
    const style = grip.root.style;
    if (pull) style.setProperty("--pg-pull", String(pull));
    else style.removeProperty("--pg-pull");
    const delta = (point - grip.point) * (vertical ? -1 : 1);
    grip.point = point;
    const now = performance.now();
    const { stretch = 0, momentum = 0 } = grip.spring ?? {};
    grip.spring = sliderSpring(stretch, momentum, delta, (now - grip.time) / 1000);
    grip.time = now;
    if (grip.frame === undefined) grip.frame = requestAnimationFrame(recover);
  }

  function recover() {
    const grip = held.current;
    if (!grip?.spring || grip.id < 0) return;
    const now = performance.now();
    const { stretch, momentum } = grip.spring;
    grip.spring = sliderSpring(stretch, momentum, 0, (now - grip.time) / 1000);
    grip.time = now;
    if (Math.hypot(stretch, momentum) < 0.001) {
      grip.root.style.removeProperty("--pg-stretch");
      grip.frame = undefined;
      return;
    }
    const scale = 1 + Math.max(-0.12, Math.min(0.18, grip.spring.stretch));
    grip.root.style.setProperty("--pg-stretch", String(scale));
    grip.frame = requestAnimationFrame(recover);
  }

  function release(minimum: number) {
    const grip = held.current;
    if (!grip) return;
    grip.id = -1;
    if (grip.frame !== undefined) cancelAnimationFrame(grip.frame);
    grip.root.style.removeProperty("--pg-stretch");
    grip.root.style.removeProperty("--pg-pull");
    // Let a quick tap finish lifting before the white face returns.
    const remaining = minimum - (performance.now() - grip.start);
    if (remaining > 0) fade.current = window.setTimeout(reset, remaining);
    else reset();
  }

  function owns(event: PointerEvent) {
    return event.pointerId === held.current?.id;
  }

  return { press, slide, release, reset, owns };
}
