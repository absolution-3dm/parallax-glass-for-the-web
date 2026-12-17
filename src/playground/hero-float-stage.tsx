"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  cancelFrame,
  frame,
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  type MotionStyle,
  type MotionValue,
} from "motion/react";
import { observeNearViewport } from "../../registry/liquid-glass/viewport-visibility";
import { LiquidGlass } from "../../registry/liquid-glass/liquid-glass";
import { setGlassOffsetY } from "../../registry/liquid-glass/surface";

const heroStackMaterial = { preset: "navigation" as const, blur: 6, tint: 0.15 };

/** Staggered hero capsule stack — front-left to back-right. */
const HERO_CAPSULE_COUNT = 5;
// The front pane is the final stage. Each pane behind it contributes a
// complete optical image, including its rim, shadow and reflection.
export const heroLayers = Array.from({ length: HERO_CAPSULE_COUNT - 1 }, (_, index) => ({
  id: `pane-${index + 1}`,
}));

/** Axonometric resting pose — negative X tilts as if looking down from above. */
const HERO_AXON_ROTATE_X = -22;
const HERO_AXON_ROTATE_Y = -28;
const HERO_PERSPECTIVE = 2200;
const faceStyle = {
  transform: `perspective(${HERO_PERSPECTIVE}px) rotateX(${HERO_AXON_ROTATE_X}deg) rotateY(${HERO_AXON_ROTATE_Y}deg)`,
};

/** Idle float: small vertical wave, staggered across the stack. */
const HERO_FLOAT_AMPLITUDE_PX = 5;
const HERO_FLOAT_PERIOD_SEC = 5.6;
const HERO_FLOAT_PHASE_STEP = 0.9;
// A 5px, 5.6s sine moves at most 0.187px per step. Pointer springs
// still run at display rate, independently of the idle wave.
const HERO_FRAME_MS = 1000 / 30;
const SCROLL_SETTLE_MS = 120;

/** Lift neighboring panes together so their bevels stay apart during a hover. */
const HERO_PULL_DISTANCE_RATIO = 0.09;
const HERO_PULL_SIGMA_RATIO = 0.9;
/** Extra hit padding around the panel cluster (relative to cluster size). */
const HERO_PULL_HIT_PAD_X = 0.35;
const HERO_PULL_HIT_PAD_Y = 0.22;

/** Panel aspect used when fitting the stack into the orbit stage. */
const HERO_PANEL_RADIUS_RATIO = 0.25;

/**
 * Pick panel metrics so the axonometric stack fills most of the stage.
 * Sizes step by 8px to keep the panel geometry stable while resizing.
 */
function resolveHeroPanelMetrics(stageWidth: number, stageHeight: number) {
  const safeW = Math.max(0, stageWidth);
  const safeH = Math.max(0, stageHeight);
  // Fill most of the stage; leave a little room for the projected Z-stack margins.
  const sizeByStage = Math.min(safeW * 0.56, safeH * 0.56);
  const size = Math.round(Math.min(320, Math.max(96, sizeByStage)) / 8) * 8;
  const radius = size * HERO_PANEL_RADIUS_RATIO;
  const depthStep = Math.round(size * 0.42);
  return { width: size, height: size, radius, depthStep };
}

const HERO_PANEL_FALLBACK = resolveHeroPanelMetrics(560, 640);

/**
 * Project the depth of each pane. The face itself owns the rotation
 * so both CSS paint and the shader see the same local perspective.
 */
function projectAxonZ(z: number, rotateXDeg: number, rotateYDeg: number) {
  const alpha = (rotateXDeg * Math.PI) / 180;
  const beta = (rotateYDeg * Math.PI) / 180;
  const scale = HERO_PERSPECTIVE / (HERO_PERSPECTIVE - z * Math.cos(beta) * Math.cos(alpha));
  return {
    x: scale * z * Math.sin(beta),
    y: -scale * z * Math.cos(beta) * Math.sin(alpha),
    scale,
  };
}

/** Soft X-proximity (0..1) from pointer to a panel's resting screen X. */
function heroPullProximity(pointerX: number, restX: number, sigma: number) {
  if (sigma <= 0) return 0;
  const t = (pointerX - restX) / sigma;
  return Math.exp(-0.5 * t * t);
}

