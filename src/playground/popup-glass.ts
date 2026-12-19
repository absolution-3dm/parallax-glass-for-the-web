import type { LiquidGlassProps } from "../../registry/liquid-glass/liquid-glass";
import { defaultRefSplay, type StudioSettings } from "../../registry/liquid-glass/studio/studio-settings";

// The surface fill (#171717cc) is independent of the transparent lens tint.
export const popupSurface = {
  borderRadius: 43,
  materialMode: "dark",
  material: { preset: "navigation", fill: "#171717", tint: 0.8 },
  pointerHighlight: true,
} as const satisfies LiquidGlassProps;

// Popups share the preset splay but keep their own blur and lighting.
export const popupSettings: StudioSettings = {
  refThickness: 36.78,
  refDistance: 0.074,
  refFactor: 1.77,
  refSplay: defaultRefSplay,
  refDispersion: 7.92,
  blurRadius: 38,
  shellBlur: 0,
  tintColor: "#ffffff",
  tintOpacity: 0,
  blurEdge: true,
  extraBrightness: 4,
  reflectionStrength: 100,
  reflectionWidth: 3.2,
  reflectionReach: 160,
  glareAngle: 0,
  glareFactor: 40,
  glareRange: 37.97,
  glareHardness: 14.79,
  glareConvergence: 38.3,
  glareOppositeFactor: 61.59,
  refFresnelFactor: 8.14,
  refFresnelRange: 32.83,
  refFresnelHardness: 23.27,
  darkEdgeFactor: 74,
  darkEdgeWidth: 0.3,
  darkEdgeRange: 100,
  darkEdgeFade: 100,
  darkEdgeSoftness: 0.3,
  darkEdgeLighting: 32,
  shadowFactor: 12.22,
  shadowExpand: 7.66,
  shadowX: 0,
  shadowY: -3,
  themeFill: 100,
  saturation: 110,
  selectionStrength: 100,
};

export const panelSettings = { ...popupSettings, blurRadius: 20 };
