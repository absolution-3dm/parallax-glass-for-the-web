"use client";

import {
  Aperture, Check, ChevronDown, ChevronLeft, ChevronRight, Circle, CodeXml, Ellipsis,
  Eye, EyeOff, Grip, Layers, Maximize2, Minimize2, Minus, Moon,
  ArrowDownUp, BookOpen, Dock, MousePointer2, PanelTop, Plus, RotateCcw, SlidersHorizontal, Sun, Type, X,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { LiquidGlass, type GlassMaterialMode } from "../../registry/liquid-glass/liquid-glass";
import { GlassRoot, type GlassRootProps } from "../../registry/liquid-glass/glass-root";
import { IconButton } from "../../registry/liquid-glass/icon-button";
import { DepthGallery } from "./depth-gallery";
import { PageGlass } from "./page-glass";
import { FlowJournal } from "./flow-journal";
import { CodeBlock } from "./code-block";
import { SITE_ORIGIN } from "../seo";
import "./auto-glass.css";

type Quality = NonNullable<GlassRootProps["quality"]>;
type Material = "thin" | "regular" | "thick";
type Finish = { material: Material; materialMode: GlassMaterialMode };
const depths = ["Behind", "Between", "In front"] as const;
const scenes = ["Prism", "Tahoe", "Orbit", "Stripes"];
const startingPoints = [
  [0.32, 0.53], [0.68, 0.53], [0.37, 0.78], [0.8, 0.21],
  [0.15, 0.68], [0.52, 0.26], [0.77, 0.76], [0.43, 0.54], [0.24, 0.48],
];

// Deliberately ordinary, live HTML. The title and counter are part of the
// artwork, so dragging a lens across either one bends the actual text.
function Artwork({ scene, next }: { scene: number; next: () => void }) {
  return (
    <div className="ag-art" data-art={scene}>
      <button className="ag-index" onClick={next} aria-label="Next artwork">
        <span>0{scene + 1}</span><i />0{scenes.length}
      </button>
    </div>
  );
}

function Lens({ index, ...finish }: Finish & { index: number }) {
  const node = useRef<HTMLDivElement>(null);
  const pointer = useRef<{ id: number; dx: number; dy: number } | null>(null);
  const [x, y] = startingPoints[index];
  function place(left: number, top: number) {
    const lens = node.current!;
    const bounds = lens.parentElement!.getBoundingClientRect();
    const rx = lens.offsetWidth / 2;
    const ry = lens.offsetHeight / 2;
    const clamp = (value: number, size: number, radius: number) =>
      Math.min(size - radius, Math.max(radius, value)) / size * 100 + "%";
    lens.style.setProperty("--x", clamp(left - bounds.left, bounds.width, rx));
    lens.style.setProperty("--y", clamp(top - bounds.top, bounds.height, ry));
  }
  function grab(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    pointer.current = {
      id: event.pointerId, dx: rect.left + rect.width / 2 - event.clientX, dy: rect.top + rect.height / 2 - event.clientY,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  return (
    <div
      className="ag-lens" ref={node} data-small={index > 1} role="group" tabIndex={0}
      aria-label={`Lens ${index + 1}. Drag or use arrow keys to move.`}
      style={{ "--x": x * 100 + "%", "--y": y * 100 + "%" } as React.CSSProperties}
      onPointerDown={grab}
      onPointerMove={event => {
        const drag = pointer.current;
        if (drag?.id === event.pointerId) place(event.clientX + drag.dx, event.clientY + drag.dy);
      }}
      onLostPointerCapture={() => { pointer.current = null; }}
      onKeyDown={event => {
        const amount = event.shiftKey ? 40 : 10;
        const dx = event.key === "ArrowRight" ? amount : event.key === "ArrowLeft" ? -amount : 0;
        const dy = event.key === "ArrowDown" ? amount : event.key === "ArrowUp" ? -amount : 0;
        if (!dx && !dy) return;
        event.preventDefault();
        const rect = event.currentTarget.getBoundingClientRect();
        place(rect.left + rect.width / 2 + dx, rect.top + rect.height / 2 + dy);
      }}
    >
      <LiquidGlass width="100%" height="100%" borderRadius={999} {...finish}>
        <Grip aria-hidden size={22} />
      </LiquidGlass>
    </div>
  );
}

function GalleryNav({ scene, change, ...finish }: Finish & { scene: number; change: (index: number) => void }) {
  return (
    <nav className="ag-nav" aria-label="Artwork">
      <IconButton {...finish} size="lg" aria-label="Previous scene" onClick={() => change(scene - 1)}>
        <ChevronLeft />
      </IconButton>
      <LiquidGlass width={108} height={48} borderRadius={24} {...finish}>
        {scenes.map((name, index) => (
          <button key={name} aria-label={`Show ${name}`} aria-pressed={index === scene} onClick={() => change(index)} />
        ))}
      </LiquidGlass>
      <IconButton {...finish} size="lg" aria-label="Next scene" onClick={() => change(scene + 1)}>
        <ChevronRight />
      </IconButton>
    </nav>
  );
}

// Read the actual renderer handoff. No RAF loop or state changes during drag.
function useRenderStats(container: RefObject<HTMLDivElement | null>) {
  const [stats, setStats] = useState({ webgl: false, active: 0, total: 0, canvases: 0, planes: 0 });
  useEffect(() => {
    const root = container.current!;
    const read = () => {
      const hosts = [...root.querySelectorAll<HTMLElement>("[data-glass-planes]")];
      const next = {
        planes: hosts.reduce((sum, host) => sum + Number(host.dataset.glassPlanes), 0),
        webgl: !!root.querySelector('[data-glass-renderer="webgl"]'),
        active: root.querySelectorAll('[data-glass-optics="lit"]').length,
        total: root.querySelectorAll('[data-glass-backdrop="true"]').length,
        canvases: hosts.reduce((sum, host) =>
          sum + (host.shadowRoot?.querySelectorAll('canvas[content="drawable"]').length ?? 0), 0),
      };
      setStats(prev => prev.webgl === next.webgl && prev.active === next.active &&
        prev.total === next.total && prev.canvases === next.canvases && prev.planes === next.planes ? prev : next);
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(root, { subtree: true, childList: true, attributes: true,
      attributeFilter: ["data-glass-renderer", "data-glass-optics", "data-glass-planes"] });
    return () => observer.disconnect();
  }, [container]);
  return stats;
}

function CodeDialog({ dialog, quality, material, materialMode, scroll, page, depth, portalOnly }: Finish & {
  depth?: boolean;
  page?: boolean;
  portalOnly?: boolean;
  scroll: boolean;
  dialog: RefObject<HTMLDialogElement | null>; quality: Quality;
}) {
  const [origin, setOrigin] = useState(SITE_ORIGIN);
  useEffect(() => setOrigin(window.location.origin), []);
  const props = [
    material === "regular" ? "" : ` material="${material}"`,
    materialMode === "dark" ? "" : ' materialMode="light"',
  ].join("");
  const snippet = depth ? `"use client"

import { useState } from "react"
import { createPortal } from "react-dom"
import { GlassRoot } from "@/components/liquid-glass/glass-root"
import { LiquidGlass } from "@/components/liquid-glass/liquid-glass"

export function App() {
  const [front, setFront] = useState(1)
  return (
    <GlassRoot${quality === "auto" ? "" : ` quality="${quality}"`}>
      <div className="min-h-dvh text-white">
        <header className="fixed top-4 left-4 z-10">
          <LiquidGlass width={288} height={88}>
            <span className="mr-4">Gallery</span>
            <div className="relative isolate">
              <LiquidGlass width={168} height={64}>
                <LiquidGlass width={128} height={44}>
                  <button onClick={() => setFront(1 - front)}>Swap panels</button>
                </LiquidGlass>
              </LiquidGlass>
            </div>
          </LiquidGlass>
        </header>
        <main className="bg-indigo-950">
          {Array.from({ length: 12 }, (_, i) => (
            <p className="p-12 text-6xl odd:bg-indigo-600" key={i}>Art {i + 1}</p>
          ))}
        </main>
        {typeof document !== "undefined" && ["Rear", "Front"].map((name, i) =>
          createPortal(
            <div className="fixed text-white" onPointerDown={() => setFront(i)}
              style={{ top: 128 + i * 84, left: 16 + i * 60, zIndex: i === front ? 30 : 20 }}>
              <LiquidGlass width={220} height={160}>
                <button onClick={() => setFront(i)}>Panel {i + 1}</button>
              </LiquidGlass>
            </div>, document.body, name
          )
        )}
      </div>
    </GlassRoot>
  )
}` : page ? `"use client"

import { useState } from "react"
import { createPortal } from "react-dom"
import { GlassRoot } from "@/components/liquid-glass/glass-root"
import { LiquidGlass } from "@/components/liquid-glass/liquid-glass"

export function App() {
  const [open, setOpen] = useState(false)
  return (
    <GlassRoot${quality === "auto" ? "" : ` quality="${quality}"`}>
      <div className="min-h-dvh text-white">
        ${portalOnly ? `<main className="flow-root bg-indigo-950">
          <button className="m-4 rounded-full bg-white px-5 py-3 text-indigo-950"
            onClick={() => setOpen(true)}>Open portal</button>` : `<header className="fixed top-4 left-4 z-10">
          <LiquidGlass width={280} height={64} borderRadius={32}>
            <span className="mr-8">Gallery</span>
            <LiquidGlass width={112} height={44} borderRadius={22}>
              <button onClick={() => setOpen(!open)}>Portal</button>
            </LiquidGlass>
          </LiquidGlass>
        </header>
        <main className="bg-indigo-950">`}
          {Array.from({ length: 12 }, (_, i) => (
            <p className="p-12 text-6xl odd:bg-indigo-600" key={i}>Art {i + 1}</p>
          ))}
        </main>
        {open && createPortal(
          <div className="fixed left-16 top-14 z-20 text-white">
            <LiquidGlass width={220} height={140}>
              <button onClick={() => setOpen(false)}>Close</button>
            </LiquidGlass>
          </div>, document.body
        )}
      </div>
    </GlassRoot>
  )
}` : scroll ? `import { GlassRoot } from "@/components/liquid-glass/glass-root"
import { LiquidGlass } from "@/components/liquid-glass/liquid-glass"

export function App() {
  return (
    <GlassRoot${quality === "auto" ? "" : ` quality="${quality}"`}>
      <section className="relative isolate h-96 overflow-y-auto bg-indigo-950 text-white">
        <header className="sticky top-0 z-10 grid h-16 place-items-center">
          <LiquidGlass width={154} height={44} borderRadius={22}${props}>
            Field Notes
          </LiquidGlass>
        </header>
        <main className="flow-root">
          {Array.from({ length: 12 }, (_, i) => (
            <article key={i} className="p-8 text-5xl odd:bg-violet-600">
              Entry {i + 1}
            </article>
          ))}
        </main>
      </section>
    </GlassRoot>
  )
}` : `import { GlassRoot } from "@/components/liquid-glass/glass-root"
import { LiquidGlass } from "@/components/liquid-glass/liquid-glass"

export function App() {
  return (
    <GlassRoot${quality === "auto" ? "" : ` quality="${quality}"`}>
      <Gallery />
    </GlassRoot>
  )
}

function Gallery() {
  return (
    <section className="relative isolate mx-auto h-80 max-w-lg overflow-hidden">
      <div className="absolute left-1/3 top-1/2 -translate-1/2">
        <LiquidGlass width={128} height={128} borderRadius={64}${props} />
      </div>
      <h1 className="absolute inset-0 grid place-items-center text-8xl text-white">
        Prism
      </h1>
      <div className="absolute left-2/3 top-1/2 -translate-1/2">
        <LiquidGlass width={128} height={128} borderRadius={64}${props} />
      </div>
      <div className="absolute inset-0 -z-10 bg-linear-to-br from-indigo-700 to-orange-400" />
    </section>
  )
}`;
  return (
    <dialog className="ag-dialog" ref={dialog} aria-labelledby="ag-dialog-title"
      onClick={e => { if (e.target === e.currentTarget) dialog.current?.close(); }}>
      <div>
        <div className="ag-line">
          <h2 id="ag-dialog-title">Use GlassRoot</h2>
          <button onClick={() => dialog.current?.close()} aria-label="Close code"><X size={18} /></button>
        </div>
        <p>{depth ? "One root handles nested glass and multiple React portals. Click a panel to bring it forward." :
          portalOnly ? "Wrap the app once. Open the portal and scroll to see the artwork bend through the panel." :
          page ? "Wrap the app once. The fixed bar bends the scrolling page, the button bends the bar, and the portal bends both." :
          scroll ? "Wrap your app once. A sticky header stays interactive while the articles scroll under its glass. The browser owns scrolling." :
          "Wrap your app once. The artwork comes last in the markup. Its negative z-index puts it behind both lenses. Only the right lens bends the title."}</p>
        <CodeBlock label="Install with shadcn" language="bash" code={`npx shadcn@latest add ${origin}/r/liquid-glass.json`} />
        <CodeBlock label="Minimal example" code={snippet} />
        <p>{depth ? "Fixed panels paint in z-index order. Ties follow DOM order. Auto adjusts rendering resolution as the number of layers and active paint intervals change." :
          portalOnly ? "Keep the page in an unpadded full-width block. Mount the fixed portal on document.body with a positive z-index. The page can stay entirely free of glass." :
          page ? "Keep the page in an unpadded full-width block. Give its fixed bars a positive z-index. Use fixed portals on document.body above the navigation." :
          scroll ? "Use a block scroll container without padding. Pin glass at the top or bottom with a positive z-index. Keep padding and grid layouts inside the article." :
          "Use a positioned scene with overflow hidden. Each glass branch shares one optical plane with its nested controls. Try Page for a fixed navigation bar with a portal."}</p>
      </div>
    </dialog>
  );
}

function JournalSize({ preview }: { preview: RefObject<HTMLDivElement | null> }) {
  const [size, setSize] = useState("");
  useEffect(() => {
    const host = preview.current!.querySelector<HTMLElement>(".ag-journal")!;
    const read = () => setSize(host.clientHeight + " / " + host.scrollHeight + " px");
    const observer = new ResizeObserver(read);
    observer.observe(host);
    observer.observe(host.querySelector(".aj-stories")!);
    read();
    return () => observer.disconnect();
  }, [preview]);
  return <span><ArrowDownUp />View / page<strong>{size}</strong></span>;
}

function Visibility({ label, shown, toggle }: { label: string; shown: boolean; toggle: () => void }) {
  return (
    <button className="ag-visibility" aria-pressed={shown} aria-label={`Show ${label}`}
      title={`${shown ? "Hide" : "Show"} ${label}`} onClick={toggle}>
      {shown ? <Eye /> : <EyeOff />}
    </button>
  );
}

export function AutoGlassPage() {
  const [quality, setQuality] = useState<Quality>("auto");
  const [view, setView] = useState("");
  const portalOnly = view === "#portal";
  const Scene = view === "#depth" ? DepthGallery : PageGlass;
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const sync = () => setView(window.location.hash);
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  return (
    <GlassRoot quality={quality}>
      {view === "#page" || view === "#depth" || portalOnly ? <>
        <Scene quality={quality} setQuality={setQuality} portalOnly={portalOnly} showCode={() => dialog.current?.showModal()} />
        <CodeDialog dialog={dialog} page depth={view === "#depth"} portalOnly={portalOnly}
          scroll={false} quality={quality} material="regular" materialMode="dark" />
      </> : <GalleryDemo quality={quality} setQuality={setQuality} />}
    </GlassRoot>
  );
}

function GalleryDemo({ quality, setQuality }: { quality: Quality; setQuality: (value: Quality) => void }) {
  const [scroll, setScroll] = useState(false);
  const [entries, setEntries] = useState(5);
  const [large, setLarge] = useState(false);
  const [header, setHeader] = useState(true);
  const [footer, setFooter] = useState(true);
  const [scene, setScene] = useState(0);
  const [material, setMaterial] = useState<Material>("regular");
  const [mode, setMode] = useState<GlassMaterialMode>("dark");
  const [lenses, setLenses] = useState(2);
  const [depth, setDepth] = useState(1);
  const [resetId, setResetId] = useState(0);
  const [nav, setNav] = useState(true);
  const [title, setTitle] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const preview = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const sync = () => {
      setScroll(window.location.hash === "#scroll");
      setExpanded(false);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const stats = useRenderStats(preview);
  const finish = { material, materialMode: mode };
  const change = (i: number) => {
    setScene((i + scenes.length) % scenes.length);
    if (scroll) preview.current?.querySelector(".ag-journal")?.scrollTo({ top: 0, behavior: "instant" });
  };
  const reset = () => {
    setResetId(id => id + 1);
    setQuality("auto");
    setEntries(5);
    setLarge(false);
    setHeader(true);
    setFooter(true);
    setScene(0);
    setMode("dark");
    setMaterial("regular");
    setNav(true);
    setTitle(true);
    setLenses(2);
    setDepth(1);
  };
  useEffect(() => {
    if (!expanded) return;
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") setExpanded(false); };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [expanded]);

  // Reorder the same React elements. No backdrop prop, layer ID, stage,
  // or registration between the page and the renderer.
  const content = [
    lenses > 0 && <div className="ag-field" key={"a" + resetId}><Lens index={0} {...finish} /></div>,
    lenses > 1 && <div className="ag-field" key={"b" + resetId}>
      {Array.from({ length: lenses - 1 }, (_, i) => <Lens key={i + 1} index={i + 1} {...finish} />)}
    </div>,
  ];
  if (title) content.splice(depth, 0,
    <div key="title" className="ag-caption" data-stripes={scene === 3}>
      <span className="ag-title">{scenes[scene]}</span>
    </div>
  );
  return (
    <main className="ag-page" data-expanded={expanded}>
      <header className="ag-head" inert={expanded}>
        <a href="/" className="ag-brand"><i aria-hidden />Parallax Glass</a>
        <span className="ag-slash">/</span>
        <h1>Automatic glass</h1>
        <nav className="ag-modes" aria-label="Demo layout">
          <a href="#layers" aria-current={!scroll ? "page" : undefined}><Layers />Layers</a>
          <a href="#scroll" aria-current={scroll ? "page" : undefined}><ArrowDownUp />Scroll</a>
          <a href="#page"><PanelTop />Page</a>
          <a href="#depth"><Aperture />Depth</a>
        </nav>
        <div className="ag-actions">
          <button title="Reset scene" aria-label="Reset scene" onClick={reset}><RotateCcw /><span>Reset</span></button>
          <button className="ag-code" onClick={() => dialog.current?.showModal()}><CodeXml />View code</button>
        </div>
      </header>
      <div className="ag-left">
        <div className="ag-preview" ref={preview} data-finish={mode}>
          {scroll ? <FlowJournal key={resetId} {...finish} scene={scene} count={entries} large={large}
            header={header} footer={footer} expanded={expanded} expand={() => setExpanded(!expanded)} /> :
          <div className="ag-stack">
            {content}
            {nav && <div className="ag-tools">
              <GalleryNav {...finish} scene={scene} change={change} />
              <div className="ag-expand">
                <IconButton size="lg" {...finish} aria-label={expanded ? "Exit full view" : "Full view"}
                  onClick={() => setExpanded(!expanded)}>
                  {expanded ? <Minimize2 /> : <Maximize2 />}
                </IconButton>
              </div>
            </div>}
            <Artwork scene={scene} next={() => change(scene + 1)} />
          </div>}
        </div>
        <div className="ag-foot" inert={expanded}>
          {scroll ? <span><ArrowDownUp size={15} />Scroll or open a note</span> :
          <span><MousePointer2 size={15} />{lenses ? (title ? "Drag a lens across the title" : "Drag a lens to explore the scene") : "Add a lens to explore the scene"}</span>}
          <span className="ag-status" data-live={stats.webgl}>
            <i />{!stats.total ? "Idle" : stats.webgl ? "WebGL 2" : quality === "css" ? "CSS" : "CSS fallback"}
          </span>
        </div>
      </div>
      <aside className="ag-side" aria-label="Rendering inspector" inert={expanded}>
        <h2><SlidersHorizontal />Inspector</h2>
        <section>
          <div className="ag-line"><h3>{scroll ? "Cover" : "Scene"}</h3><span>{scenes[scene]}</span></div>
          <div className="ag-scenes">
            {scenes.map((name, i) => (
              <button key={name} data-art={i} aria-label={name} title={name} aria-pressed={i === scene}
                onClick={() => change(i)}>{scene === i && <Check />}</button>
            ))}
          </div>
        </section>
        <section>
          <div className="ag-line"><h3>Material</h3>
            <div className="ag-theme">
              <button aria-label="Light glass" aria-pressed={mode === "light"} onClick={() => setMode("light")}><Sun /></button>
              <button aria-label="Dark glass" aria-pressed={mode === "dark"} onClick={() => setMode("dark")}><Moon /></button>
            </div>
          </div>
          <div className="ag-segments">
            {(["thin", "regular", "thick"] as const).map(m =>
              <button key={m} aria-pressed={material === m} onClick={() => setMaterial(m)}>{m}</button>)}
          </div>
        </section>
        <section>
          {scroll ? <>
            <h3>Document</h3>
            <div className="ag-layers">
              <div className="ag-line"><span><BookOpen />Entries</span>
                <div className="ag-stepper">
                  <button disabled={entries <= 3} aria-label="Remove entry" onClick={() => setEntries(entries - 1)}><Minus /></button>
                  <output>{entries}</output>
                  <button disabled={entries >= 8} aria-label="Add entry" onClick={() => setEntries(entries + 1)}><Plus /></button>
                </div>
              </div>
              <div className="ag-line"><span><PanelTop />Sticky header</span>
                <Visibility label="sticky header" shown={header} toggle={() => setHeader(!header)} /></div>
              <div className="ag-line"><span><Dock />Floating dock</span>
                <Visibility label="floating dock" shown={footer} toggle={() => setFooter(!footer)} /></div>
              <div className="ag-segments ag-depth" role="group" aria-label="Text size">
                <button aria-pressed={!large} onClick={() => setLarge(false)}>Standard text</button>
                <button aria-pressed={large} onClick={() => setLarge(true)}>Large text</button>
              </div>
            </div>
          </> : <>
          <h3>Layers</h3>
          <div className="ag-layers">
            <div className="ag-line"><span><Circle />Lenses</span>
              <div className="ag-stepper">
                <button disabled={!lenses} aria-label="Remove lens" onClick={() => setLenses(lenses - 1)}><Minus /></button>
                <output>{lenses}</output>
                <button disabled={lenses >= startingPoints.length} aria-label="Add lens" onClick={() => setLenses(lenses + 1)}><Plus /></button>
              </div>
            </div>
            <div className="ag-line"><span><Ellipsis />Navigation</span>
              <Visibility label="navigation" shown={nav} toggle={() => setNav(!nav)} /></div>
            <div className="ag-line"><span><Type />Title depth</span>
              <Visibility label="title" shown={title} toggle={() => setTitle(!title)} /></div>
            <div className="ag-segments ag-depth" role="group" aria-label="Title depth">
              {depths.map((name, i) => <button key={name} disabled={!title || !lenses || (i === 1 && lenses < 2)}
                aria-pressed={(depth === 1 && lenses < 2 ? 2 : depth) === i}
                onClick={() => setDepth(i)}>{name}</button>)}
            </div>
          </div>
          </>}
        </section>
        <section className="ag-render">
          <div className="ag-line">
            <h3>Rendering</h3>
            <label>
              <select aria-label="Rendering quality" value={quality} onChange={event => setQuality(event.target.value as Quality)}>
                <option value="auto">Auto</option><option value="high">High</option><option value="balanced">Balanced</option>
                <option value="low">Low</option><option value="css">CSS only</option>
              </select>
              <ChevronDown />
            </label>
          </div>
          <div className="ag-stats">
            <span><Aperture />Refracted<strong>{stats.active} / {stats.total}</strong></span>
            {scroll ? <JournalSize key={resetId} preview={preview} /> : <span><Layers />Glass layers<strong>{stats.planes}</strong></span>}
            <span><CodeXml />Canvases<strong>{stats.canvases}</strong></span>
          </div>
          <p>{!stats.total ? (scroll ? "Show the header or dock to resume rendering." : "No glass in view. Add a lens to resume rendering.") : !stats.webgl ? quality === "css" ? "CSS glass is forced. Select Auto to enable refraction." :
            "Using CSS glass while native refraction is unavailable." :
            stats.active < stats.total ? "Surfaces beyond the eight-lens limit keep their CSS glass." :
            scroll ? "GlassRoot draws the visible part of the journal and caches nearby rows as you scroll." :
            !title || !lenses ? "GlassRoot groups overlapping elements in DOM order." :
            depth === 0 ? "The title sits behind every lens. All of them refract it." :
            depth === 1 && lenses >= 2 ? (lenses === 2 ? "The title sits between the lenses. Only the front lens bends the letters." :
              "The title sits above the first lens and behind the others.") :
            "The title sits above the lenses. Its letters stay sharp."}</p>
        </section>
      </aside>
      <CodeDialog scroll={scroll} dialog={dialog} quality={quality} {...finish} />
    </main>
  );
}
