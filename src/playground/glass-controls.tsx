"use client";

import { useState, useEffect } from "react";
import { Aperture, Dices, Moon, RotateCcw, Sun, ZoomIn } from "lucide-react";
import { GlassRoot } from "../../registry/liquid-glass/glass-root";
import { Button } from "../../registry/liquid-glass/button";
import { IconButton } from "../../registry/liquid-glass/icon-button";
import { Slider } from "../../registry/liquid-glass/slider";
import { Switch } from "../../registry/liquid-glass/switch";
import { SegmentedControl } from "../../registry/liquid-glass/segmented-control";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../registry/liquid-glass/tab-bar";
import { CodeBlock } from "./code-block";
import { useGlassSupport } from "./glass-support";
import { tahoeWallpaper } from "./data";
import { SITE_ORIGIN } from "../seo";

const scenes = [
  { label: "Tahoe", value: "lake", background: `url("${tahoeWallpaper}")` },
  { label: "Prism", value: "prism", background: 'url("/images/Carousel Background/02-chroma.png")' },
  { label: "Stripes", value: "stripes", background: "repeating-linear-gradient(45deg, #142364 0 17px, #fff 17px 34px)" },
];
const adjustments = [
  { key: "zoom", label: "Zoom", icon: ZoomIn, min: 100, max: 200, unit: "%" },
  { key: "light", label: "Light", icon: Sun, min: 30, max: 150, unit: "%" },
  { key: "hue", label: "Hue", icon: Aperture, min: 0, max: 360, unit: "°" },
] as const;
const defaults = { zoom: 125, light: 100, hue: 0 };

export function GlassControls() {
  const [scene, setScene] = useState("lake");
  const [dark, setDark] = useState(true);
  const [css, setCss] = useState(false);
  const [mode, setMode] = useState("css");
  const { failed, ...support } = useGlassSupport(setMode);
  const [values, setValues] = useState(defaults);
  const materialMode = dark ? "dark" : "light";
  const [origin, setOrigin] = useState(SITE_ORIGIN);
  useEffect(() => setOrigin(window.location.origin), []);
  return (
    <section id="controls" className="content-section pg-preview">
      <div className="pg-preview-title">
        <h2>Glass controls</h2>
        <label>
          <input type="checkbox" checked={css} onChange={event => {
            setMode("css");
            setCss(event.target.checked);
          }} />
          Force CSS
        </label>
      </div>
      <GlassRoot quality={css || failed ? "css" : "auto"} {...support}>
        <div className="pg-preview-scene">
          <div className="pg-preview-background" aria-hidden>
            <div style={{
              height: "100%",
              background: scenes.find(item => item.value === scene)?.background + " center / cover",
              transform: `scale(${values.zoom / 100})`,
              filter: `brightness(${values.light}%) hue-rotate(${values.hue}deg)`,
            }} />
          </div>
          <div className="pg-preview-content">
            <div className="pg-preview-top">
              <label>
                <span><Moon aria-hidden size={16} /> Dark</span>
                <Switch checked={dark} onCheckedChange={setDark} materialMode={materialMode} />
              </label>
              <span>{css || failed || mode === "css" ? "CSS" : "WebGL 2"}</span>
            </div>
            <SegmentedControl
              aria-label="Wallpaper" items={scenes} itemWidth={78} value={scene}
              onValueChange={setScene} materialMode={materialMode}
            />
            <Tabs defaultValue="zoom" className="pg-preview-tabs">
              <TabsList aria-label="Adjust wallpaper" materialMode={materialMode}>
                {adjustments.map(({ key, label, icon: Icon }) => (
                  <TabsTrigger key={key} value={key}><Icon aria-hidden />{label}</TabsTrigger>
                ))}
              </TabsList>
              {adjustments.map(({ key, label, min, max, unit }) => (
                <TabsContent value={key} key={key}>
                  <Slider
                    aria-label={label} min={min} max={max} value={[values[key]]}
                    materialMode={materialMode} onValueChange={([value]) => setValues({ ...values, [key]: value })}
                  />
                  <output>{values[key]}{unit}</output>
                </TabsContent>
              ))}
            </Tabs>
            <div className="pg-preview-actions">
              <Button materialMode={materialMode} onClick={() => setValues({
                zoom: 100 + Math.round(Math.random() * 100), light: 70 + Math.round(Math.random() * 50),
                hue: Math.round(Math.random() * 360),
              })}><Dices aria-hidden /> Randomize</Button>
              <IconButton aria-label="Reset adjustments" materialMode={materialMode} onClick={() => setValues(defaults)}>
                <RotateCcw aria-hidden />
              </IconButton>
            </div>
          </div>
        </div>
      </GlassRoot>
      <p className="content-note">
        Choose a wallpaper, then drag the slider or use the arrow keys.{" "}
        <a href="/auto">Try automatic glass rendering</a> in a full-page demo.
        To install these six controls, merge this entry into <code>registries</code> in <code>components.json</code>.
      </p>
      <CodeBlock label="Registry" language="bash" code={`"@parallax": "${origin}/r/{name}.json"`} />
      <CodeBlock label="Install controls" language="bash" code={"npx shadcn@latest add @parallax/button @parallax/icon-button @parallax/switch @parallax/slider @parallax/segmented-control @parallax/tab-bar"} />
    </section>
  );
}
