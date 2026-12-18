"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CodeXml, Download, X } from "lucide-react";
import { DialRoot, useDialKitController, type DialConfig } from "dialkit";
import "dialkit/styles.css";
import "./customizer.css";
import {
  LiquidGlass,
  resolveGlassMaterial,
  type GlassMaterialMode,
  type GlassMaterialName,
} from "../../registry/liquid-glass/liquid-glass";
import { siteDefaults, studioDefaults, type StudioSettings } from "../../registry/liquid-glass/studio/studio-settings";
import { lensBlur } from "../../registry/liquid-glass/paint/studio-fallback";
import { GlassShellBackdrop } from "../../registry/liquid-glass/compositions/glass-shell-backdrop";
import { downloadPreview, previewCode, studioSections, type PreviewSettings } from "../customizer-params";
import { DialKitControls } from "./dialkit-controls";
import { CodeBlock } from "./code-block";
import { CustomizerDraggableGlass } from "./customizer-draggable-glass";
import { tahoeWallpaper } from "./data";
import { PexelsPicker, type BackgroundPhoto } from "./pexels-picker";
import { useDialKitPopover } from "./dialkit-popover";
import { panelSettings, popupSettings, popupSurface } from "./popup-glass";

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

function matchedBlur(radius: number, ratio = typeof window === "undefined" ? 1 : window.devicePixelRatio) {
  return Math.round(lensBlur(radius, ratio) * 10) / 10;
}

function materialValues(preset: GlassMaterialName, mode: GlassMaterialMode, blur = matchedBlur(siteDefaults.blurRadius)) {
  const { fill, tint } = resolveGlassMaterial(preset, mode);
  return { fill: rgba(fill, tint), "fallback blur (px)": blur };
}

const initial = materialValues("navigation", "dark");
const folders = studioSections.map(({ label, sliders }) => ({
  name: label.toLowerCase(),
  sliders,
}));

function lensValues(settings: StudioSettings) {
  return Object.fromEntries(folders.map(({ name, sliders }) => {
    const group: Record<string, number | string | boolean> = {};
    for (const [key, label] of sliders) group[label] = settings[key];
    if (name === "lens") {
      group.tint = rgba(settings.tintColor, settings.tintOpacity / 100);
      group["blur at rim"] = settings.blurEdge;
    }
    return [name, group];
  }));
}

const optics: Record<string, DialConfig> = {};
for (const { name, sliders } of folders) {
  const group: DialConfig = {};
  for (const [key, label, min = 0, max = 100, step = 1] of sliders) {
    group[label] = [siteDefaults[key], min, max, step];
  }
  if (name === "lens") {
    group.tint = { type: "color", default: rgba(siteDefaults.tintColor, siteDefaults.tintOpacity / 100) };
    group["blur at rim"] = siteDefaults.blurEdge;
  }
  optics[name] = group;
}

const config = {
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
    "fallback blur (px)": [initial["fallback blur (px)"], 0, 67, 0.1],
  },
  background: {
    wallpaper: {
      type: "image", default: tahoeWallpaper,
      options: [
        { value: tahoeWallpaper, label: "Tahoe" },
        { value: "/images/hero-titanium.webp", label: "Titanium" },
        { value: "/images/hero-bg.jpg", label: "Hero" },
        ...["Pointer", "Chroma", "Edge", "Refraction", "Shape", "Blur", "Sphere"].map((label, i) => ({
          label, value: `/images/Carousel%20Background/0${i + 1}-${label.toLowerCase()}.png`,
        })),
      ],
    },
    pexels: { type: "action", label: "Browse Pexels" },
  },
  ...optics,
  settings: {
    site: { type: "action", label: "Site defaults" },
    studio: { type: "action", label: "Studio defaults" },
    view: { type: "action", label: "View JSX" },
  },
} satisfies DialConfig;