function HeroStackPanel({
  index,
  width,
  height,
  radius,
  depthStep,
  pullPointerX,
  floatClock,
}: {
  index: number;
  width: number;
  height: number;
  radius: number;
  depthStep: number;
  pullPointerX: MotionValue<number | null>;
  floatClock: MotionValue<number>;
}) {
  // Center the Z stack on 0 so the projected stack stays visually centered.
  const z = ((HERO_CAPSULE_COUNT - 1) / 2 - index) * depthStep;
  const rest = projectAxonZ(z, HERO_AXON_ROTATE_X, HERO_AXON_ROTATE_Y);
  // Spacing between neighboring rest X positions ≈ |sin(β)| * depthStep.
  const sigma = Math.max(
    28,
    Math.abs(projectAxonZ(depthStep, HERO_AXON_ROTATE_X, HERO_AXON_ROTATE_Y).x) *
      HERO_PULL_SIGMA_RATIO,
  );
  const pullDistance = height * HERO_PULL_DISTANCE_RATIO;
  // Keep stacking order fixed — pulling must not reshuffle paint order.
  const zIndex = HERO_CAPSULE_COUNT - index;
  const floatPhase = index * HERO_FLOAT_PHASE_STEP;

  const pull = useSpring(0, { stiffness: 280, damping: 28, mass: 0.55, restDelta: 0.004, restSpeed: 0.08 });

  useEffect(() => {
    const syncPull = (px: number | null) => {
      // An offscreen spring would keep redrawing both canvases during scroll.
      if (px === null) pull.jump(0);
      else pull.set(heroPullProximity(px, rest.x, sigma));
    };
    syncPull(pullPointerX.get());
    return pullPointerX.on("change", syncPull);
  }, [pullPointerX, pull, rest.x, sigma]);

  const y = useTransform([pull, floatClock], ([p, t]) => {
    const wave =
      Math.sin((Number(t) / HERO_FLOAT_PERIOD_SEC) * Math.PI * 2 + floatPhase) *
      HERO_FLOAT_AMPLITUDE_PX;
    return rest.y + wave - Number(p) * pullDistance;
  });

  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const shell = panel.current?.querySelector<HTMLElement>(".hero-orbit__capsule-glass");
    if (!shell) return;
    setGlassOffsetY(shell, y.get());
    return y.on("change", next => setGlassOffsetY(shell, next));
  }, [y]);

  return (
    <motion.div
      ref={panel}
      className="hero-orbit__capsule"
      style={{
        width: width * rest.scale,
        height: height * rest.scale,
        left: (1 - rest.scale) * width / 2,
        top: (1 - rest.scale) * height / 2,
        zIndex,
        x: rest.x,
        // Initial position for server rendering, before the listener binds.
        "--glass-offset-y": rest.y + Math.sin(floatPhase) * HERO_FLOAT_AMPLITUDE_PX,
      } as MotionStyle}
    >
      <LiquidGlass
        width="100%"
        height="100%"
        borderRadius={radius * rest.scale}
        style={faceStyle}
        layer={heroLayers[zIndex - 1]?.id}
        material={heroStackMaterial}
        pointerHighlight={false}
        pointerAttraction={false}
        className="hero-orbit__capsule-glass"
      />
    </motion.div>
  );
}

