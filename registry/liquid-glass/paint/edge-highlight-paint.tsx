"use client";

import { memo, useId, useLayoutEffect, useRef } from "react";
import {
  buildEdgeHighlightPaths,
  buildInnerShadePaths,
  edgeBandOpacities,
  edgeHighlightRecipe,
  glassLightDirection,
  innerBandOpacities, outlinePath,
} from "./edge-highlight";
import { shadowBands } from "./studio-fallback";

// WebGL subtracts the shadow from each channel. For an opaque backdrop,
// color-burn with gray (1-a), followed by black of opacity a, gives
// max(0, (channel-a)/(1-a)) * (1-a). Both use the same contour strokes.
export const GlassShadow = memo(function GlassShadow({ x, y, spread, strength }: {
  x: number; y: number; spread: number; strength: number;
}) {
  const id = "glass-shadow-" + useId().replace(/:/g, "");
  const bands = shadowBands(spread, strength);
  const outside = `url(#${id}-outside)`;
  const offset = `translate(${x} ${-y})`;
  const props = { className: "glass-studio-shadow", width: "100%", height: "100%",
    "aria-hidden": true, focusable: false, fill: "none", strokeLinejoin: "round" } as const;

  // Blend on the SVG root. WebKit isolates internal SVG groups.
  return <>
    <svg {...props} style={{ mixBlendMode: "color-burn" }}>
      <defs>
        <path data-outline="" id={id} />
        <clipPath id={id + "-outside"}><path data-outside="" clipRule="evenodd" /></clipPath>
        <g id={id + "-bands"} stroke="black">
          {bands.map((band, i) => <use key={i} href={"#" + id} strokeWidth={band.width} strokeOpacity={band.opacity} />)}
        </g>
      </defs>
      {bands.length > 0 && <g className="glass-studio-shadow-burn" clipPath={outside}>
        <g transform={offset}>
          <use href={"#" + id} stroke="white" strokeWidth={10 * spread + 2} />
          <use href={"#" + id + "-bands"} />
        </g>
      </g>}
    </svg>
    {bands.length > 0 && <svg {...props}>
      <g clipPath={outside}>
        <use href={"#" + id + "-bands"} transform={offset} />
      </g>
    </svg>}
  </>;
});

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
      const read = (name: string) => {
        const value = parseFloat(style.getPropertyValue(name));
        return Number.isFinite(value) ? value : undefined;
      };
      const profile = {
        cubic: read("--glass-corner-power") === 3,
        width: read("--glass-rim-width"),
        convergence: read("--glass-rim-convergence"),
        opposite: read("--glass-rim-opposite"),
        shadeDepth: read("--glass-shade-depth"),
        darkRange: read("--glass-dark-range"),
        darkFade: read("--glass-dark-fade"),
        darkLighting: read("--glass-dark-lighting"),
      };
      const key = [width, height, radius, degrees, drawShade, ...Object.values(profile)].join(":");
      if (key === previous) return;
      previous = key;
      const shadow = studio?.querySelector<SVGSVGElement>(":scope > .glass-studio-shadow");
      if (shadow) {
        const d = outlinePath(width, height, radius, profile.cubic);
        shadow.querySelector("[data-outline]")!.setAttribute("d", d);
        // The controls allow a 100px spread and a 20px offset.
        shadow.querySelector("[data-outside]")!.setAttribute("d",
          `M-530 -530 H${width + 530} V${height + 530} H-530 Z ${d}`);
      }
      const light = glassLightDirection(degrees);
      paint.style.setProperty("--glass-kit-light-angle", `${light.cssAngle}deg`);
      paint.style.setProperty("--glass-kit-light-x", String(light.x));
      paint.style.setProperty("--glass-kit-light-y", String(light.y));
      const edges = buildEdgeHighlightPaths(width, height, radius, degrees, profile);
      const viewBox = `0 0 ${width} ${height}`;
      if (drawShade) {
        shade.setAttribute("viewBox", viewBox);
        buildInnerShadePaths(width, height, radius, degrees, profile)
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
    // An unfiltered pressed chip may live inside another Studio lens.
    const owner = paint.closest<HTMLElement>(".glass-surface, .glass-shell__paint");
    const studio = owner?.hasAttribute("data-glass-studio") ? owner : null;
    const sampler = studio?.classList.contains("glass-shell__paint") ? studio.parentElement : studio;
    const syncDensity = () => sampler?.style.setProperty("--glass-pixel-ratio",
      String(Math.min(2, window.devicePixelRatio || 1)));
    if (studio) {
      syncDensity();
      window.addEventListener("resize", syncDensity);
    }
    refreshRef.current = refresh;
    const observer = new ResizeObserver(entries => {
      ({ width, height } = entries[0].contentRect);
      refresh();
    });
    observer.observe(paint);
    window.addEventListener("glass-lighting-change", refresh);
    return () => {
      observer.disconnect();
      if (studio) {
        window.removeEventListener("resize", syncDensity);
        sampler?.style.removeProperty("--glass-pixel-ratio");
      }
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
