import type { GlassMaterialMode, GlassMaterialName } from "../registry/liquid-glass/liquid-glass";
import { siteDefaults, type StudioSettings } from "../registry/liquid-glass/studio/studio-settings";

type StudioSliderKey = Exclude<
  keyof StudioSettings,
  "tintColor" | "blurEdge" | "selectionStrength" | "tintOpacity"
>;

type StudioSection = {
  label: string;
  siteOnly?: boolean;
  sliders: [key: StudioSliderKey, label: string, min?: number, max?: number, step?: number][];
};

// Match the portfolio tuner units. The preview has no segmented selection.
export const studioSections: StudioSection[] = [
  {
    label: "Lens",
    sliders: [
      ["refThickness", "Thickness", 1, 80, 0.01],
      ["refDistance", "Distance", 0, 0.2, 0.001],
      ["refFactor", "Refraction", 1, 4, 0.01],
      ["refSplay", "Splay (%) · Site", 0, 100, 1],
      ["refDispersion", "Dispersion", 0, 50, 0.01],
      ["blurRadius", "Blur radius (px)", 0, 200],
      ["shellBlur", "Shell blur (px) · Site", 0, 8, 0.05],
    ],
  },
  {
    label: "Environment",
    siteOnly: true,
    sliders: [
      ["extraBrightness", "Extra brightness", 0, 4, 0.01],
      ["reflectionStrength", "Reflection (%)"],
      ["reflectionWidth", "Width (px)", 0, 12, 0.05],
      ["reflectionReach", "Reach (px)", 0, 160],
    ],
  },
  {
    label: "Lighting",
    sliders: [
      ["glareAngle", "Angle (°)", -180, 180, 0.01],
      ["glareFactor", "Glare (%)", 0, 120, 0.01],
      ["glareRange", "Range (%)", 0, 100, 0.01],
      ["glareHardness", "Hardness (%)", 0, 100, 0.01],
      ["glareConvergence", "Convergence (%)", 0, 100, 0.01],
      ["glareOppositeFactor", "Opposite (%)", 0, 100, 0.01],
    ],
  },
  {
    label: "Fresnel",
    sliders: [
      ["refFresnelFactor", "Strength (%)", 0, 100, 0.01],
      ["refFresnelRange", "Range (%)", 0, 100, 0.01],
      ["refFresnelHardness", "Hardness (%)", 0, 100, 0.01],
    ],
  },
  {
    label: "Dark edge",
    sliders: [
      ["darkEdgeFactor", "Strength (%)"],
      ["darkEdgeWidth", "Width (px)", 0, 10, 0.1],
      ["darkEdgeRange", "Range (%)"],
      ["darkEdgeFade", "Fade (%)"],
      ["darkEdgeSoftness", "Softness", 0, 5, 0.1],
      ["darkEdgeLighting", "Lighting (%)"],
    ],
  },
  {
    label: "Shadow",
    sliders: [
      ["shadowFactor", "Strength (%)", 0, 100, 0.01],
      ["shadowExpand", "Spread", 2, 100, 0.01],
      ["shadowX", "Horizontal", -20, 20],
      ["shadowY", "Vertical", -20, 20],
    ],
  },
  {
    label: "Theme",
    siteOnly: true,
    sliders: [
      ["themeFill", "Theme fill (%)"],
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

function jsxObject(values: Record<string, string | number | boolean>, indent: string) {
  const lines = Object.entries(values).map(([key, value]) => `${indent}  ${key}: ${JSON.stringify(value)},`);
  return `{{\n${lines.join("\n")}\n${indent}}}`;
}

export function previewCode({
  borderRadius, material, materialMode, pointerHighlight, settings, renderer,
}: PreviewSettings) {
  const overrides = Object.fromEntries(
    Object.entries(settings).filter(([key, value]) => siteDefaults[key as keyof StudioSettings] !== value),
  );
  const stageProps = [];
  if (renderer === "css") stageProps.push('renderer="css"');
  else if (Object.keys(overrides).length) stageProps.push(`settings=${jsxObject(overrides, "      ")}`);

  const glassProps = [
    'width="min(340px, calc(100% - 32px))"',
    "height={180}",
    `borderRadius={${borderRadius}}`,
    `materialMode="${materialMode}"`,
    Object.keys(material).length === 1
      ? `material="${material.preset}"`
      : `material=${jsxObject(material, "        ")}`,
  ];
  if (!pointerHighlight) glassProps.push("pointerHighlight={false}");

  return `import { LiquidGlass } from "@/components/liquid-glass/liquid-glass";
import { LiquidGlassStage } from "@/components/liquid-glass/liquid-glass-stage";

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

export function exportStudioSettings(settings: StudioSettings) {
  const file = new Blob([JSON.stringify(settings, null, 2) + "\n"], { type: "application/json" });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = "glass-studio.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
