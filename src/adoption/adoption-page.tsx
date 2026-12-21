"use client";

import { Bell, Check, Moon, Pencil, RotateCcw, SlidersHorizontal, Sun, ZoomIn } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ControlSurface } from "../../registry/liquid-glass/control-surface";
import { GlassMaterial, GlassRoot } from "../../registry/liquid-glass/glass-root";
import { LiquidGlass, type GlassMaterialMode } from "../../registry/liquid-glass/liquid-glass";
import { Navigation } from "../landing/navigation";
import { tahoeWallpaper } from "../playground/data";
import { useGlassSupport } from "../playground/glass-support";
import { popupSettings, popupSurface } from "../playground/popup-glass";
import { CodeDialog } from "./code-dialog";
import { AdoptionToaster, showToast } from "./glass-toast";
import "./adoption.css";

const scenes = [
  { name: "Tahoe", image: `url("${tahoeWallpaper}")` },
  { name: "Prism", image: 'url("/images/prism.svg")' },
  { name: "Titanium", image: 'url("/images/hero-titanium.webp")' },
  { name: "Stripes", image: "repeating-linear-gradient(120deg, #101116 0 14px, #fff 14px 28px)" },
];

const presets = ["control", "thin", "regular", "thick"] as const;
type Preset = typeof presets[number];

function Artwork({ scene, zoom, grid, mirror }: { scene: number; zoom: number; grid: boolean; mirror: boolean }) {
  const scale = zoom / 100;
  return (
    <div className="adoption-image" style={{ backgroundImage: scenes[scene].image, scale: mirror ? `-${scale} ${scale}` : scale }}>
      {grid && <div className="adoption-grid" />}
    </div>
  );
}

// Inspect the actual handoff on the specimens. A live viewport alone only
// proves that the navigation has a renderer, not that the controls do.
function RendererBadge({ stage }: { stage: RefObject<HTMLElement | null> }) {
  const [counts, setCounts] = useState({ lit: 0, total: 0 });
  useEffect(() => {
    const node = stage.current!;
    function read() {
      const faces = node.querySelectorAll('[data-glass-backdrop="true"]');
      const lit = [...faces].filter(face => face.getAttribute("data-glass-optics") === "lit").length;
      setCounts(previous => previous.lit === lit && previous.total === faces.length ? previous : { lit, total: faces.length });
    }
    const observer = new MutationObserver(read);
    observer.observe(node, { subtree: true, childList: true, attributeFilter: ["data-glass-optics"] });
    read();
    return () => observer.disconnect();
  }, [stage]);
  const { lit, total } = counts;
  return (
    <Badge variant="outline" className="adoption-status" role="status"
      title={`${lit} of ${total} sample surfaces rendered with WebGL`}>
      <i data-active={lit > 0 && lit === total} />
      {lit ? `WebGL 2 · ${lit}/${total}` : "CSS fallback"}
    </Badge>
  );
}

// Keep the shadcn element, its ref and its Radix interactions intact.
function Face({ children, mode, radius = 22, material = "control" }: {
  children: ReactNode; mode: GlassMaterialMode; radius?: number; material?: Preset;
}) {
  return (
    <LiquidGlass width="100%" height="100%" borderRadius={radius}
      material={material} materialMode={mode} pointerAttraction={false}>
      {children}
    </LiquidGlass>
  );
}

function MaterialPicker({ preset, change }: { preset: Preset; change: (preset: Preset) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Choose material" title="Choose material"><SlidersHorizontal /></Button>
      </PopoverTrigger>
      <GlassMaterial settings={popupSettings} blendWithBackdrop={false}>
        <PopoverContent className="adoption-popover" align="end" aria-label="Glass material" collisionPadding={16}>
          <LiquidGlass {...popupSurface} width="100%" height="auto" borderRadius={20}>
            <div className="adoption-presets">
              <h2>Glass material</h2>
              {presets.map(name => (
                <Button key={name} variant="ghost" aria-pressed={preset === name}
                  onClick={() => { change(name); setOpen(false); }}>
                  {name}{preset === name && <Check aria-hidden />}
                </Button>
              ))}
            </div>
          </LiquidGlass>
        </PopoverContent>
      </GlassMaterial>
    </Popover>
  );
}

