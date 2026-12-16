"use client";

import { useEffect, useRef, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Cancel01Icon, Menu01Icon } from "@hugeicons/core-free-icons";
import { GlassIconPill } from "../../registry/liquid-glass/compositions/glass-icon-pill";
import { LiquidGlass } from "../../registry/liquid-glass/liquid-glass";
import { topNavigationItems } from "./data";

export function SiteMobileNav({
  activeValue,
  onNavigate,
}: {
  activeValue: string;
  onNavigate: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;

    const closeOutside = (event: Event) => {
      if (rootRef.current?.contains(event.target as Node)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      triggerRef.current?.focus({ preventScroll: true });
    };

    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="site-nav-mobile__root" ref={rootRef}>
      <GlassIconPill size={44}>
        <button
          ref={triggerRef}
          type="button"
          className="site-nav-mobile__icon"
          aria-label={open ? "Close navigation" : "Open navigation"}
          aria-expanded={open}
          aria-controls={open ? "site-nav-mobile-menu" : undefined}
          onClick={() => setOpen((current) => !current)}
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

      {open ? (
        <div className="site-nav-mobile__panel">
          <LiquidGlass
            width={188}
            height="auto"
            borderRadius={24}
            material="panel"
            pointerAttraction={false}
          >
            <nav id="site-nav-mobile-menu" className="site-nav-mobile__menu" aria-label="Primary">
              {topNavigationItems.map((item) => (
                <a
                  key={item.value}
                  href={item.href}
                  className="site-nav-mobile__link"
                  aria-current={activeValue === item.value ? "location" : undefined}
                  onClick={(event) => {
                    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                    event.preventDefault();
                    setOpen(false);
                    onNavigate(item.value);
                  }}
                >
                  {item.label}
                </a>
              ))}
            </nav>
          </LiquidGlass>
        </div>
      ) : null}
    </div>
  );
}
