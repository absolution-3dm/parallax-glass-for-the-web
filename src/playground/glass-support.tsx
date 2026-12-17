"use client";

import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Cancel01Icon, Copy01Icon, Tick01Icon } from "@hugeicons/core-free-icons";
import { supportsGlassStage } from "../../registry/liquid-glass/browser-support";
import { useClipboard } from "./use-clipboard";

const GlassFallbackContext = createContext<(() => void) | undefined>(undefined);

export function useGlassFallback() {
  return useContext(GlassFallbackContext);
}

export function GlassSupport({ children }: { children: ReactNode }) {
  const [unavailable, setUnavailable] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const reportFallback = useCallback(() => setUnavailable(true), []);

  // Documentation pages have no live stage to report missing browser APIs.
  useLayoutEffect(() => {
    if (!supportsGlassStage()) reportFallback();
  }, [reportFallback]);

  return (
    <GlassFallbackContext.Provider value={reportFallback}>
      {unavailable && !dismissed && <RefractionBanner onDismiss={() => setDismissed(true)} />}
      {children}
    </GlassFallbackContext.Provider>
  );
}

function RefractionBanner({ onDismiss }: { onDismiss: () => void }) {
  const banner = useRef<HTMLElement>(null);
  const { copy, copied } = useClipboard(() => window.location.href);

  useLayoutEffect(() => {
    const element = banner.current!;
    const root = document.documentElement;
    const measure = () => root.style.setProperty("--banner-height", `${element.getBoundingClientRect().height}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--banner-height");
    };
  }, []);

  async function copyLink() {
    if (!await copy()) window.prompt("Copy this link manually", window.location.href);
  }

  return (
    <aside ref={banner} className="refraction-banner" aria-label="Browser support">
      <p>Showing CSS glass. For refraction, use <strong>Chromium 157+</strong> with WebGL 2 and HTML-in-Canvas.</p>
      <button type="button" className="refraction-banner__copy" onClick={copyLink}>
        <HugeiconsIcon icon={copied ? Tick01Icon : Copy01Icon} size={15} aria-hidden />
        <span aria-live="polite">{copied ? "Copied" : "Copy link"}</span>
      </button>
      <button type="button" className="refraction-banner__dismiss" aria-label="Dismiss notice" onClick={onDismiss}>
        <HugeiconsIcon icon={Cancel01Icon} size={16} aria-hidden />
      </button>
    </aside>
  );
}
