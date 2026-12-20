"use client";

import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Cancel01Icon, Copy01Icon, Tick01Icon } from "@hugeicons/core-free-icons";
import { supportsGlassStage } from "../../registry/liquid-glass/browser-support";
import { chromeDownload, chromeLink } from "./chrome-link";
import { useClipboard } from "./use-clipboard";

const GlassFallbackContext = createContext<(() => () => void) | undefined>(undefined);

// Keep a failure attached to the stage that reported it. A new renderer
// or a page transition releases only that stage's notice.
export function useGlassSupport(onChange?: (mode: "css" | "webgl") => void) {
  const register = useContext(GlassFallbackContext);
  const [failed, setFailed] = useState(false);
  useLayoutEffect(() => {
    if (failed) return register?.();
  }, [failed, register]);

  const onRendererChange = useCallback((mode: "css" | "webgl") => {
    setFailed(false);
    onChange?.(mode);
  }, [onChange]);
  const onRendererFallback = useCallback(() => setFailed(true), []);
  return { failed, onRendererChange, onRendererFallback };
}

export function GlassSupport({ children }: { children: ReactNode }) {
  const [missingApis, setMissingApis] = useState(false);
  const [failures, setFailures] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const register = useCallback(() => {
    setFailures(n => n + 1);
    return () => setFailures(n => n - 1);
  }, []);

  // Documentation pages have no live stage to report missing browser APIs.
  useLayoutEffect(() => {
    setMissingApis(!supportsGlassStage());
  }, []);

  return (
    <GlassFallbackContext.Provider value={register}>
      {(missingApis || failures > 0) && !dismissed && (
        <RefractionBanner missingApis={missingApis} onDismiss={() => setDismissed(true)} />
      )}
      {children}
    </GlassFallbackContext.Provider>
  );
}

function RefractionBanner({ missingApis, onDismiss }: { missingApis: boolean; onDismiss: () => void }) {
  const banner = useRef<HTMLElement>(null);
  const [attempted, setAttempted] = useState(false);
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

  function openChrome() {
    const link = chromeLink(new URL(window.location.href), navigator.userAgent, navigator.maxTouchPoints);
    setAttempted(true);
    if (link) window.location.assign(link);
  }

  async function copyLink() {
    if (!await copy()) window.prompt("Copy this link manually", window.location.href);
  }

  return (
    <aside ref={banner} className="refraction-banner" aria-label="Browser support">
      {missingApis
        ? <p>Showing CSS glass. For refraction, use <strong>Chromium 157+</strong> with WebGL 2 and HTML-in-Canvas.</p>
        : <p>WebGL rendering failed. Showing CSS glass. Reload to try again.</p>}
      <a className="refraction-banner__download" href={chromeDownload}
        target="_blank" rel="noopener noreferrer">
        Download Chrome <span aria-hidden>↗</span>
      </a>
      {attempted && (
        <button type="button" className="refraction-banner__copy" onClick={copyLink}>
          <HugeiconsIcon icon={copied ? Tick01Icon : Copy01Icon} size={15} aria-hidden />
          <span aria-live="polite">{copied ? "Copied" : "Copy link"}</span>
        </button>
      )}
      <button type="button" className="refraction-banner__open" onClick={openChrome}>
        Open in Chrome <span aria-hidden>↗</span>
      </button>
      <button type="button" className="refraction-banner__dismiss" aria-label="Dismiss notice" onClick={onDismiss}>
        <HugeiconsIcon icon={Cancel01Icon} size={16} aria-hidden />
      </button>
    </aside>
  );
}
