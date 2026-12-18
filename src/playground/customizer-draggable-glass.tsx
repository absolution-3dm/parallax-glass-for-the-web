"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { LiquidGlass } from "../../registry/liquid-glass/liquid-glass";
import { LiquidGlassStage } from "../../registry/liquid-glass/liquid-glass-stage";
import type { PreviewSettings } from "../customizer-params";
import { tahoeWallpaper } from "./data";
import { useGlassSupport } from "./glass-support";
import { useHeroGlassSettings } from "./hero-glass";
import { panelSettings, popupSettings } from "./popup-glass";

type Point = { x: number; y: number };

export function CustomizerDraggableGlass({
  borderRadius,
  material,
  materialMode,
  settings,
  pointerHighlight,
  renderer,
  toolbar,
  backgroundImage,
  panel,
  popover,
  children,
  onRendererChange,
}: PreviewSettings & {
  toolbar: ReactNode;
  backgroundImage: string;
  panel: ReactNode;
  popover: HTMLElement | null;
  children: ReactNode;
  onRendererChange: (mode: "css" | "webgl") => void;
}) {
  const previewRef = useRef<HTMLDivElement>(null);
  const support = useGlassSupport(onRendererChange);
  const toolbarSettings = useHeroGlassSettings();
  const glassRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ pointerId: number; start: Point } | null>(null);
  const offset = useRef<Point>({ x: 0, y: 0 });
  const limits = useRef<Point>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragEnabled, setDragEnabled] = useState(true);

  // Keep the glass inside the preview when the viewport changes. The stage
  // observes these position changes directly, including during a drag.
  function move(x: number, y: number) {
    const glass = glassRef.current;
    if (!glass) return;
    const { x: maxX, y: maxY } = limits.current;
    offset.current.x = Math.max(-maxX, Math.min(maxX, x));
    offset.current.y = Math.max(-maxY, Math.min(maxY, y));
    glass.style.left = `${maxX + offset.current.x}px`;
    glass.style.top = `${maxY + offset.current.y}px`;
    glass.dataset.positioned = "true";
  }

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setDragEnabled(!media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useLayoutEffect(() => {
    const preview = previewRef.current;
    const glass = glassRef.current;
    if (!preview || !glass || typeof ResizeObserver === "undefined") return;

    const sync = () => {
      limits.current = {
        x: Math.max(0, (preview.clientWidth - glass.offsetWidth) / 2),
        y: Math.max(0, (preview.clientHeight - glass.offsetHeight) / 2),
      };
      move(offset.current.x, offset.current.y);
    };

    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(preview);
    observer.observe(glass);
    return () => observer.disconnect();
  }, [renderer]);

  const lens = (
    <div
      ref={glassRef}
      className={[
        "customizer-preview__glass-wrap",
        isDragging ? "customizer-preview__glass-wrap--dragging" : "",
        dragEnabled ? "" : "customizer-preview__glass-wrap--static",
      ].join(" ")}
      style={{ borderRadius }}
      onPointerDown={(event) => {
        if (!dragEnabled || !event.isPrimary || event.button !== 0) return;
        event.preventDefault();
        dragRef.current = {
          pointerId: event.pointerId,
          start: { x: event.clientX - offset.current.x, y: event.clientY - offset.current.y },
        };
        setIsDragging(true);
        // Let the shell keep receiving pointer feedback while dragging.
        const target = event.target instanceof Element ? event.target : event.currentTarget;
        target.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const drag = dragRef.current;
        if (drag?.pointerId !== event.pointerId) return;
        move(event.clientX - drag.start.x, event.clientY - drag.start.y);
      }}
      onLostPointerCapture={(event) => {
        if (dragRef.current?.pointerId !== event.pointerId) return;
        dragRef.current = null;
        setIsDragging(false);
      }}
      aria-label="Draggable glass preview"
    >
      <LiquidGlass
        layer="preview"
        fallbackSettings={settings}
        renderer={renderer}
        width="100%"
        height="100%"
        borderRadius={borderRadius}
        material={material}
        materialMode={materialMode}
        pointerHighlight={pointerHighlight}
        className="customizer-preview__glass"
      />
    </div>
  );

  return (
    <div className="customizer-preview" ref={previewRef}>
      {/* A CSS lens inside an HTML-in-Canvas drawable loses backdrop filtering.
          Switch the entire stage so the browser can sample the wallpaper. */}
      <LiquidGlassStage
        {...support}
        renderer={renderer}
        layers={[
          { id: "preview", settings },
          { id: "toolbar", settings: toolbarSettings, foreground: <>{renderer !== "css" && lens}{toolbar}</> },
          { id: "panel", settings: panelSettings, foreground: panel },
        ]}
        popover={popover}
        settings={popupSettings}
        style={{ width: "100%", height: "100%" }}
        backdrop={
          <>
            <img
              className="customizer-preview__scene"
              crossOrigin="anonymous"
              src={backgroundImage || tahoeWallpaper}
              alt=""
              draggable={false}
              decoding="async"
            />
            {/* A CSS-only lens needs the wallpaper in its own backdrop root. */}
            {renderer === "css" && lens}
          </>
        }
      >
        {children}
      </LiquidGlassStage>
    </div>
  );
}
