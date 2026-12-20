"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import {
  ArrowUpRight, Check, ChevronDown, CodeXml, GalleryVerticalEnd, Gauge, GripHorizontal,
  Image, Layers, Minus, Moon, Plus, RotateCcw, SlidersHorizontal, Sun, X,
} from "lucide-react";
import type { GlassRootProps } from "../../registry/liquid-glass/glass-root";
import { LiquidGlass } from "../../registry/liquid-glass/liquid-glass";
import { ViewportGallery } from "./viewport-gallery";
import "./depth-gallery.css";

type Quality = NonNullable<GlassRootProps["quality"]>;
type Options = { quality: Quality; setQuality: (value: Quality) => void; showCode: () => void };

const panels = [
  { id: "artwork", title: "Artwork", Icon: Image },
  { id: "stack", title: "Stack", Icon: Layers },
  { id: "details", title: "Details", Icon: SlidersHorizontal },
] as const;
type PanelId = typeof panels[number]["id"];
const initialPanels: PanelId[] = ["artwork", "stack"];
const works = ["Lucent", "Tahoe", "Orbit", "Stripes"];

function FrameStats({ page }: { page: RefObject<HTMLDivElement | null> }) {
  const [status, setStatus] = useState("CSS");
  useEffect(() => {
    const node = page.current!;
    const read = () => {
      const { glassRenderer, glassPlanes, glassActive, glassTotal, glassRatio } = node.dataset;
      const fallback = Number(glassTotal) - Number(glassActive);
      const counts = fallback > 0 ? glassActive + " WebGL · " + fallback + " CSS" : glassActive + "/" + glassTotal;
      setStatus(glassRenderer !== "webgl" ? "CSS" :
        [glassPlanes && glassPlanes + " layers", glassActive && glassTotal && counts,
          glassRatio && Number(glassRatio).toFixed(2) + "×"].filter(Boolean).join(" · "));
    };
    const observer = new MutationObserver(read);
    observer.observe(node, { attributes: true, attributeFilter: [
      "data-glass-renderer", "data-glass-planes", "data-glass-ratio", "data-glass-active", "data-glass-total",
    ] });
    read();
    return () => observer.disconnect();
  }, [page]);
  return (
    <span className="ad-status" title="Optical layers · WebGL and CSS lenses · render scale">
      <i aria-hidden />{status}
    </span>
  );
}

function place(mount: HTMLElement, x: number, y: number) {
  const right = window.innerWidth - mount.offsetWidth - 6;
  const bottom = window.innerHeight - mount.offsetHeight - 6;
  mount.style.left = Math.max(6, Math.min(x, right)) + "px";
  mount.style.top = Math.max(6, Math.min(y, bottom)) + "px";
}

