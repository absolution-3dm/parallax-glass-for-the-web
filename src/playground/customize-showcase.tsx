"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { DialRoot, useDialKitController, type DialConfig } from "dialkit";
import "dialkit/styles.css";
import {
  resolveGlassMaterial,
  type GlassMaterialMode,
  type GlassMaterialName,
} from "../../registry/liquid-glass/liquid-glass";
import { siteDefaults, studioDefaults, type StudioSettings } from "../../registry/liquid-glass/studio/studio-settings";
import { exportStudioSettings, previewCode, studioSections, type PreviewSettings } from "../customizer-params";
import { CodeBlock } from "./code-block";
import { CustomizerDraggableGlass } from "./customizer-draggable-glass";

const presets = {
  navigation: "Navigation",
  control: "Control",
  panel: "Panel",
  ultraThin: "Ultra thin",
  thin: "Thin",
  regular: "Regular",
  thick: "Thick",
  ultraThick: "Ultra thick",
} satisfies Partial<Record<GlassMaterialName, string>>;

function rgba(hex: string, opacity: number) {
  return hex + Math.round(opacity * 255).toString(16).padStart(2, "0");
}

// Dial Kit also accepts Display P3 and OKLCH. The registry needs sRGB hex.
function splitColor(value: string) {
  if (/^#[a-f\d]{6}([a-f\d]{2})?$/i.test(value)) {
    return { hex: value.slice(0, 7), opacity: parseInt(value.slice(7) || "ff", 16) / 255 };
  }
  const swatch = document.createElement("canvas");
  swatch.width = swatch.height = 1;
  const ctx = swatch.getContext("2d")!;
  ctx.fillStyle = value;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
  return { hex: "#" + [r, g, b].map(n => n.toString(16).padStart(2, "0")).join(""), opacity: a / 255 };
}

function materialValues(preset: GlassMaterialName, mode: GlassMaterialMode) {
  const { fill, tint, blur } = resolveGlassMaterial(preset, mode);
  return { fill: rgba(fill, tint), "fallback blur (px)": blur };
}

const initial = materialValues("navigation", "dark");
const folders = studioSections.map(({ label, siteOnly, sliders }) => ({
  name: label.toLowerCase() + (siteOnly ? " · site" : ""),
  sliders,
}));

function lensValues(settings: StudioSettings) {
  return Object.fromEntries(folders.map(({ name, sliders }) => {
    const group: Record<string, number | string | boolean> = {};
    for (const [key, label] of sliders) group[label] = settings[key];
    if (name === "lens") {
      group.tint = rgba(settings.tintColor, settings.tintOpacity / 100);
      group.blurEdge = settings.blurEdge;
    }
    return [name, group];
  }));
}

const optics: Record<string, DialConfig> = {};
for (const { name, sliders } of folders) {
  const group: DialConfig = { _collapsed: name !== "lens" };
  for (const [key, label, min = 0, max = 100, step = 1] of sliders) {
    group[label] = [siteDefaults[key], min, max, step];
  }
  if (name === "lens") {
    group.tint = { type: "color", default: rgba(siteDefaults.tintColor, siteDefaults.tintOpacity / 100) };
    group.blurEdge = siteDefaults.blurEdge;
  }
  optics[name] = group;
}

const config = {
  viewCode: { type: "action", label: "View JSX" },
  preset: {
    type: "select", default: "navigation",
    options: Object.entries(presets).map(([value, label]) => ({ value, label })),
  },
  surface: {
    lightMode: false,
    pointerHighlight: true,
    "fallback only": false,
    "radius (px)": [36, 0, 90, 1],
    fill: { type: "color", default: initial.fill },
    "fallback blur (px)": [initial["fallback blur (px)"], 0, 12, 0.1],
  },
  ...optics,
  settings: {
    site: { type: "action", label: "Site defaults" },
    studio: { type: "action", label: "Studio defaults" },
    export: { type: "action", label: "Export JSON" },
  },
} satisfies DialConfig;

