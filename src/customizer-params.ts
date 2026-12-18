import type { GlassMaterialMode, GlassMaterialName } from "../registry/liquid-glass/liquid-glass";
import { siteDefaults, type StudioSettings } from "../registry/liquid-glass/studio/studio-settings";

type StudioSliderKey = Exclude<
  keyof StudioSettings,
  "tintColor" | "blurEdge" | "selectionStrength" | "tintOpacity"
>;

type StudioSection = {
  label: string;
  sliders: [key: StudioSliderKey, label: string, min?: number, max?: number, step?: number][];
};

// Match the portfolio tuner units. The preview has no segmented selection.
export const studioSections: StudioSection[] = [
  {
    label: "Lens",
    sliders: [
      ["refThickness", "Bevel depth (px)", 1, 80, 0.01],
      ["refDistance", "Backdrop distance", 0, 0.2, 0.001],
      ["refFactor", "Refractive index", 1, 4, 0.01],
      ["refSplay", "Ray spread (%)", 0, 100, 1],
      ["refDispersion", "Color separation", 0, 50, 0.01],
      ["blurRadius", "Background blur (px)", 0, 200],
      ["shellBlur", "Glass softness (px)", 0, 8, 0.05],
    ],
  },
  {
    label: "Reflections",
    sliders: [
      ["extraBrightness", "Extra brightness", 0, 4, 0.01],
      ["reflectionStrength", "Strength (%)"],
      ["reflectionWidth", "Rim width (px)", 0, 12, 0.05],
      ["reflectionReach", "Sample distance (px)", 0, 160],
    ],
  },
  {
    label: "Highlights",
    sliders: [
      ["glareAngle", "Light angle (°)", -180, 180, 0.01],
      ["glareFactor", "Brightness (%)", 0, 120, 0.01],
      ["glareRange", "Width (%)", 0, 100, 0.01],
      ["glareHardness", "Focus (%)", 0, 100, 0.01],
      ["glareConvergence", "Concentration (%)", 0, 100, 0.01],
      ["glareOppositeFactor", "Opposite light (%)", 0, 100, 0.01],
    ],
  },
  {
    label: "Edge glow",
    sliders: [
      ["refFresnelFactor", "Strength (%)", 0, 100, 0.01],
      ["refFresnelRange", "Width (%)", 0, 100, 0.01],
      ["refFresnelHardness", "Focus (%)", 0, 100, 0.01],
    ],
  },
  {
    label: "Dark edge",
    sliders: [
      ["darkEdgeFactor", "Darkness (%)"],
      ["darkEdgeWidth", "Width (px)", 0, 10, 0.1],
      ["darkEdgeRange", "Coverage (%)"],
      ["darkEdgeFade", "Fade (%)"],
      ["darkEdgeSoftness", "Softness (px)", 0, 5, 0.1],
      ["darkEdgeLighting", "Light influence (%)"],
    ],
  },
  {
    label: "Shadow",
    sliders: [
      ["shadowFactor", "Strength (%)", 0, 100, 0.01],
      ["shadowExpand", "Spread (px)", 2, 100, 0.01],
      ["shadowX", "Offset X (px)", -20, 20],
      ["shadowY", "Offset Y (px)", -20, 20],
    ],
  },
  {
    label: "Color",
    sliders: [
      ["themeFill", "Material fill (%)"],
      ["saturation", "Saturation (%)", 0, 200],
    ],
  },
];

export type PreviewSettings = {
  borderRadius: number;
  material: { preset: GlassMaterialName; blur?: number; tint?: number; fill?: string };
  materialMode: GlassMaterialMode;
  pointerHighlight: boolean;
  settings: StudioSettings;
  renderer: "auto" | "css";
};

function objectLiteral(values: Record<string, string | number | boolean>, indent: string) {
  const lines = Object.entries(values).map(([key, value]) => `${indent}  ${key}: ${JSON.stringify(value)},`);
  return `{\n${lines.join("\n")}\n${indent}}`;
}

export function previewCode({
  borderRadius, material, materialMode, pointerHighlight, settings, renderer,
}: PreviewSettings) {
  const overrides = Object.fromEntries(
    Object.entries(settings).filter(([key, value]) => siteDefaults[key as keyof StudioSettings] !== value),
  );
  const stageProps = [];
  if (renderer === "css") stageProps.push('renderer="css"');
  else stageProps.push("settings={settings}");

  const glassProps = [
    'width="min(340px, calc(100% - 32px))"',
    "height={180}",
    `borderRadius={${borderRadius}}`,
    "fallbackSettings={settings}",
    `materialMode="${materialMode}"`,
    Object.keys(material).length === 1
      ? `material="${material.preset}"`
      : `material={${objectLiteral(material, "        ")}}`,
  ];
  if (!pointerHighlight) glassProps.push("pointerHighlight={false}");

  return `import { LiquidGlass } from "@/components/liquid-glass/liquid-glass";
import { LiquidGlassStage } from "@/components/liquid-glass/liquid-glass-stage";

const settings = ${Object.keys(overrides).length ? objectLiteral(overrides, "") : "{}"};

export function GlassPreview() {
  return (
    <LiquidGlassStage
      style={{ height: 320, display: "grid", placeItems: "center" }}${stageProps.map(prop => "\n      " + prop).join("")}
      backdrop={
        <div style={{
          height: "100%",
          background: "repeating-linear-gradient(125deg, #151035, " +
            "#716be9 68px, #fda77a 90px, #151035 128px)",
        }} />
      }
    >
      <LiquidGlass
        ${glassProps.join("\n        ")}
      />
    </LiquidGlassStage>
  );
}`;
}

export function downloadPreview(filename: "GlassPreview.tsx" | "glass-studio.json", content: string) {
  const file = new Blob([content + "\n"], { type: filename.endsWith(".json") ? "application/json" : "text/plain" });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