export function DepthGallery({ quality, setQuality, showCode }: Options) {
  const page = useRef<HTMLDivElement>(null);
  const mounts = useRef<Partial<Record<PanelId, HTMLDivElement>>>({});
  const drag = useRef<{ pointer: number; x: number; y: number } | null>(null);
  const [order, setOrder] = useState(initialPanels);
  const [scene, setScene] = useState(0);
  const [current, setCurrent] = useState(0);
  const [material, setMaterial] = useState<"thin" | "regular" | "thick">("regular");
  const [light, setLight] = useState(false);
  const [stress, setStress] = useState(false);
  const [packed, setPacked] = useState(false);
  const [sampleCount, setSampleCount] = useState(5);
  const samples = packed ? sampleCount : 5;
  const mode = light ? "light" : "dark";
  const front = order[order.length - 1];
  const selected = (scene + current) % works.length;

  useEffect(() => {
    const chapters = Array.from(page.current!.querySelectorAll(".av-chapter"));
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.intersectionRatio >= .5) setCurrent(chapters.indexOf(entry.target));
    }, { threshold: .5 });
    chapters.forEach(node => observer.observe(node));
    return () => observer.disconnect();
  }, [scene]);

  function choose(index: number) {
    setCurrent(0);
    setScene(index);
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  function raise(id: PanelId) {
    setOrder(list => list[list.length - 1] === id ? list : [...list.filter(key => key !== id), id]);
  }
  function show(id: PanelId) {
    raise(id);
    requestAnimationFrame(() => mounts.current[id]?.querySelector<HTMLButtonElement>(".ad-handle")?.focus({ preventScroll: true }));
  }
  function close(id: PanelId) {
    setOrder(list => list.filter(key => key !== id));
    page.current?.querySelector<HTMLButtonElement>('[aria-controls="ad-' + id + '"]')?.focus({ preventScroll: true });
  }
  function reset() {
    for (const node of Object.values(mounts.current)) {
      node.style.removeProperty("left");
      node.style.removeProperty("top");
    }
    setOrder(initialPanels);
    setStress(false);
    setPacked(false);
    setSampleCount(5);
  }

  useEffect(() => {
    const resize = () => {
      for (const node of Object.values(mounts.current)) {
        if (node.style.left) place(node, node.offsetLeft, node.offsetTop);
      }
    };
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape" && front && !event.defaultPrevented && !document.querySelector("dialog[open]")) close(front);
    };
    window.addEventListener("resize", resize);
    document.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("resize", resize);
      document.removeEventListener("keydown", escape);
    };
  }, [front]);

  function grab(id: PanelId, event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    const node = mounts.current[id]!;
    drag.current = { pointer: event.pointerId, x: event.clientX - node.offsetLeft, y: event.clientY - node.offsetTop };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function nudge(id: PanelId, event: KeyboardEvent<HTMLButtonElement>) {
    const x = Number(event.key === "ArrowRight") - Number(event.key === "ArrowLeft");
    const y = Number(event.key === "ArrowDown") - Number(event.key === "ArrowUp");
    if (!x && !y) return;
    event.preventDefault();
    const node = mounts.current[id]!;
    const step = event.shiftKey ? 40 : 10;
    place(node, node.offsetLeft + x * step, node.offsetTop + y * step);
  }

  return (
    <div className="ad-document" ref={page}>
      <div className="ad-fixed">
        <header className="ad-header">
          <LiquidGlass className="ad-bar" width="100%" height="100%" borderRadius={42} materialMode={mode}>
            <a className="ag-brand" aria-label="Parallax Glass" href="/"><i aria-hidden /><span>Parallax Glass</span></a>
            <nav aria-label="Demo layout">
              <a href="#layers">Layers</a>
              <a href="#scroll">Scroll</a>
              <a href="#page">Page</a>
              <a href="#depth" aria-current="page">Depth</a>
            </nav>
            <div className="ad-palette" role="group" aria-label="Panels">
              <div className="ad-track">
                <LiquidGlass className="ad-middle" width="100%" height="100%" borderRadius={30} materialMode={mode}>
                  {panels.map(({ title, id, Icon }) => (
                    <button key={id} title={title} aria-label={"Toggle " + title} aria-controls={"ad-" + id}
                      aria-expanded={order.includes(id)} onClick={() => order.includes(id) ? close(id) : show(id)}>
                      <Icon size={17} />
                    </button>
                  ))}
                  <div className="ad-reset">
                    <div className="ad-track">
                      <LiquidGlass className="ad-inner" width="100%" height="100%" borderRadius={21} materialMode={mode}>
                        <button title="Reset layout" aria-label="Reset layout" onClick={reset}><RotateCcw size={16} /></button>
                      </LiquidGlass>
                    </div>
                  </div>
                </LiquidGlass>
              </div>
            </div>
          </LiquidGlass>
        </header>
      </div>
      <ViewportGallery scene={scene} />
      {stress && <aside className={"ad-samples" + (packed ? " is-packed" : "")} aria-label="Stacking contexts">
        {/* Opposing local z-indices exercise order across isolated ancestors. */}
        {Array.from({ length: samples }, (_, i) => i + 1).map(n => <div key={n} style={{ zIndex: samples + 1 - n }}>
          <div style={{ position: "relative", zIndex: n * 100, height: "100%" }}>
            <LiquidGlass className="ad-sample" width="100%" height="100%" borderRadius={26} materialMode={mode}>
              0{n}
            </LiquidGlass>
          </div>
        </div>)}
        <button aria-label="Overlap samples" aria-pressed={packed} onClick={() => setPacked(!packed)}>
          <Layers size={15} />{packed ? "Separate" : "Overlap"}
        </button>
        {packed && <span className="ad-size" role="group" aria-label="Overlapping lenses">
          <button aria-label="Remove sample" disabled={samples <= 5} onClick={() => setSampleCount(n => n - 1)}>
            <Minus size={15} />
          </button>
          <output aria-label="Sample count">{samples}</output>
          <button aria-label="Add sample" disabled={samples >= 9} onClick={() => setSampleCount(n => n + 1)}>
            <Plus size={15} />
          </button>
        </span>}
      </aside>}
      <footer className="ad-footer">
        <LiquidGlass className="ad-dock" width="100%" height="100%" borderRadius={36} materialMode={mode}>
          <FrameStats page={page} />
          <div className="ad-controls">
            <label className="ad-quality">
              <select aria-label="Rendering quality" value={quality} onChange={e => setQuality(e.target.value as Quality)}>
                {["auto", "high", "balanced", "low", "css"].map(value =>
                  <option key={value} value={value}>{value === "css" ? "CSS" : value[0].toUpperCase() + value.slice(1)}</option>)}
              </select>
              <ChevronDown size={14} />
            </label>
            <button title="Stripes" aria-label="Stripes" aria-pressed={selected === 3}
              onClick={() => choose(selected === 3 ? 0 : 3)}><i className="ad-stripes" aria-hidden /></button>
            <button title="Light material" aria-label="Light material" aria-pressed={light} onClick={() => setLight(!light)}>
              {light ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <button title="Stress test · toggle sample lenses" aria-pressed={stress} aria-label="Stress test"
              onClick={() => { setStress(!stress); setPacked(false); setSampleCount(5); }}><Gauge size={19} />Stress test</button>
            <button aria-label="View code" title="View code" onClick={showCode}><CodeXml size={19} /></button>
          </div>
        </LiquidGlass>
      </footer>
      {typeof document !== "undefined" && panels.map(({ id, title }) => order.includes(id) && createPortal(
        <div key={id} id={"ad-" + id} role="dialog" aria-label={title} className="ad-portal" data-panel={id}
          ref={node => { if (node) mounts.current[id] = node; else delete mounts.current[id]; }}
          style={{ zIndex: 100 + order.indexOf(id) }} onPointerDownCapture={() => raise(id)} onFocus={() => raise(id)}>
          <LiquidGlass className="ad-panel" material={material} width="100%" height="100%" borderRadius={30} materialMode={mode}>
            <div className="ad-title">
              <button className="ad-handle" title="Drag or use arrow keys to move" aria-label={"Move " + title}
                onPointerDown={event => grab(id, event)} onKeyDown={event => nudge(id, event)}
                onLostPointerCapture={() => { drag.current = null; }}
                onPointerMove={event => {
                  if (event.pointerId === drag.current?.pointer) {
                    place(mounts.current[id]!, event.clientX - drag.current.x, event.clientY - drag.current.y);
                  }
                }}>
                <GripHorizontal size={20} /><strong>{title}</strong>
              </button>
              <button title="Close" aria-label={"Close " + title} onClick={() => close(id)}><X size={18} /></button>
            </div>
            {id === "artwork" && <>
              <div className="ad-works av-works">
                {works.map((name, index) => <button key={name} data-work={index} title={name}
                  aria-pressed={selected === index} aria-label={"Show " + name} onClick={() => choose(index)}>
                  {selected === index && <Check size={16} />}
                </button>)}
              </div>
              <div className="ad-caption"><span>{works[selected]}</span><i aria-hidden /></div>
            </>}
            {id === "stack" && <div className="ad-list">
              {panels.map(item => <button key={item.id} onClick={() => show(item.id)}>
                <item.Icon size={17} />{item.title}
                <span>{item.id === front ? "Front" : order.includes(item.id) ? "Bring forward" : "Open"}</span>
                {item.id === front ? <Check size={16} /> : order.includes(item.id) ? <ArrowUpRight size={16} /> : <Plus size={16} />}
              </button>)}
            </div>}
            {id === "details" && <>
              <p className="ad-about"><GalleryVerticalEnd size={17} />Panel material</p>
              <div className="ad-choices">
                {(["thin", "regular", "thick"] as const).map(value =>
                  <button key={value} aria-pressed={material === value} onClick={() => setMaterial(value)}>{value}</button>)}
              </div>
              <p className="ad-tip">Drag a panel by its title or focus its grip and use the arrow keys.</p>
            </>}
          </LiquidGlass>
        </div>, document.body, id
      ))}
    </div>
  );
}