export default function AdoptionPage() {
  const stage = useRef<HTMLElement>(null);
  const { failed, ...support } = useGlassSupport();
  const [fallback, setFallback] = useState(false);
  const [mode, setMode] = useState<GlassMaterialMode>("dark");
  const [preset, setPreset] = useState<Preset>("control");
  const [scene, setScene] = useState(0);
  const [name, setName] = useState(scenes[0].name);
  const [grid, setGrid] = useState(false);
  const [mirror, setMirror] = useState(false);
  const [zoom, setZoom] = useState(125);
  const css = fallback || failed;
  const finish = { mode, material: preset };
  const part = <ControlSurface material={preset} materialMode={mode} />;
  const art = { scene, grid, zoom, mirror };
  const title = name.trim() || scenes[scene].name;

  function chooseScene(index: number) {
    setScene(index);
    setName(scenes[index].name);
  }

  function reset() {
    chooseScene(0);
    setMode("dark");
    setPreset("control");
    setGrid(false);
    setMirror(false);
    setZoom(125);
  }

  return (
    <GlassRoot quality={css ? "css" : "high"} {...support}>
      <div className="page-shell adoption">
        <Navigation />
        <main id="top">
          <section ref={stage} className="adoption-stage" aria-labelledby="adoption-heading">
            <div className="artwork" inert>
              <div aria-hidden="true" className="adoption-art" data-scene={scenes[scene].name}><Artwork {...art} /></div>
            </div>
            <GlassMaterial blendWithBackdrop>
              <div className="adoption-workspace" data-mode={mode}>
                <header className="adoption-heading">
                  <div>
                    <div className="adoption-library">
                      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                        <path d="M3 21 21 3M12 21l9-9" />
                      </svg>
                      shadcn/ui
                    </div>
                    <h1 id="adoption-heading">Adoption</h1>
                  </div>
                  <div className="adoption-renderer">
                    <RendererBadge stage={stage} />
                    <label htmlFor="force-css">Fallback Only</label>
                    <Switch id="force-css" checked={fallback} onCheckedChange={setFallback} thumbContent={part} />
                  </div>
                </header>
                <div className="adoption-samples">
                  <div className="adoption-controls">
                    <div className="adoption-row">
                      <span>Button</span>
                      <div className="adoption-actions">
                        <Face {...finish}>
                          <CodeDialog mode={mode} material={preset} css={css} />
                        </Face>
                        <Button variant="ghost" size="icon" onClick={reset} title="Reset samples" aria-label="Reset samples">
                          <RotateCcw aria-hidden />
                        </Button>
                      </div>
                    </div>
                    <div className="adoption-row">
                      <label htmlFor="sample-name">Input</label>
                      <Face {...finish}>
                        <Pencil aria-hidden />
                        <Input id="sample-name" aria-label="Input – card title" maxLength={32} placeholder="Card title" value={name}
                          onChange={event => setName(event.target.value)} />
                      </Face>
                    </div>
                    <div className="adoption-row">
                      <span>Tabs</span>
                      <Tabs value={mode} onValueChange={value => setMode(value as GlassMaterialMode)}>
                        <TabsList aria-label="Glass appearance">
                          <TabsTrigger value="dark" data-glass-control="">
                            {mode === "dark" && part}
                            <span><Moon aria-hidden />Dark</span>
                          </TabsTrigger>
                          <TabsTrigger value="light" data-glass-control="">
                            {mode === "light" && part}
                            <span><Sun aria-hidden />Light</span>
                          </TabsTrigger>
                        </TabsList>
                        <TabsContent value="dark" className="sr-only">Dark glass selected</TabsContent>
                        <TabsContent value="light" className="sr-only">Light glass selected</TabsContent>
                      </Tabs>
                    </div>
                    <div className="adoption-row">
                      <span>Slider</span>
                      <div className="adoption-zoom">
                        <ZoomIn aria-hidden />
                        <Slider aria-label="Backdrop zoom" min={100} max={200} value={[zoom]}
                          thumbContent={part} style={{ "--fraction": (zoom - 100) / 100 } as CSSProperties}
                          onValueChange={([value]) => setZoom(value)} />
                        <output>{zoom}%</output>
                      </div>
                    </div>
                    <div className="adoption-row">
                      <label htmlFor="sample-mirror">Switch</label>
                      <div className="adoption-check">
                        <Switch id="sample-mirror" checked={mirror} onCheckedChange={setMirror} thumbContent={part} />
                        <label htmlFor="sample-mirror">Mirror backdrop</label>
                      </div>
                    </div>
                    <div className="adoption-row">
                      <label htmlFor="sample-grid">Checkbox</label>
                      <div className="adoption-check">
                        <Face {...finish} radius={7}>
                          <Checkbox id="sample-grid" checked={grid} onCheckedChange={value => setGrid(value === true)} />
                        </Face>
                        <label htmlFor="sample-grid">Show grid</label>
                      </div>
                    </div>
                    <div className="adoption-row">
                      <span>Sonner</span>
                      <Button className="adoption-toast-trigger" variant="ghost" onClick={showToast}>
                        <Bell aria-hidden />Show toast
                      </Button>
                    </div>
                  </div>
                  <LiquidGlass material={preset === "control" ? "panel" : preset} materialMode={mode}
                    borderRadius={32} width="100%" height="auto" pointerAttraction={false}>
                    <Card className="adoption-card">
                      <div className="adoption-cover"><Artwork {...art} /></div>
                      <CardHeader>
                        <div>
                          <span>Backdrop · {preset}</span>
                          <CardTitle>{title}</CardTitle>
                        </div>
                        <MaterialPicker preset={preset} change={setPreset} />
                      </CardHeader>
                      <CardContent role="group" aria-label="Backdrop">
                        {scenes.map((entry, index) => (
                          <Button key={entry.name} variant="ghost" title={entry.name} aria-label={entry.name}
                            aria-pressed={scene === index} onClick={() => chooseScene(index)}
                            style={{ backgroundImage: entry.image }} />
                        ))}
                      </CardContent>
                    </Card>
                  </LiquidGlass>
                </div>
              </div>
            </GlassMaterial>
          </section>
        </main>
      </div>
      <AdoptionToaster title={title} zoom={zoom} mode={mode} material={preset} />
    </GlassRoot>
  );
}