function readSettings(values: Record<string, unknown>) {
  const settings = { ...siteDefaults };
  for (const { name, sliders } of folders) {
    const group = values[name] as Record<string, number>;
    for (const [key, label] of sliders) settings[key] = group[label];
  }
  const lens = values.lens as { tint: string; "blur at rim": boolean };
  const tint = splitColor(lens.tint);
  settings.tintColor = tint.hex;
  settings.tintOpacity = Math.round(tint.opacity * 100);
  settings.blurEdge = lens["blur at rim"];
  return settings;
}

function PreviewCodeDialog({ preview, onClose }: { preview: PreviewSettings; onClose: () => void }) {
  const code = previewCode(preview);
  const dialog = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);

  useLayoutEffect(() => {
    dialog.current?.showModal();
  }, []);

  // Keep the top layer, keyboard focus and glass stage until the panel settles.
  async function dismiss() {
    const node = dialog.current;
    if (!node?.open || node.classList.contains("is-closing")) return;
    node.classList.add("is-closing");
    const transitions = node.querySelector(".glass-surface")?.getAnimations() ?? [];
    await Promise.allSettled(transitions.map(animation => animation.finished));
    node.close();
  }

  return (
    <dialog
      ref={dialog}
      className="customizer-code"
      aria-label="Preview JSX"
      onClose={onClose}
      onPointerDown={event => { pressedOutside.current = event.target === event.currentTarget; }}
      onClick={event => {
        if (pressedOutside.current && event.target === event.currentTarget) void dismiss();
      }}
    >
      <LiquidGlass {...popupSurface} width="100%" height="auto" pointerAttraction={false}>
        <CodeBlock
          label="JSX"
          showMeta={false}
          code={code}
          headerControl={
            <>
              <CodeXml size={18} aria-hidden />
              <span>GlassPreview.tsx</span>
            </>
          }
          headerEnd={
            <>
              <button type="button" className="customizer-code__download" aria-label="Download GlassPreview.tsx"
                title="Download GlassPreview.tsx" onClick={() => downloadPreview("GlassPreview.tsx", code)}>
                <Download size={15} aria-hidden /> TSX
              </button>
              <button type="button" className="customizer-code__download" aria-label="Download settings JSON"
                title="Download glass-studio.json" onClick={() => downloadPreview("glass-studio.json", JSON.stringify(preview.settings, null, 2))}>
                <Download size={15} aria-hidden /> JSON
              </button>
              <button type="button" className="customizer-code__close" aria-label="Close" onClick={dismiss}>
                <X size={18} aria-hidden />
              </button>
            </>
          }
        />
      </LiquidGlass>
    </dialog>
  );
}

