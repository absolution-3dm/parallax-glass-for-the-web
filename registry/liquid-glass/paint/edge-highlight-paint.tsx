"use client";

import { useLayoutEffect, useRef } from "react";
import {
  buildEdgeHighlightPaths,
  buildInnerShadePaths,
  edgeBandOpacities,
  edgeHighlightRecipe,
  glassLightDirection,
  innerBandOpacities,
} from "./edge-highlight";

/** One resize observer maintains all normal-based lighting on this shell. */
export function GlassLightingPaint() {
  const paintRef = useRef<HTMLSpanElement>(null);
  const refreshRef = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    const paint = paintRef.current;
    if (!paint) return;
    const shade = paint.querySelector<SVGSVGElement>(".glass-kit-inner-light")!;
    const shadePaths = shade.querySelectorAll("path");
    const rim = paint.querySelector<SVGSVGElement>(".glass-kit-edge-light")!;
    const rimPaths = rim.querySelectorAll("path");
    const fills = Array.from(paint.parentElement!.querySelectorAll<SVGSVGElement>("svg[data-glass-fill]"),
      fill => ({ fill, cuts: fill.querySelectorAll("mask path") }));
    let previous = "";
    const update = (width: number, height: number) => {
      if (!width || !height) return;
      const style = getComputedStyle(paint);
      const cssRadius = style.borderTopLeftRadius;
      const configuredAngle = parseFloat(style.getPropertyValue("--glass-kit-light-degrees"));
      const degrees = Number.isFinite(configuredAngle) ? configuredAngle : edgeHighlightRecipe.angle;
      const radius = parseFloat(cssRadius) * (cssRadius.endsWith("%") ? Math.min(width, height) / 100 : 1);
      // A transparent pressed chip uses just the highlight paths.
      const drawShade = getComputedStyle(shade.parentElement!).display !== "none";
      const key = `${width}:${height}:${radius}:${degrees}:${drawShade}`;
      if (key === previous) return;
      previous = key;
      const light = glassLightDirection(degrees);
      paint.style.setProperty("--glass-kit-light-angle", `${light.cssAngle}deg`);
      paint.style.setProperty("--glass-kit-light-x", String(light.x));
      paint.style.setProperty("--glass-kit-light-y", String(light.y));
      const edges = buildEdgeHighlightPaths(width, height, radius, degrees);
      const viewBox = `0 0 ${width} ${height}`;
      if (drawShade) {
        shade.setAttribute("viewBox", viewBox);
        buildInnerShadePaths(width, height, radius, degrees)
          .forEach((d, index) => shadePaths[index].setAttribute("d", d));
      }
      const paths = [...edges.top, ...edges.bottom];
      fills.forEach(({ fill, cuts }) => {
        fill.setAttribute("viewBox", viewBox);
        paths.forEach((d, index) => cuts[index].setAttribute("d", d));
      });
      rim.setAttribute("viewBox", viewBox);
      paths.forEach((d, index) => rimPaths[index].setAttribute("d", d));
    };
    // ResizeObserver delivers the first fractional size before paint. Reading
    // rounded client dimensions here would force layout between shells and
    // build the same masks twice. Hidden WebGL paint needs no paths.
    let width = 0, height = 0;
    const refresh = () => update(width, height);
    refreshRef.current = refresh;
    const observer = new ResizeObserver(entries => {
      ({ width, height } = entries[0].contentRect);
      refresh();
    });
    observer.observe(paint);
    window.addEventListener("glass-lighting-change", refresh);
    return () => {
      observer.disconnect();
      refreshRef.current = null;
      window.removeEventListener("glass-lighting-change", refresh);
    };
  }, []);

  // A corner-radius or light-angle edit can leave the layout size unchanged.
  // Keep the masks mounted and reuse the observer's fractional dimensions.
  useLayoutEffect(() => {
    refreshRef.current?.();
  });

  return (
    <span ref={paintRef} className="glass-kit-lighting">
      <span className="glass-kit-shade">
        <svg className="glass-kit-inner-light" width="100%" height="100%" aria-hidden focusable="false">
          {innerBandOpacities.map((opacity, index) => <path key={index} opacity={opacity} />)}
        </svg>
      </span>
      <span className="glass-kit-glow-top" />
      <span className="glass-kit-glow-bottom" />
      <span className="glass-kit-edges">
        <svg className="glass-kit-edge-light" width="100%" height="100%" aria-hidden focusable="false">
          {(["top", "bottom"] as const).flatMap(side => edgeBandOpacities.map((opacity, index) => (
            <path key={`${side}-${index}`} className={`glass-kit-edge-light--${side}`} opacity={opacity} />
          )))}
        </svg>
      </span>
    </span>
  );
}