function readSettings(values: Record<string, unknown>) {
  const settings = { ...siteDefaults };
  for (const { name, sliders } of folders) {
    const group = values[name] as Record<string, number>;
    for (const [key, label] of sliders) settings[key] = group[label];
  }
  const lens = values.lens as { tint: string; blurEdge: boolean };
  const tint = splitColor(lens.tint);
  settings.tintColor = tint.hex;
  settings.tintOpacity = Math.round(tint.opacity * 100);
  settings.blurEdge = lens.blurEdge;
  return settings;
}

export function CustomizeShowcase() {
  const [activeRenderer, setActiveRenderer] = useState<"webgl" | "css">("css");
  const dialog = useRef<HTMLDialogElement>(null);
  const { values, setValues } = useDialKitController("Liquid Glass", config, {
    persist: false,
    onAction(action) {
      if (action === "viewCode") dialog.current?.showModal();
      if (action === "settings.export") exportStudioSettings(settings);
      if (action === "settings.site") setValues(lensValues(siteDefaults));
      if (action === "settings.studio") setValues(lensValues(studioDefaults));
    },
  });
  const { surface } = values;
  const preset = values.preset as GlassMaterialName;
  const materialMode = surface.lightMode ? "light" : "dark";
  const settings = readSettings(values);

  // Keep per-theme edits when switching modes. A new preset starts fresh.
  const blur = surface["fallback blur (px)"];
  const fill = surface.fill;
  const last = useRef({ preset, materialMode, fill, blur });
  const edits = useRef<Partial<Record<GlassMaterialMode, typeof initial>>>({});
  useLayoutEffect(() => {
    const previous = last.current;
    last.current = { preset, materialMode, fill, blur };
    if (preset !== previous.preset) edits.current = {};
    const changedMode = preset !== previous.preset || materialMode !== previous.materialMode;
    // A Dial Kit version can restore the preset and its edited material together.
    if (changedMode && previous.fill === fill && previous.blur === blur) {
      setValues({ surface: edits.current[materialMode] ?? materialValues(preset, materialMode) });
    } else {
      edits.current[materialMode] = { fill, "fallback blur (px)": blur };
    }
  }, [preset, materialMode, fill, blur, setValues]);

  const base = resolveGlassMaterial(preset, materialMode);
  const { hex, opacity } = splitColor(surface.fill);
  const tint = Math.round(opacity * 100) / 100;
  const preview: PreviewSettings = {
    material: {
      preset,
      ...(hex !== base.fill && { fill: hex }),
      ...(tint !== base.tint && { tint }),
      ...(blur !== base.blur && { blur }),
    },
    materialMode,
    pointerHighlight: surface.pointerHighlight,
    borderRadius: surface["radius (px)"],
    renderer: surface["fallback only"] ? "css" : "auto",
    settings,
  };

  return (
    <div className="customizer-layout">
      <header className="customizer-seo-copy">
        <p>React component generator</p>
        <h1>Liquid Glass Customizer</h1>
        <span>Drag the lens to test your settings. Choose View JSX to copy the React code or Export JSON to save the settings.</span>
      </header>
      <CustomizerDraggableGlass {...preview} activeRenderer={activeRenderer} onRendererChange={setActiveRenderer} />
      <aside className="customizer-controls" aria-label="Glass settings">
        {/* Use the native menu to avoid capturing the page for version thumbnails. */}
        <DialRoot mode="inline" versions="menu" theme="dark" defaultOpen productionEnabled />
      </aside>
      <dialog ref={dialog} className="customizer-code" aria-label="Preview JSX">
        <CodeBlock label="JSX" code={previewCode(preview)}
          headerControl={<button type="button" onClick={() => dialog.current?.close()}>Close</button>} />
      </dialog>
    </div>
  );
}