export function HeroFloatStage() {
  const stageRef = useRef<HTMLDivElement>(null);
  const clusterRef = useRef<HTMLDivElement>(null);
  const [metrics, setMetrics] = useState(HERO_PANEL_FALLBACK);
  const motionPaused = useRef(true);

  // A normal pointer exit springs back. Hidden panes reset immediately.
  const pullPointerX = useMotionValue<number | null>(null);
  const floatClock = useMotionValue(0);

  useEffect(() => {
    const cluster = clusterRef.current;
    if (!cluster) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    let scrollTimer = 0;
    let next = 0;
    // Motion timestamps include time spent in earlier callbacks. Schedule
    // against the display clock so that work cannot shift every other tick.
    const displayTime = () => Number(document.timeline.currentTime ?? performance.now());
    function tick() {
      const timestamp = displayTime();
      if (timestamp + 1 < next) return;
      floatClock.set(floatClock.get() + HERO_FRAME_MS / 1000);
      // Keep a stable cadence on high-refresh displays without catching up
      // missed frames after a stall.
      next += HERO_FRAME_MS;
      if (next <= timestamp) next = timestamp + HERO_FRAME_MS;
    }
    function sync() {
      const paused = !visible || document.hidden || reduced.matches || scrollTimer !== 0;
      motionPaused.current = paused;
      if (paused) {
        cancelFrame(tick);
        pullPointerX.set(null);
        if (reduced.matches) floatClock.set(0);
      } else {
        next = displayTime() + HERO_FRAME_MS;
        frame.update(tick, true);
      }
    }
    function pauseForScroll() {
      // Keep the hero texture stable while the navigation scrolls over it.
      // Retain the last wave phase, including when scrolling back into view.
      const started = !scrollTimer;
      window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(() => {
        scrollTimer = 0;
        sync();
      }, SCROLL_SETTLE_MS);
      if (started) sync();
    }
    const stop = observeNearViewport(cluster, near => {
      visible = near;
      sync();
    }, "100px 0px"); // Projected panes extend above and below the cluster.
    window.addEventListener("scroll", pauseForScroll, { passive: true });
    document.addEventListener("visibilitychange", sync);
    reduced.addEventListener("change", sync);
    return () => {
      stop();
      window.clearTimeout(scrollTimer);
      window.removeEventListener("scroll", pauseForScroll);
      cancelFrame(tick);
      document.removeEventListener("visibilitychange", sync);
      reduced.removeEventListener("change", sync);
    };
  }, [pullPointerX, floatClock]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === "undefined") return;

    const sync = () => {
      const rect = stage.getBoundingClientRect();
      const next = resolveHeroPanelMetrics(rect.width, rect.height);
      setMetrics((prev) =>
        prev.width === next.width &&
        prev.height === next.height &&
        prev.radius === next.radius &&
        prev.depthStep === next.depthStep
          ? prev
          : next,
      );
    };

    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    const cluster = clusterRef.current;
    if (!stage || !cluster) return;

    // Measure only on the first pointer move after a scroll or resize.
    let clusterCenterX = 0;
    let hitLeft = 0;
    let hitRight = 0;
    let hitTop = 0;
    let hitBottom = 0;
    let hasHitBounds = false;

    const invalidateBounds = () => {
      hasHitBounds = false;
    };
    const syncClusterBounds = () => {
      const rect = cluster.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const padX = rect.width * HERO_PULL_HIT_PAD_X;
      const padY = rect.height * HERO_PULL_HIT_PAD_Y;
      clusterCenterX = rect.left + rect.width / 2;
      hitLeft = rect.left - padX;
      hitRight = rect.right + padX;
      hitTop = rect.top - padY;
      hitBottom = rect.bottom + padY;
      hasHitBounds = true;
    };

    const clearPull = () => {
      if (!motionPaused.current) pullPointerX.set(10_000);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (motionPaused.current || event.pointerType === "touch") return;
      if (!hasHitBounds) syncClusterBounds();
      if (!hasHitBounds) return;

      // Limit peel to a band around the glass stack — not the full hero column.
      if (
        event.clientX < hitLeft ||
        event.clientX > hitRight ||
        event.clientY < hitTop ||
        event.clientY > hitBottom
      ) {
        clearPull();
        return;
      }

      pullPointerX.set(event.clientX - clusterCenterX);
    };

    window.addEventListener("scroll", invalidateBounds, { passive: true });
    window.addEventListener("resize", invalidateBounds);
    const resizeObserver =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(invalidateBounds) : null;
    resizeObserver?.observe(stage);
    resizeObserver?.observe(cluster);
    // Listen on the orbit stage (not `.hero`) so copy/CTA areas never drive pull.
    stage.addEventListener("pointermove", onPointerMove);
    stage.addEventListener("pointerleave", clearPull);
    return () => {
      window.removeEventListener("scroll", invalidateBounds);
      window.removeEventListener("resize", invalidateBounds);
      resizeObserver?.disconnect();
      stage.removeEventListener("pointermove", onPointerMove);
      stage.removeEventListener("pointerleave", clearPull);
    };
  }, [pullPointerX]);

  const { width, height, radius, depthStep } = metrics;

  return (
    <div className="hero-orbit__root" ref={stageRef} aria-label="Parallax Glass panel stack">
      <div className="hero-orbit__stage">
        <div className="hero-orbit__cluster" ref={clusterRef} style={{ width, height }}>
          {Array.from({ length: HERO_CAPSULE_COUNT }, (_, index) => (
            <HeroStackPanel
              key={index}
              index={HERO_CAPSULE_COUNT - 1 - index}
              width={width}
              height={height}
              radius={radius}
              depthStep={depthStep}
              pullPointerX={pullPointerX}
              floatClock={floatClock}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
