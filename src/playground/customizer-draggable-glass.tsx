"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { LiquidGlass } from "../../registry/liquid-glass/liquid-glass";
import { LiquidGlassStage } from "../../registry/liquid-glass/liquid-glass-stage";
import type { PreviewSettings } from "../customizer-params";
import { vercelImageSrcSet, vercelImageUrl } from "../lib/vercel-image";
import { useGlassFallback } from "./glass-support";

type CustomizerDraggableGlassProps = PreviewSettings & {
  activeRenderer: "webgl" | "css";
  onRendererChange: (renderer: "webgl" | "css") => void;
};

type Point = { x: number; y: number };

const PREVIEW_SCENE = "/images/Carousel Background/02-chroma.png";

export function CustomizerDraggableGlass({
  borderRadius,
  material,
  materialMode,
  settings,
  pointerHighlight,
  renderer,
  activeRenderer,
  onRendererChange,
}: CustomizerDraggableGlassProps) {
  const previewRef = useRef<HTMLDivElement>(null);
  const onFallback = useGlassFallback();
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
  }, []);

  return (
    <div className="customizer-preview" ref={previewRef}>
      <LiquidGlassStage
        renderer={renderer}
        settings={settings}
        onRendererChange={onRendererChange}
        onRendererFallback={onFallback}
        style={{ width: "100%", height: "100%" }}
        backdrop={
          <img
            className="customizer-preview__scene"
            src={vercelImageUrl(PREVIEW_SCENE, 1280)}
            srcSet={vercelImageSrcSet(PREVIEW_SCENE)}
            sizes="(max-width: 900px) 100vw, 60vw"
            alt=""
            draggable={false}
            decoding="async"
          />
        }
      >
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
            width="100%"
            height="100%"
            borderRadius={borderRadius}
            material={material}
            materialMode={materialMode}
            pointerHighlight={pointerHighlight}
            className="customizer-preview__glass"
          />
        </div>
      </LiquidGlassStage>
      <p
        className={`customizer-preview__hint${isDragging ? " customizer-preview__hint--hidden" : ""}`}
        role="status"
      >
        {activeRenderer === "webgl" ? "WebGL 2" : "CSS"}
        {dragEnabled ? " · Drag to move" : ""}
      </p>
    </div>
  );
}
