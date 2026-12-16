"use client";

import { useState, type ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  CodeIcon,
  ColorsIcon,
  CpuIcon,
  DropletIcon,
  Layers01Icon,
  SlidersHorizontalIcon,
  SparklesIcon,
} from "@hugeicons/core-free-icons";
import {
  resolveGlassMaterial,
  type GlassMaterialMode,
  type GlassMaterialName,
  type GlassMaterialParams,
} from "../../registry/liquid-glass/liquid-glass";
import { siteDefaults, studioDefaults } from "../../registry/liquid-glass/studio/studio-settings";
import { GlassSlider } from "../components/glass-slider";
import { CustomizeColorField } from "../components/customize-color-field";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { exportStudioSettings, previewCode, studioSections } from "../customizer-params";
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

function SectionSummary({
  icon,
  children,
}: {
  icon: typeof DropletIcon;
  children: ReactNode;
}) {
  return (
    <summary className="customizer-section__summary">
      <span className="customizer-section__summary-label">
        <HugeiconsIcon icon={icon} size={14} color="currentColor" strokeWidth={1.75} aria-hidden />
        <span>{children}</span>
      </span>
    </summary>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="customizer-toggle">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.currentTarget.checked)}
      />
    </label>
  );
}

export function CustomizeShowcase() {
  const [preset, setPreset] = useState<GlassMaterialName>("navigation");
  const [materialMode, setMaterialMode] = useState<GlassMaterialMode>("dark");
  const [overrides, setOverrides] = useState<Partial<Record<GlassMaterialMode, Partial<GlassMaterialParams>>>>({});
  const [borderRadius, setBorderRadius] = useState(36);
  const [pointerHighlight, setPointerHighlight] = useState(true);
  const [settings, setSettings] = useState(siteDefaults);
  const [renderer, setRenderer] = useState<"auto" | "css">("auto");
  const [activeRenderer, setActiveRenderer] = useState<"webgl" | "css">("css");

  const material = { preset, ...overrides[materialMode] };
  const { blur, tint, fill } = resolveGlassMaterial(material, materialMode);
  const preview = { borderRadius, material, materialMode, pointerHighlight, settings, renderer };
  const updateMaterial = (patch: Partial<GlassMaterialParams>) => {
    setOverrides(current => ({
      ...current,
      [materialMode]: { ...current[materialMode], ...patch },
    }));
  };
  const webgl = renderer === "auto" && activeRenderer === "webgl";
  const fillDisabled = webgl && settings.themeFill === 0;
  const shellBlurControl = (
    <GlassSlider
      label="Shell blur"
      value={settings.shellBlur}
      max={8}
      step={0.05}
      display={`${settings.shellBlur} px`}
      onChange={(shellBlur) => setSettings(current => ({ ...current, shellBlur }))}
    />
  );

  return (
    <div className="customizer-layout">
      <header className="customizer-seo-copy">
        <p>Interactive React tool</p>
        <h1>Liquid Glass Customizer</h1>
        <span>
          Drag the lens across the scene. Compare light and dark glass,
          adjust the reflections, then copy the JSX.
        </span>
      </header>
      <CustomizerDraggableGlass
        {...preview}
        activeRenderer={activeRenderer}
        onRendererChange={setActiveRenderer}
      />

      <div className="customizer-controls">
        <Tabs className="customizer-tabs" defaultValue="controls">
          <TabsList className="customizer-tabs__list" aria-label="Customize panel view">
            <TabsTrigger className="customizer-tabs__trigger" value="controls">
              <HugeiconsIcon icon={SlidersHorizontalIcon} size={14} strokeWidth={1.75} aria-hidden />
              Controls
            </TabsTrigger>
            <TabsTrigger className="customizer-tabs__trigger" value="jsx">
              <HugeiconsIcon icon={CodeIcon} size={14} strokeWidth={1.75} aria-hidden />
              JSX
            </TabsTrigger>
          </TabsList>

          <TabsContent className="customizer-tabs__content" value="controls">
            <div className="customizer-select">
              <label className="customizer-select__label customizer-label-with-icon" htmlFor="customizer-preset">
                <HugeiconsIcon icon={Layers01Icon} size={14} strokeWidth={1.75} aria-hidden />
                Preset
              </label>
              <Select
                value={preset}
                onValueChange={(value) => {
                  setPreset(value as GlassMaterialName);
                  setOverrides({});
                }}
              >
                <SelectTrigger id="customizer-preset" className="customizer-select__trigger w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="customizer-select__content" position="popper" align="start">
                  {Object.entries(presets).map(([name, label]) => (
                    <SelectItem key={name} value={name} className="customizer-select__item">
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <details className="customizer-section" open>
              <SectionSummary icon={DropletIcon}>Surface</SectionSummary>
              <Toggle
                label="Light mode"
                checked={materialMode === "light"}
                onChange={(light) => setMaterialMode(light ? "light" : "dark")}
              />
              <Toggle label="Pointer highlight" checked={pointerHighlight} onChange={setPointerHighlight} />
              <Toggle
                label="CSS only"
                checked={renderer === "css"}
                onChange={(css) => setRenderer(css ? "css" : "auto")}
              />
              <div className="customizer-sliders">
                <GlassSlider
                  label="Radius"
                  value={borderRadius}
                  min={0}
                  max={90}
                  display={`${borderRadius} px`}
                  onChange={setBorderRadius}
                />
                {webgl ? shellBlurControl : (
                  <GlassSlider
                    label="CSS blur"
                    value={blur}
                    max={12}
                    step={0.1}
                    display={`${blur} px`}
                    onChange={(blur) => updateMaterial({ blur })}
                  />
                )}
                {fillDisabled && (
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Raise Theme fill in WebGL settings to see the surface color.
                  </p>
                )}
                <GlassSlider
                  label="Fill opacity"
                  disabled={fillDisabled}
                  value={tint}
                  max={1}
                  step={0.01}
                  display={`${Math.round(tint * 100)}%`}
                  onChange={(tint) => updateMaterial({ tint })}
                />
                <CustomizeColorField
                  label="Fill"
                  disabled={fillDisabled}
                  icon={ColorsIcon}
                  value={fill}
                  onChange={(fill) => updateMaterial({ fill })}
                />
              </div>
            </details>

            {renderer === "auto" && (
              <>
                <div className="customizer-section">
                  <span className="customizer-label-with-icon customizer-select__label">
                    <HugeiconsIcon icon={CpuIcon} size={14} strokeWidth={1.75} aria-hidden />
                    WebGL settings
                  </span>
                  {!webgl && (
                    <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                      This browser is showing CSS glass. The JSX includes your WebGL
                      settings for browsers with HTML-in-Canvas and WebGL 2.
                    </p>
                  )}
                  <div className="customizer-actions">
                    <button className="customizer-tabs__trigger" type="button" onClick={() => setSettings(siteDefaults)}>
                      Site defaults
                    </button>
                    <button className="customizer-tabs__trigger" type="button" onClick={() => setSettings(studioDefaults)}>
                      Studio defaults
                    </button>
                    <button className="customizer-tabs__trigger" type="button" onClick={() => exportStudioSettings(settings)}>
                      Export JSON
                    </button>
                  </div>
                </div>

                {studioSections.map(({ label, sliders }) => (
                  <details className="customizer-section" key={label} open={label === "Lens"}>
                    <SectionSummary icon={SparklesIcon}>{label}</SectionSummary>
                    <div className="customizer-sliders">
                      {sliders.map(([key, name, min, max, step]) => (
                        <GlassSlider
                          key={key}
                          label={name}
                          value={settings[key]}
                          min={min}
                          max={max}
                          step={step}
                          onChange={(value) => setSettings(current => ({ ...current, [key]: value }))}
                        />
                      ))}
                      {label === "Theme" && !webgl && shellBlurControl}
                      {label === "Lens" && (
                        <>
                          <CustomizeColorField
                            label="Tint"
                            icon={ColorsIcon}
                            value={settings.tintColor}
                            onChange={(tintColor) => setSettings(current => ({ ...current, tintColor }))}
                          />
                          <Toggle
                            label="Blur edge"
                            checked={settings.blurEdge}
                            onChange={(blurEdge) => setSettings(current => ({ ...current, blurEdge }))}
                          />
                        </>
                      )}
                    </div>
                  </details>
                ))}
              </>
            )}
          </TabsContent>

          <TabsContent className="customizer-tabs__content customizer-tabs__content--code" value="jsx">
            <CodeBlock label="JSX" code={previewCode(preview)} language="tsx" />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
