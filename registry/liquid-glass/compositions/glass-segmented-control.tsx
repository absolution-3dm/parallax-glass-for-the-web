"use client";

import {
  animate,
  motion,
  useMotionValue,
  useSpring,
  useTransform,
} from "motion/react";
import type { MotionStyle, MotionValue } from "motion/react";
import type {
  CSSProperties,
  PointerEvent as ReactPointerEvent,
  ReactNode,
} from "react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import LiquidGlass, { type GlassControlProps } from "../liquid-glass";
import type { GlassMaterialInput } from "../materials/materials";
import "./liquid-glass-compositions.css";

/**
 * Bridges Motion values into CSS custom properties for a `motion.*` `style`
 * prop. `MotionStyle` (from the `motion` package) only types known CSS
 * properties plus a handful of Motion-specific transform shorthands, so it
 * rejects arbitrary `--foo` keys even though Motion happily writes them to
 * the DOM at animation time. `T` pins down exactly which custom properties a
 * given usage sets (and whether their value is a plain number/string or a
 * live `MotionValue`), so the intersection stays type-safe without needing a
 * one-off inline cast at every call site.
 */
type MotionCssVars<T extends Record<`--${string}`, MotionValue<number> | number | string>> =
  MotionStyle & T;

export type GlassSegmentedItem = {
  value: string;
  label: ReactNode;
  disabled?: boolean;
  /** Renders the item as an anchor. Plain click still resolves through `onValueChange`; modifier-clicks (cmd/ctrl/shift/alt) fall through to native link behavior. */
  href?: string;
  /** Extra DOM attributes spread onto the rendered item (e.g. data-* hooks for unrelated systems like a magnetic-hover cursor). */
  itemProps?: Record<string, string | number | boolean | undefined>;
};

export type GlassSegmentedControlProps = GlassControlProps & {
  items: GlassSegmentedItem[];
  value?: string;
  defaultValue?: string;
  disabled?: boolean;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  onValueChange?: (value: string) => void;
  /** Resting width of one item, px. */
  itemWidth?: number;
  /** Resting height of one item, px. */
  itemHeight?: number;
  /** Inset between the pill edge and its items, px. */
  padding?: number;
  /** How far the pressed/dragged chip grows beyond its resting footprint, px. */
  radialExpansion?: number;
  /** Material for the enlarged chip while pressed/dragged. */
  pressedMaterial?: GlassMaterialInput;
  /** CSS expression from 0 to 1 controlling the navigation shell's sampler. */
  materialProgress?: string;
  /** Force the real pressed-glass layer on for stories and visual regression captures. */
  pressedPreview?: boolean;
  className?: string;
  itemClassName?: string;
  style?: CSSProperties;
};

// Apple's For You / Library example lifts in about 230 ms. A short
// switch peaks earlier and starts settling before the glide ends.
const LIFT = { duration: 0.25, ease: [0.41, 0.2, 0.48, 1] } as const;
const GLIDE = { duration: 0.57, ease: [0.4, -0.035, 0.4, 1.04] } as const;
const SNAP = { type: "spring", stiffness: 440, damping: 29, mass: 0.95 } as const;
const LAND = { type: "spring", stiffness: 310, damping: 20, mass: 0.95, velocity: 0 } as const;
const CHIP_DRAG_CLICK_CANCEL_PX = 4;
const CHIP_BODY_SPRING = { stiffness: 510, damping: 34, mass: 0.75 } as const;

function reduceMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Liquid-glass segmented control (Aave-style tab pill). The selected chip can
 * be grabbed and dragged between items — with mouse, touch, or pen — and
 * releasing snaps to the nearest one. While held, the glass grows from its
 * resting footprint and stretches horizontally with drag speed.
 *
 * Pass `defaultValue` or control selection with `value` and `onValueChange`.
 * This component owns geometry, drag physics, and glass material only — it
 * has no opinion on what selecting an item *does* (scroll, route, filter…),
 * that lives entirely in `onValueChange`.
 */
