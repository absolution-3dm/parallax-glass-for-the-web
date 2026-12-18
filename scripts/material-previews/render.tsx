// Offline artwork for the material examples. Only Vite's
// development server loads this scene. The website ships just the images.
import { MousePointer2 } from "lucide-react";
import { createRoot } from "react-dom/client";
import { LiquidGlass, type GlassMaterialInput } from "../../registry/liquid-glass/liquid-glass";
import { LiquidGlassStage } from "../../registry/liquid-glass/liquid-glass-stage";
import type { StudioSettings } from "../../registry/liquid-glass/studio/studio-settings";
import "../../src/playground.css";
import "./lights.css";

const scenes: Record<string, {
  material: GlassMaterialInput;
  settings: Partial<StudioSettings>;
  radius?: number;
  background?: string;
}> = {
  pointer: {
    material: { preset: "control", tint: 0.32 },
    settings: {},
    background: "03-edge.png",
  },
  dispersion: {
    material: "thin",
    settings: { refThickness: 38, refDispersion: 26, blurRadius: 1, reflectionStrength: 0, glareFactor: 62 },
  },
  reflections: {
    material: { preset: "control", tint: 0.35 },
    settings: { reflectionWidth: 12, glareFactor: 36, refDistance: 0.022, refDispersion: 0 },
  },
  refraction: {
    material: "regular",
    settings: { refThickness: 44, refDistance: 0.078, refDispersion: 0, reflectionStrength: 0, blurRadius: 1 },
  },
  splay: {
    material: "thin",
    radius: 28,
    settings: { refSplay: 100, refThickness: 36, refDistance: 0.045, refDispersion: 0, blurRadius: 1 },
  },
  blur: {
    material: { preset: "panel", blur: 8, tint: 0.5, fill: "#15233d" },
    settings: { blurRadius: 32, tintOpacity: 18, tintColor: "#487aff" },
    background: "06-blur.png",
  },
};

const name = location.search.slice(1) || "dispersion";
const scene = scenes[name];
const background = scene.background ? (
  <img className="showcase-card__scene" src={`/images/Carousel Background/${scene.background}`} alt="" />
) : (
  <div className={`optics-scene optics-scene--${name}`} />
);

createRoot(document.getElementById("art")!).render(
  <LiquidGlassStage
    decorativeBackdrop
    style={{ width: "100vw", height: "100vh" }}
    settings={scene.settings}
    backdrop={<>{background}<div className="showcase-card__veil" /></>}
  >
    <div className="showcase-card__stage">
      <LiquidGlass width={250} height={128} borderRadius={scene.radius ?? 64}
        material={scene.material} pointerHighlight={false}>
        {name === "pointer" && (
          <div className="optics-hover">
            <MousePointer2 className="showcase-card__mock-pointer" strokeWidth={1.6} />
          </div>
        )}
      </LiquidGlass>
    </div>
  </LiquidGlassStage>,
);
