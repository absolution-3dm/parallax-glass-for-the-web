"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { HugeiconsIcon } from "@hugeicons/react";
import { Cancel01Icon, Menu01Icon } from "@hugeicons/core-free-icons";
import { GlassIconPill } from "../../registry/liquid-glass/compositions/glass-icon-pill";
import { GlassMaterial } from "../../registry/liquid-glass/glass-root";
import { LiquidGlass } from "../../registry/liquid-glass/liquid-glass";
import { topNavigationItems } from "./data";
import { popupSettings, popupSurface } from "./popup-glass";

export function SiteMobileNav({ activeValue, onNavigate }: {
  activeValue: string;
  onNavigate: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const dismiss = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    const panel = panelRef.current!;
    const trigger = triggerRef.current!;
    const mobile = window.matchMedia("(max-width: 740px)");
    const closeOnDesktop = () => {
      if (mobile.matches) return;
      setOpen(false);
      if (panel.contains(document.activeElement)) {
        trigger.closest("header")?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
          ?.focus({ preventScroll: true });
      }
    };
    const closeOutside = (event: Event) => {
      const path = event.composedPath();
      if (!path.includes(trigger) && !path.includes(panel)) setOpen(false);
    };

    // Preserve the tab order of an inline disclosure across the portal.
    const links = panel.querySelectorAll("a");
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        dismiss();
      } else if (event.key === "Tab") {
        if (event.shiftKey && event.target === links[0]) {
          event.preventDefault();
          dismiss();
        } else if (!event.shiftKey && event.target === links[links.length - 1]) {
          // The browser can now continue from the button into the page.
          dismiss();
        }
      }
    };

    closeOnDesktop();
    if (mobile.matches) links[0]?.focus({ preventScroll: true });
    mobile.addEventListener("change", closeOnDesktop);
    document.addEventListener("pointerdown", closeOutside, true);
    document.addEventListener("focusin", closeOutside, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      mobile.removeEventListener("change", closeOnDesktop);
      document.removeEventListener("pointerdown", closeOutside, true);
      document.removeEventListener("focusin", closeOutside, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, dismiss]);

  return (
    <>
      <GlassIconPill size={44}>
        <button
          ref={triggerRef}
          type="button"
          className="site-nav-mobile__icon"
          aria-label={open ? "Close navigation" : "Open navigation"}
          aria-expanded={open}
          aria-controls={open ? "site-nav-mobile-menu" : undefined}
          onClick={() => setOpen(value => !value)}
        >
          <HugeiconsIcon
            icon={Menu01Icon}
            altIcon={Cancel01Icon}
            showAlt={open}
            size={20}
            color="currentColor"
            strokeWidth={1.75}
            aria-hidden
          />
        </button>
      </GlassIconPill>

      {open && createPortal(
        <div className="site-nav-mobile__panel" ref={panelRef}>
          <GlassMaterial settings={popupSettings}>
            <LiquidGlass {...popupSurface} width={188} height="auto" pointerAttraction={false}>
              <nav id="site-nav-mobile-menu" className="site-nav-mobile__menu" aria-label="Primary">
                {topNavigationItems.map(item => (
                  <a
                    key={item.value}
                    href={item.href}
                    className="site-nav-mobile__link"
                    aria-current={activeValue === item.value ? "location" : undefined}
                    onClick={event => {
                      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                      event.preventDefault();
                      dismiss();
                      onNavigate(item.value);
                    }}
                  >
                    {item.label}
                  </a>
                ))}
              </nav>
            </LiquidGlass>
          </GlassMaterial>
        </div>,
        document.body,
      )}
    </>
  );
}
