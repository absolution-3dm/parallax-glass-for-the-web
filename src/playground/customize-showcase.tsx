"use client";

import { useLayoutEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { supportsGlassStage } from "../../registry/liquid-glass/browser-support";
import { GlassMaterial, GlassRoot } from "../../registry/liquid-glass/glass-root";
import { Navigation } from "../landing/navigation";
import { CustomizerDraggableGlass } from "./customizer-draggable-glass";
import { DialKitPanel } from "./dialkit-panel";
import { useGlassSupport } from "./glass-support";
import { useHeroGlassSettings } from "./hero-glass";
import { PexelsPicker, type BackgroundPhoto } from "./pexels-picker";
import { popupSettings } from "./popup-glass";
import { PreviewCodeDialog } from "./preview-code-dialog";
import { useCustomizer } from "./use-customizer";
import "dialkit/styles.css";
import "./customizer.css";

// The preview is prerendered. Attach the floating controls after hydration.
function BodyPortal({ children }: { children: ReactNode }) {
  const [body, setBody] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => setBody(document.body), []);
  return body && createPortal(children, body);
}

export function CustomizeShowcase() {
  const { preview, wallpaper, setWallpaper, dialog, closeDialog } = useCustomizer();
  const [photos, setPhotos] = useState<BackgroundPhoto[]>([]);
  const [renderer, setRenderer] = useState<"css" | "webgl">("css");
  const { failed, ...support } = useGlassSupport(setRenderer);
  const toolbarSettings = useHeroGlassSettings();
  const css = preview.renderer === "css";
  const [unsupported, setUnsupported] = useState(false);
  useLayoutEffect(() => setUnsupported(!supportsGlassStage()), []);
  const cssOnly = css || failed || unsupported;
  const fallback = cssOnly || renderer === "css";
  const credit = photos.find(photo => photo.image === wallpaper);

  function selectPhoto(photo: BackgroundPhoto) {
    setPhotos(previous => [photo, ...previous.filter(item => item.id !== photo.id)]);
    setWallpaper(photo.image);
    closeDialog();
  }

  // Match the editor's blur units (device pixels, capped at 2x) even
  // when opening another layer. All ordering is inferred from the DOM.
  return (
    <GlassRoot {...support} settings={toolbarSettings} quality={css || failed ? "css" : "high"}>
      <div className="customizer-layout" data-css-only={cssOnly || undefined}>
        <main className="customize-page" id="top">
          <section className="customizer-preview" aria-labelledby="customizer-title">
            <h1 id="customizer-title" className="sr-only">Liquid Glass Customizer</h1>
            <div inert className="customizer-artwork">
              <div aria-hidden="true" className="customizer-wallpaper">
                <img className="customizer-preview__scene" crossOrigin="anonymous" draggable={false}
                  src={wallpaper} decoding="async" alt="" />
              </div>
            </div>
            <CustomizerDraggableGlass {...preview} />
          </section>
          {credit && (
            <a className="pexels-credit" href={credit.url} target="_blank" rel="noreferrer">
              {credit.photographer && `${credit.photographer} · `}Pexels ↗
            </a>
          )}
        </main>
        <GlassMaterial blendWithBackdrop={cssOnly}>
          <Navigation />
        </GlassMaterial>
        <BodyPortal>
          <DialKitPanel cssOnly={cssOnly} fallback={fallback} automatic={!css && fallback} />
          {dialog && (
            <GlassMaterial settings={popupSettings}>
              {dialog === "background"
                ? <PexelsPicker onClose={closeDialog} onPick={selectPhoto} />
                : <PreviewCodeDialog preview={preview} onClose={closeDialog} />}
            </GlassMaterial>
          )}
        </BodyPortal>
      </div>
    </GlassRoot>
  );
}