export function GlassSegmentedControl({
  items,
  value,
  defaultValue,
  disabled = false,
  "aria-label": label,
  "aria-labelledby": labelledBy,
  onValueChange: onChange,
  itemWidth = 76,
  itemHeight = 40,
  padding = 4,
  radialExpansion,
  material = "navigation",
  pressedMaterial = "selectionPressed",
  materialMode = "dark",
  renderer, pointerHighlight, reflectionWidth,
  materialProgress,
  pressedPreview = false,
  className = "",
  itemClassName = "",
  style,
}: GlassSegmentedControlProps) {
  const width = items.length * itemWidth + padding * 2;
  const height = itemHeight + padding * 2;
  // The stock lens expands more vertically than horizontally. Preserve
  // the symmetric inset for callers that specify their own expansion.
  const growY = radialExpansion ?? itemHeight * 0.2;
  const growX = radialExpansion ?? itemWidth * 0.07;

  const [selected, setSelected] = useState(defaultValue);
  const index = items.findIndex(item => item.value === (value ?? selected));
  const activeIndex = index >= 0 ? index : Math.max(0, items.findIndex(item => !item.disabled));
  const onValueChange = useCallback((next: string) => {
    if (disabled) return;
    if (value === undefined) setSelected(next);
    onChange?.(next);
  }, [disabled, value, onChange]);
  const initialX = padding + activeIndex * itemWidth;
  const focusIndex = items[activeIndex]?.disabled ? items.findIndex(item => !item.disabled) : activeIndex;

  const navRef = useRef<HTMLElement>(null);
  const itemRefs = useRef<Array<HTMLElement | null>>([]);
  const chipX = useMotionValue(initialX);
  const chipPress = useMotionValue(0);
  const chipBodyX = useSpring(chipX, CHIP_BODY_SPRING);
  const chipDrag = useMotionValue(0);
  const chipTrail = useTransform(() => {
    const limit = itemWidth * 0.08;
    return limit > 0 ? limit * Math.tanh((chipX.get() - chipBodyX.get()) / (2 * limit)) * chipDrag.get() : 0;
  });
  // A negative press is the small compression just after landing. Keep
  // both the fill and the outline on the same centre through the rebound.
  const chipWidth = useTransform(() => {
    const p = chipPress.get();
    return itemWidth + (p < 0 ? 4 * growX : 2 * growX + Math.abs(chipTrail.get())) * p;
  });
  // A fast horizontal stretch takes a little height out of the lens.
  const chipHeight = useTransform(() => {
    const squash = Math.min(growY * 0.4, Math.abs(chipTrail.get()) * 0.36);
    return itemHeight + (2 * growY - squash) * chipPress.get();
  });
  const chipTop = useTransform(() => padding + (itemHeight - chipHeight.get()) / 2);
  const chipCenter = useTransform(() => chipX.get() + itemWidth / 2 - chipTrail.get() * chipPress.get() * 0.15);
  const chipVisualX = useTransform(() => chipCenter.get() - chipWidth.get() / 2);
  const restingFillOpacity = useTransform(chipPress, [0, 0.5, 1], [1, 0.4, 0]);
  const dragGlassOpacity = useTransform(chipPress, [0, 0.45, 1], [0, 0.9, 1]);
  const labelZoom = useTransform(() => chipPress.get() * 0.155);

  // The preview uses the same enlarged lens and selection fade as a real press.
  useLayoutEffect(() => {
    if (!pressedPreview) return;
    chipPress.set(1);
    return () => chipPress.set(0);
  }, [chipPress, pressedPreview]);

  // x-offset of each item's left edge relative to the nav, in snap order.
  // Seeded with the ideal evenly-spaced layout so the very first paint (before
  // `measure()` can run) isn't at x=0; corrected to real measured positions
  // by the layout effect below before the user can interact.
  const snapsRef = useRef<number[]>(items.map((_, index) => padding + index * itemWidth));
  const activeIndexRef = useRef(activeIndex);
  const mounted = useRef(false);
  // A release requests a settle even if a controlled parent keeps the
  // old value. Animate to the committed selection in the layout effect.
  const [gesture, setGesture] = useState<{ tap?: number; velocity?: number }>({});
  const lastGesture = useRef(gesture);
  // Live state for the in-progress drag gesture, or null when idle.
  // `pointerId` pins this drag to the specific finger/cursor that started it —
  // required once touch is allowed, since a second finger touching the chip
  // would otherwise generate pointermove/pointerup events indistinguishable
  // from the first at the window-listener level.
  const dragRef = useRef<{
    pointerId: number;
    pointerX: number;
    baseX: number;
    moved: number;
  } | null>(null);
  // Aborts the window-level pointermove/pointerup/pointercancel listeners for
  // whichever drag is currently in flight (used both on a clean drag end and
  // as a safety net if a new pointerdown or an unmount interrupts one).
  const dragAbortRef = useRef<AbortController | null>(null);
  // Set when a drag traveled far enough to *not* count as a tap; the very
  // next click event on the item is swallowed once, then this resets.
  const suppressClickRef = useRef(false);

  // Plain linear scan — snaps.length is the item count (a handful at most for
  // any realistic segmented control), so this is cheaper than it looks and
  // not worth a binary search over a pre-sorted copy.
  const nearestSnapIndex = useCallback((x: number) => {
    const snaps = snapsRef.current;
    let best = 0;
    let bestDist = Infinity;
    snaps.forEach((snap, index) => {
      if (items[index]?.disabled) return;
      const dist = Math.abs(snap - x);
      if (dist < bestDist) {
        bestDist = dist;
        best = index;
      }
    });
    return best;
  }, [items]);

  // Use layout offsets (`offsetLeft`), not `getBoundingClientRect`. Under an
  // ancestor 3D tilt (hero orbit, etc.) screen-space deltas are foreshortened
  // along X, so the last snap lands short of the real item and the fill
  // looks like it has a huge right-side gap.
  const measure = useCallback(() => {
    const nav = navRef.current;
    if (!nav) return;
    itemRefs.current.length = items.length;
    const lefts = itemRefs.current.map((el) => (el ? el.offsetLeft : null));
    if (!lefts.every((x): x is number => x !== null)) return;
    snapsRef.current = lefts;
    itemRefs.current.forEach((el, i) => {
      el?.style.setProperty("--glass-item-center", String(lefts[i] + itemWidth / 2));
    });
  }, [items.length, itemWidth, padding]);

  // Press-drag of the active chip. Handlers are stable and read the latest
  // active index / snaps via refs so add/removeEventListener pair up cleanly.
  // Mouse, touch, and pen all funnel through the same Pointer Events path;
  // the `pointerId` check ignores any *other* pointer's move/end events (e.g.
  // a second finger touching the chip mid-drag) so only the pointer that
  // actually started the gesture can move or end it.
  const handleDragMove = useCallback(
    (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || event.pointerId !== drag.pointerId) return;
      // Belt-and-suspenders alongside `touch-action: none` below: some mobile
      // engines have, at times, re-evaluated touch-action against whatever
      // element currently sits under the finger rather than pinning it to the
      // touch-start target for the gesture's whole duration (spec says the
      // latter). Explicitly preventing default here means even if that
      // happens once the finger has wandered outside the pill's box, the
      // browser still can't reinterpret the rest of the gesture as a native
      // scroll and cancel our drag out from under the user.
      event.preventDefault();
      // Map screen delta into layout space when an ancestor applies 3D tilt
      // (getBoundingClientRect width ≠ offsetWidth under rotateY).
      const nav = navRef.current;
      const screenW = nav?.getBoundingClientRect().width ?? 0;
      const layoutW = nav?.offsetWidth ?? 0;
      const scaleX = screenW > 0 && layoutW > 0 ? layoutW / screenW : 1;
      const dx = (event.clientX - drag.pointerX) * scaleX;
      drag.moved = Math.max(drag.moved, Math.abs(dx));
      const snaps = snapsRef.current;
      const lo = Math.min(...snaps);
      const hi = Math.max(...snaps);
      const raw = drag.baseX + dx;
      const clamped = Math.max(lo, Math.min(hi, raw));
      // Rubber past the ends so it feels elastic — but truly bounded: tanh
      // matches the linear 0.12 give right at the edge (tanh(x) ≈ x for
      // small x) while asymptoting to ±growX however far the
      // pointer keeps going, instead of growing without bound.
      const overshoot = raw - clamped;
      const bounded = growX > 0
        ? growX * Math.tanh((overshoot * 0.12) / growX)
        : 0;
      chipX.set(clamped + bounded);
    },
    [chipX, growX],
  );

  // Shared by pointerup (deliberate release) and pointercancel (the OS/browser
  // yanks the gesture away — e.g. an incoming call, or the browser deciding a
  // touch was actually a scroll after all). Both must land the chip on a snap
  // point rather than leaving it stranded mid-drag.
  const handleDragEnd = useCallback(
    (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || event.pointerId !== drag.pointerId) return;
      dragAbortRef.current?.abort();
      dragAbortRef.current = null;
      dragRef.current = null;
      const targetIndex = nearestSnapIndex(chipX.get());
      const commit = event.type === "pointerup" && targetIndex !== activeIndexRef.current;
      const rest = pressedPreview ? 1 : 0;
      const trail = commit ? chipTrail.get() : 0;
      const distance = snapsRef.current[targetIndex] - chipX.get();
      // Capture the trailing edge's momentum before clearing the drag,
      // even if React commits the new value on a later frame.
      const velocity = distance * trail > 0 ? trail * 44 : 0;
      if (reduceMotion()) {
        chipDrag.jump(0);
        chipPress.jump(rest);
      } else {
        animate(chipDrag, 0, SNAP);
        // When the finger has nearly reached the next stop, let the
        // trailing edge catch up before the chip shrinks into place.
        const remaining = Math.abs(distance) / Math.max(1, itemWidth);
        const delay = Math.min(0.105, Math.abs(velocity) / 1800) * Math.max(0, 1 - 2 * remaining);
        animate(chipPress, rest, { ...LAND, delay });
      }
      suppressClickRef.current = event.type === "pointerup" && drag.moved > CHIP_DRAG_CLICK_CANCEL_PX;

      if (commit) onValueChange(items[targetIndex].value);
      setGesture({ velocity });
    },
    [chipX, chipPress, chipDrag, chipTrail, itemWidth, items, nearestSnapIndex, onValueChange, pressedPreview],
  );

  const switchToIndex = (index: number) => {
    onValueChange(items[index].value);
    setGesture({ tap: index });
  };

  const handleChipPointerDown = useCallback(
    (index: number) => (event: ReactPointerEvent<HTMLElement>) => {
      // Only the selected item's fill is draggable; other taps just select.
      // `button !== 0` still filters out e.g. a right-click drag with the
      // mouse; touch/pen report button 0 on contact, so this one check works
      // uniformly across all pointer types — no separate mouse/touch branch.
      if (!event.isPrimary || event.button !== 0 || dragRef.current) return;
      suppressClickRef.current = false;
      if (index !== activeIndexRef.current) return;
      measure();
      // A new grab takes ownership from an in-flight snap or click timeline.
      chipX.stop();
      chipPress.stop();
      dragRef.current = {
        pointerId: event.pointerId,
        pointerX: event.clientX,
        baseX: chipX.get(),
        moved: 0,
      };
      chipBodyX.jump(chipX.get());
      const reduced = reduceMotion();
      chipDrag.jump(reduced ? 0 : 1);
      // Route all subsequent events for this gesture to the item itself
      // (rather than whatever the finger/cursor happens to be over) so a
      // touch drifting off the small item's hit box mid-drag doesn't drop it.
      event.currentTarget.setPointerCapture(event.pointerId);
      if (!reduced) animate(chipPress, 1, LIFT);
      dragAbortRef.current?.abort();
      const ac = new AbortController();
      dragAbortRef.current = ac;
      window.addEventListener("pointermove", handleDragMove, { signal: ac.signal });
      window.addEventListener("pointerup", handleDragEnd, { signal: ac.signal });
      window.addEventListener("pointercancel", handleDragEnd, { signal: ac.signal });
    },
    [chipX, chipPress, chipBodyX, chipDrag, handleDragEnd, handleDragMove, measure],
  );

  useLayoutEffect(() => {
    measure();
    const current = gesture !== lastGesture.current ? gesture : undefined;
    const tap = current?.tap === activeIndex;
    lastGesture.current = gesture;
    activeIndexRef.current = activeIndex;
    const x = snapsRef.current[activeIndex];
    if (dragRef.current || x === undefined) return;
    if (!mounted.current || reduceMotion()) {
      mounted.current = true;
      chipX.jump(x);
      chipPress.jump(pressedPreview ? 1 : 0);
      return;
    }
    if (tap && !pressedPreview) {
      animate(chipPress, [chipPress.get(), 0.8, 0], {
        duration: 0.55,
        times: [0, 0.36, 1],
        ease: [[0.38, 0.06, 0.53, 1], [0.36, 0, 0.37, 1]],
      });
    }
    // Motion replaces the previous animation on this value, including
    // interrupted taps and changes made by the controlled parent.
    const velocity = current?.velocity ?? 0;
    animate(chipX, x, tap ? GLIDE : { ...SNAP, velocity: velocity * (x - chipX.get()) > 0 ? velocity : 0 });
  }, [activeIndex, chipPress, chipX, gesture, measure, pressedPreview]);

  useEffect(() => {
    let cancelled = false;
    const sync = () => {
      const index = activeIndexRef.current;
      const previous = snapsRef.current[index];
      measure();
      const x = snapsRef.current[index];
      if (!dragRef.current && x !== undefined && x !== previous) chipX.jump(x);
    };
    document.fonts?.ready.then(() => { if (!cancelled) sync(); });
    window.addEventListener("resize", sync);
    return () => {
      cancelled = true;
      window.removeEventListener("resize", sync);
    };
  }, [chipX, measure]);

  useEffect(() => () => {
    dragAbortRef.current?.abort();
    dragRef.current = null;
  }, []);

  // iOS Safari can still start a text selection (word-select highlight, then
  // the selection-menu callout) from rapid repeated taps even though every
  // item already has `user-select: none` — that CSS is supposed to be
  // sufficient but isn't reliably honored by Safari for this specific
  // fast-tap-repetition gesture. `selectstart` fires right as the selection
  // is about to begin, so suppressing it here is the last line of defense
  // once the CSS property alone doesn't hold.
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const preventSelectStart = (event: Event) => event.preventDefault();
    nav.addEventListener("selectstart", preventSelectStart);
    return () => nav.removeEventListener("selectstart", preventSelectStart);
  }, []);

  return (
    <LiquidGlass
      width={width}
      height={height}
      borderRadius={height / 2}
      material={material}
      renderer={renderer}
      pointerHighlight={pointerHighlight}
      reflectionWidth={reflectionWidth}
      materialMode={materialMode}
      materialProgress={materialProgress}
      className={`glass-pill-surface glass-segmented-surface ${className}`.trim()}
      stateLayer={
        <motion.span
          className="glass-state-chip"
          style={{ width: chipWidth, height: chipHeight, top: chipTop, x: chipVisualX }}
        >
          <motion.span
            className="glass-state-chip__fill"
            style={{ opacity: restingFillOpacity }}
          />
        </motion.span>
      }
      overlayLayer={
        <motion.span
          className="glass-state-chip glass-state-chip--pressed"
          style={{
            width: chipWidth,
            height: chipHeight,
            top: chipTop,
            x: chipVisualX,
          }}
        >
          <motion.span
            className="glass-segmented-drag-glass"
            style={
              {
                "--glass-segmented-drag-progress": dragGlassOpacity,
              } as MotionCssVars<{
                "--glass-segmented-drag-progress": typeof dragGlassOpacity;
              }>
            }
          >
            <LiquidGlass
              width="100%"
              height="100%"
              borderRadius={999}
              backdrop={false}
              renderer={renderer}
              pointerHighlight={false}
              material={pressedMaterial}
              materialMode={materialMode}
              className="glass-segmented-drag-surface"
            />
          </motion.span>
        </motion.span>
      }
      style={style}
    >
      <motion.nav
        ref={navRef}
        role="tablist"
        data-slot="segmented-control"
        aria-label={label}
        aria-labelledby={labelledBy}
        aria-disabled={disabled || undefined}
        className="relative flex h-full w-full items-center rounded-full"
        // Matches each item's own `touch-action: none` (see below) across the
        // whole pill, not just the pressed item's small hit box: dragging the
        // chip between items means the finger travels over its *neighbors*
        // too, and a fast real-world swipe can easily carry it past the
        // pill's edges altogether. Keeping the used touch-action uniform
        // (and maximally restrictive) over that entire area is what stops
        // some mobile engines from reconsidering the gesture as a native
        // scroll partway through and cancelling the drag.
        //
        // `userSelect: "none"` similarly covers the small gaps between items
        // (the nav's own padding/flex gutters) — each item already blocks
        // selection on itself via the `select-none` Tailwind class, but a
        // fast tap landing a few px off-target, right on the bare nav
        // background, wasn't otherwise covered by that per-item rule.
        style={{
          padding, touchAction: "none", userSelect: "none", WebkitUserSelect: "none",
          "--glass-segment-center": chipCenter,
          "--glass-segment-width": chipWidth,
          "--glass-segment-zoom": labelZoom,
          "--glass-item-width": itemWidth,
        } as MotionCssVars<{
          "--glass-segment-center": MotionValue<number>;
          "--glass-segment-width": MotionValue<number>;
          "--glass-segment-zoom": MotionValue<number>;
          "--glass-item-width": number;
        }>}
      >
        {items.map((item, index) => {
          const isActive = index === activeIndex;
          const unavailable = disabled || item.disabled;
          const content = typeof item.label === "string" || typeof item.label === "number"
            ? <span className="glass-segmented-label">{item.label}</span>
            : item.label;
          const commonProps = {
            "data-slot": "segmented-control-item",
            "data-state": isActive ? "active" : "inactive",
            "aria-disabled": unavailable || undefined,
            tabIndex: !unavailable && focusIndex === index ? 0 : -1,
            onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => {
              if (unavailable || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
              if (event.key === " " && item.href) {
                event.preventDefault();
                event.currentTarget.click();
                return;
              }
              const enabled = items.map((_, i) => i).filter(i => !items[i].disabled);
              const current = enabled.indexOf(index);
              const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
              let next: number;
              switch (event.key) {
                case "Home": next = 0; break;
                case "End": next = enabled.length - 1; break;
                case "ArrowRight": next = current + (rtl ? -1 : 1); break;
                case "ArrowLeft": next = current + (rtl ? 1 : -1); break;
                default: return;
              }
              event.preventDefault();
              const target = enabled[(next + enabled.length) % enabled.length];
              itemRefs.current[target]?.focus({ preventScroll: true });
              if (target !== activeIndex) switchToIndex(target);
            },
            ref: (node: HTMLElement | null) => {
              itemRefs.current[index] = node;
            },
            onPointerDown: unavailable ? undefined : handleChipPointerDown(index),
            // A long-press-and-hold is exactly how a touch drag starts, which
            // is indistinguishable (to the browser) from a long-press asking
            // for the native link/selection context menu. Swallowing
            // `contextmenu` stops that menu from popping up mid-drag — on
            // Android Chrome this is the actual mechanism that shows it; on
            // iOS Safari the callout below (a separate, non-event-based
            // mechanism) is what needs suppressing instead.
            onContextMenu: (event: { preventDefault: () => void }) => {
              event.preventDefault();
            },
            role: "tab" as const,
            "aria-selected": isActive,
            className:
              `site-hover-fill glass-segmented-item relative z-10 flex items-center justify-center rounded-full text-sm font-medium select-none [-webkit-tap-highlight-color:transparent] ${itemClassName}`.trim(),
            style: {
              width: itemWidth,
              height: itemHeight,
              "--glass-item-center": padding + (index + 0.5) * itemWidth,
              // `none`, not the Tailwind `touch-manipulation` default: a touch
              // landing on the active item can turn into a chip drag, and
              // once it does we want zero native gesture handling (including
              // vertical scroll) competing for it — same reasoning as the
              // `<nav>`'s `touch-action` above. The cost (you can't start a
              // page-scroll gesture with a finger that happens to land on
              // this small control) is the same trade-off every native
              // slider/segmented control makes.
              touchAction: "none",
              // iOS Safari's long-press "peek" preview + share-sheet callout
              // on `<a>` fires independently of any JS event, purely from
              // this CSS property — `preventDefault`-ing `contextmenu` above
              // has no effect on it, so it needs its own opt-out.
              WebkitTouchCallout: "none",
            } as CSSProperties,
          };

          const onSelect = (event: React.MouseEvent<HTMLElement>) => {
            if (unavailable || (event.detail && suppressClickRef.current)) {
              suppressClickRef.current = false;
              event.preventDefault();
              return;
            }
            if (index === activeIndexRef.current) {
              onValueChange(item.value);
            } else {
              switchToIndex(index);
            }
          };

          if (item.href) {
            return (
              <a
                key={item.value}
                {...item.itemProps}
                {...commonProps}
                href={unavailable ? undefined : item.href}
                // Suppress the browser's native HTML5 drag-and-drop of the
                // link itself (its own separate mechanism from our pointer
                // drag) so grabbing the chip never turns into dragging a URL.
                draggable={false}
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
                    return;
                  }
                  event.preventDefault();
                  onSelect(event);
                }}
              >
                {content}
              </a>
            );
          }

          return (
            <button
              key={item.value}
              {...item.itemProps}
              {...commonProps}
              type="button"
              disabled={unavailable}
              onClick={(event) => onSelect(event)}
            >
              {content}
            </button>
          );
        })}
      </motion.nav>
    </LiquidGlass>
  );
}
