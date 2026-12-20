"use client";

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowUp, CodeXml, GripHorizontal, Moon, PanelsTopLeft, SlidersHorizontal, Sun, X } from "lucide-react";
import type { GlassRootProps } from "../../registry/liquid-glass/glass-root";
import { LiquidGlass } from "../../registry/liquid-glass/liquid-glass";
import { ViewportGallery } from "./viewport-gallery";
import "./page-glass.css";

type Quality = NonNullable<GlassRootProps["quality"]>;
type Options = { quality: Quality; setQuality: (value: Quality) => void; showCode: () => void; portalOnly?: boolean };
const works = ["Lucent", "Tahoe", "Orbit", "Stripes"];

export function PageGlass({ quality, setQuality, showCode, portalOnly = false }: Options) {
  const page = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [open, setOpen] = useState(false);
  const [light, setLight] = useState(false);
  const mode = light ? "light" : "dark";
  const [scene, setScene] = useState(0);
  const [index, setIndex] = useState(0);
  const [status, setStatus] = useState("CSS");

  useEffect(() => {
    const host = page.current!;
    const root = host.closest<HTMLElement>("[data-glass-root]");
    const read = () => {
      const { glassRenderer, glassPlanes } = host.closest<HTMLElement>('[data-glass-layout="viewport"]')?.dataset ?? {};
      setStatus(glassRenderer === "webgl" && glassPlanes ?
        "WebGL 2 · " + glassPlanes + (glassPlanes === "1" ? " layer" : " layers") : "CSS");
    };
    const observer = new MutationObserver(read);
    const options = { attributes: true, attributeFilter: ["data-glass-renderer", "data-glass-planes"] };
    observer.observe(host, options);
    if (root) observer.observe(root, options);
    read();
    const viewing = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.intersectionRatio >= .5) setIndex(chapters.indexOf(entry.target));
    }, { threshold: .5 });
    const chapters = Array.from(host.querySelectorAll(".av-chapter"));
    chapters.forEach(node => viewing.observe(node));
    return () => { observer.disconnect(); viewing.disconnect(); };
  }, [scene]);

  function dismiss() {
    setOpen(false);
    // Wait for the in-page trigger to become visible again.
    requestAnimationFrame(() => {
      if (!panel.current) trigger.current?.focus({ preventScroll: true });
    });
  }
  function place(x: number, y: number) {
    const node = panel.current!;
    node.style.left = Math.max(8, Math.min(x, window.innerWidth - node.offsetWidth - 8)) + "px";
    node.style.top = Math.max(8, Math.min(y, window.innerHeight - node.offsetHeight - 8)) + "px";
  }
  useLayoutEffect(() => {
    if (!open) return;
    const node = panel.current!;
    const origin = trigger.current!.getBoundingClientRect();
    place(origin.right - node.offsetWidth + 10, origin.bottom + 22);
    node.focus({ preventScroll: true });
    const resize = () => place(node.offsetLeft, node.offsetTop);
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") dismiss(); };
    const outside = (event: globalThis.PointerEvent) => {
      if (!event.composedPath().includes(node) && !event.composedPath().includes(trigger.current!)) setOpen(false);
    };
    window.addEventListener("resize", resize);
    document.addEventListener("keydown", escape);
    document.addEventListener("pointerdown", outside, true);
    return () => {
      drag.current = null;
      window.removeEventListener("resize", resize);
      document.removeEventListener("keydown", escape);
      document.removeEventListener("pointerdown", outside, true);
    };
  }, [open]);

  function grab(event: PointerEvent<HTMLElement>) {
    if (event.button !== 0) return;
    const node = panel.current!;
    drag.current = { x: event.clientX - node.offsetLeft, y: event.clientY - node.offsetTop };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function jump(delta: number) {
    const target = (index + delta + works.length) % works.length;
    page.current?.querySelectorAll(".av-chapter")[target].scrollIntoView({
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }

  return (
    <div className="av-document" ref={page}>
      {!portalOnly && <header className="av-header">
        <LiquidGlass className="av-bar" width="100%" height="100%" borderRadius={36} materialMode={mode}>
          <a className="ag-brand" aria-label="Parallax Glass" href="/"><i aria-hidden /><span>Parallax Glass</span></a>
          <nav aria-label="Demo layout">
            <a href="#layers">Layers</a>
            <a href="#scroll">Scroll</a>
            <a href="#page" aria-current="page">Page</a>
            <a href="#depth">Depth</a>
          </nav>
          <div className="av-track">
            <LiquidGlass className="av-nested" width="100%" height="100%" borderRadius={24} materialMode={mode}>
              <button ref={trigger} aria-label="Open portal" aria-haspopup="dialog" aria-expanded={open}
                onClick={() => setOpen(!open)}><SlidersHorizontal size={17} /><span>Portal</span></button>
            </LiquidGlass>
          </div>
        </LiquidGlass>
      </header>}
      <ViewportGallery scene={scene}>
        {portalOnly && <div className="av-launch">
          <a href="#page">Show bars</a>
          <button aria-label="View code" title="View code" onClick={showCode}><CodeXml size={18} /></button>
          <button ref={trigger} aria-label="Open portal" aria-haspopup="dialog" aria-expanded={open}
            onClick={() => setOpen(true)}><SlidersHorizontal size={17} />Open portal</button>
        </div>}
      </ViewportGallery>
      {!portalOnly && <footer className="av-footer">
        <LiquidGlass className="av-dock" width="100%" height={56} borderRadius={28} materialMode={mode}>
          <button onClick={() => jump(-1)} aria-label="Previous artwork"><ArrowUp /></button>
          <span className="av-count">0{index + 1} / 04</span>
          <button onClick={() => jump(1)} aria-label="Next artwork"><ArrowDown /></button>
          <span className="av-status"><i />{status}</span>
          <button aria-label="View code" title="View code" onClick={showCode}><CodeXml /></button>
        </LiquidGlass>
      </footer>}
      {open && createPortal(
        <div className="av-portal" tabIndex={-1} ref={panel} role="dialog" aria-label="Glass settings">
          <LiquidGlass className="av-panel" width="100%" height="100%" borderRadius={30} materialMode={mode} material="thick">
            <div className="av-handle" title="Drag to move" onPointerDown={grab} onLostPointerCapture={() => { drag.current = null; }}
              onPointerMove={event => {
                if (drag.current) place(event.clientX - drag.current.x, event.clientY - drag.current.y);
              }}>
              <GripHorizontal size={21} /> <strong>Portal</strong>
            </div>
            <button className="av-close" onClick={dismiss} aria-label="Close portal"><X /></button>
            <div className="av-mode">
              <span className="av-status" title="Page renderer and optical layers"><i />{status}</span>
              <button className="av-toggle" onClick={() => { window.location.hash = portalOnly ? "page" : "portal"; }}>
                {portalOnly ? "Show bars" : "Hide bars"}
              </button>
            </div>
            <div className="av-works">
              {works.map((name, i) => <button key={name} aria-label={name} aria-pressed={(scene + index) % works.length === i}
                data-work={i} onClick={() => {
                  setScene(i);
                  window.scrollTo({ top: 0, behavior: "instant" });
                }} />)}
            </div>
            <div className="av-options">
              <button onClick={() => setLight(!light)} aria-label="Light material" aria-pressed={light}>
                {light ? <Sun /> : <Moon />}{light ? "Light" : "Dark"}
              </button>
              <label><PanelsTopLeft />
                <select aria-label="Rendering quality" value={quality} onChange={e => setQuality(e.target.value as Quality)}>
                  {["auto", "high", "balanced", "low", "css"].map(value =>
                    <option key={value} value={value}>{value === "css" ? "CSS" : value[0].toUpperCase() + value.slice(1)}</option>)}
                </select>
              </label>
            </div>
          </LiquidGlass>
        </div>, document.body)}
    </div>
  );
}
