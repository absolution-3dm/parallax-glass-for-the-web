"use client";

import { GlassMaterial } from "../../registry/liquid-glass/glass-root";
import { LiquidGlass } from "../../registry/liquid-glass/liquid-glass";
import type { PreviewSettings } from "../customizer-params";
import { useCustomizerDrag } from "./customizer-drag";

export function CustomizerDraggableGlass({ settings, material, materialMode, borderRadius, pointerHighlight }: PreviewSettings) {
  const drag = useCustomizerDrag<HTMLDivElement>();
  return (
    <div className="customizer-preview__glass-wrap" {...drag} aria-label="Draggable glass preview">
      <GlassMaterial settings={settings}>
        <LiquidGlass
          className="customizer-preview__glass"
          width="100%" height="100%" borderRadius={borderRadius}
          material={material} materialMode={materialMode}
          fallbackSettings={settings}
          pointerAttraction={false}
          pointerHighlight={pointerHighlight}
        />
      </GlassMaterial>
    </div>
  );
}
