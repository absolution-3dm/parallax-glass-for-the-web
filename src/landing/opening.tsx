"use client";

import { useEffect, useRef } from "react";
import { Button } from "../../registry/liquid-glass/button";
import { GlassMaterial } from "../../registry/liquid-glass/glass-root";
import { LiquidGlass } from "../../registry/liquid-glass/liquid-glass";
import { setGlassOffsetY } from "../../registry/liquid-glass/surface";
import { secondaryMaterial, tahoeWallpaper } from "../playground/data";
import { useHeroGlassSettings } from "../playground/hero-glass";
import { Link } from "../playground/router";

const depths = [-2, -1, 0, 1, 2];

function FloatingGlass() {
  const group = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = group.current!;
    const panes = Array.from(node.querySelectorAll<HTMLElement>(".plate"));
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false, animation = 0, time = 0, last = 0;
    let hover: number | undefined;
    const lift = panes.map(() => 0);
    function tick(now: number) {
      const interval = hover === undefined && !lift.some(v => v > 0.05) ? 1000 / 30 : 0;
      if (!last || now - last >= interval - 0.5) {
        time += last ? Math.min(now - last, 1000 / 30) : 0;
        last = now;
        panes.forEach((pane, i) => {
          const distance = hover === undefined ? Infinity : hover - depths[i];
          const target = 26 * Math.exp(-distance * distance * 0.65);
          lift[i] += (target - lift[i]) * 0.18;
          setGlassOffsetY(pane, 5 * Math.sin(time * Math.PI / 2800 - i * 0.9) - lift[i]);
        });
      }
      animation = requestAnimationFrame(tick);
    }
    function sync() {
      cancelAnimationFrame(animation);
      last = 0;
      if (reduced.matches) panes.forEach(pane => setGlassOffsetY(pane, 0));
      else if (visible && !document.hidden) animation = requestAnimationFrame(tick);
    }
    function follow(event: PointerEvent) {
      if (event.pointerType === "touch" || reduced.matches) return;
      const box = node.getBoundingClientRect();
      hover = (0.5 - (event.clientX - box.left) / box.width) * 6;
    }
    function release() { hover = undefined; }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(node);
    node.addEventListener("pointermove", follow);
    node.addEventListener("pointerleave", release);
    reduced.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      cancelAnimationFrame(animation);
      observer.disconnect();
      node.removeEventListener("pointermove", follow);
      node.removeEventListener("pointerleave", release);
      reduced.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  return (
    <div className="plates" ref={group} aria-hidden>
      {depths.map(depth => (
        <LiquidGlass
          key={depth}
          className="plate"
          material={{ preset: "navigation", tint: 0.15 }}
          width="var(--pane)" height="var(--pane)" borderRadius={64}
          pointerAttraction={false}
          style={{
            position: "absolute",
            left: `calc(50% - var(--pane) * ${0.5 + depth * 0.2})`,
            top: `calc(50% - var(--pane) * ${0.5 - depth * 0.158})`,
            transform: "perspective(2200px) rotateX(-22deg) rotateY(-28deg)",
          }}
        />
      ))}
    </div>
  );
}

export function Opening() {
  const settings = useHeroGlassSettings();
  return (
    <section id="menu" className="opening" aria-labelledby="landing-title">
      <div inert className="artwork">
        <div className="wallpaper" aria-hidden="true">
          <img alt="" src={tahoeWallpaper} decoding="async" fetchPriority="high" />
        </div>
      </div>
      <GlassMaterial settings={settings}>
        <div className="opening-grid">
          <div className="intro">
            <h1 id="landing-title">Liquid Glass for the Web</h1>
            <p>Build glass buttons, menus and navigation with open-source React components. Tune the refraction and lighting, then copy the JSX.</p>
            <div className="intro-actions">
              <Button asChild variant="primary" size="lg">
                <Link to="/installation">Install</Link>
              </Button>
              <Button asChild size="lg" material={secondaryMaterial}>
                <Link to="/customize">Customize</Link>
              </Button>
            </div>
          </div>
          <FloatingGlass />
        </div>
      </GlassMaterial>
    </section>
  );
}