export function CustomizeShowcase({ backLink }: { backLink: ReactNode }) {
  const [browse, setBrowse] = useState(false);
  const [photos, setPhotos] = useState<BackgroundPhoto[]>([]);
  const [showCode, setShowCode] = useState(false);
  const [renderer, setRenderer] = useState<"css" | "webgl">("css");
  const [tip, setTip] = useState<HTMLElement | null>(null);
  const { panel, popover, panelHost } = useDialKitPopover(renderer);
  const { values, setValues } = useDialKitController("Liquid Glass", config, {
    persist: false,
    onAction(action) {
      if (action === "background.pexels") setBrowse(true);
      if (action === "settings.view") setShowCode(true);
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
  // A CSS edit overrides the conversion until the next lens edit.
  const [density, setDensity] = useState(() => typeof window === "undefined" ? 1 : window.devicePixelRatio);
  useLayoutEffect(() => {
    const sync = () => setDensity(window.devicePixelRatio);
    sync();
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, []);

  const radius = settings.blurRadius;
  const linkedBlur = matchedBlur(radius, density);
  const last = useRef({ preset, materialMode, fill, blur, linkedBlur, radius });
  const edits = useRef<Partial<Record<GlassMaterialMode, { fill: string; blur?: number }>>>({});
  useLayoutEffect(() => {
    const previous = last.current;
    last.current = { preset, materialMode, fill, blur, linkedBlur, radius };
    if (preset !== previous.preset) edits.current = {};
    const changedMode = preset !== previous.preset || materialMode !== previous.materialMode;
    // A Dial Kit version can restore the preset and its edited material together.
    if (changedMode && previous.fill === fill && previous.blur === blur) {
      const edit = edits.current[materialMode];
      setValues({ surface: edit ? { fill: edit.fill, "fallback blur (px)": edit.blur ?? linkedBlur }
        : materialValues(preset, materialMode, linkedBlur) });
    } else if ((radius !== previous.radius && blur === previous.blur) ||
      (linkedBlur !== previous.linkedBlur && blur === previous.linkedBlur)) {
      setValues({ surface: { "fallback blur (px)": linkedBlur } });
    } else {
      edits.current[materialMode] = { fill, blur: blur === linkedBlur ? undefined : blur };
    }
  }, [preset, materialMode, fill, blur, linkedBlur, radius, setValues]);

  const base = resolveGlassMaterial(preset, materialMode);
  const { hex, opacity } = splitColor(surface.fill);
  const tint = Math.round(opacity * 100) / 100;
  const preview: PreviewSettings = {
    material: {
      preset,
      ...(hex !== base.fill && { fill: hex }),
      ...(tint !== base.tint && { tint }),
      ...(blur !== linkedBlur && { blur }),
    },
    materialMode,
    pointerHighlight: surface.pointerHighlight,
    borderRadius: surface["radius (px)"],
    renderer: surface["fallback only"] ? "css" : "auto",
    settings,
  };

  const credit = photos.find(photo => photo.image === values.background.wallpaper);
  const toolbar = (
    <div className="customizer-toolbar" data-glass-ink="32">
      {backLink}
      {credit && <a className="pexels-credit" href={credit.url} target="_blank" rel="noreferrer">{credit.photographer && `${credit.photographer} · `}Pexels ↗</a>}
    </div>
  );
  return (
    <div className="customizer-layout">
      <CustomizerDraggableGlass
        {...preview}
        toolbar={toolbar}
        backgroundImage={values.background.wallpaper}
        panel={<div className="customizer-panel-host" ref={panelHost} />}
        popover={popover ?? tip}
        onRendererChange={setRenderer}
      >
        {/* Keep Dial Kit's native floating panel and version menu. */}
        <DialRoot versions="menu" theme="dark" defaultOpen productionEnabled />
        {panel && <DialKitControls panel={panel} fallback={renderer === "css" || preview.renderer === "css"}
          automatic={renderer === "css" && preview.renderer === "auto"} popup={popover} onTip={setTip} />}
        {panel && createPortal(<>
          <GlassShellBackdrop material={popupSurface.material} fallbackSettings={panelSettings} />
          {/* Keep the filter in the panel's drawable. Blur only the rows behind
              its sticky header, then pass through the rest at full resolution. */}
          <svg width="0" height="0" aria-hidden="true" style={{ position: "absolute" }}>
            <filter id="customizer-header-blur" colorInterpolationFilters="sRGB">
              <feGaussianBlur in="SourceGraphic" stdDeviation="10" result="blurred" />
              <feOffset in="SourceGraphic" result="sharp" />
              <feMerge>
                <feMergeNode in="blurred" />
                <feMergeNode in="sharp" />
              </feMerge>
            </filter>
          </svg>
        </>, panel)}
        {popover && createPortal(<GlassShellBackdrop material={popupSurface.material} fallbackSettings={popupSettings} />, popover)}
        {browse && <PexelsPicker onClose={() => setBrowse(false)} onPick={photo => {
          setPhotos(previous => [photo, ...previous.filter(item => item.id !== photo.id)]);
          setValues({ background: { wallpaper: photo.image } });
          setBrowse(false);
        }} />}
        {showCode && <PreviewCodeDialog preview={preview} onClose={() => setShowCode(false)} />}
      </CustomizerDraggableGlass>
    </div>
  );
}
