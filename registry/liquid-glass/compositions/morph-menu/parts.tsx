"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useMorphMenu } from "./context";
import { useMenuShells } from "./container";

type OverlayProps = {
  className?: string;
  style?: CSSProperties;
  onClick?: () => void;
};

export function Overlay({ className = "", style, onClick }: OverlayProps) {
  const { open, setOpen, visualDuration, bounce } = useMorphMenu();
  const reduced = useReducedMotion();
  const transition = reduced
    ? { type: "spring" as const, stiffness: 1000, damping: 100 }
    : { type: "spring" as const, visualDuration, bounce };

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          key="morph-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={transition}
          className={className}
          style={{
            position: "fixed",
            top: 0,
            right: 0,
            left: 0,
            // Keep clear of Safari's bottom "chin" sampling zone (iOS 26+):
            // a full-bleed fixed layer there retints the toolbar and hides
            // page content that was visible through the liquid-glass chrome.
            bottom: "max(48px, env(safe-area-inset-bottom, 0px))",
            ...style,
          }}
          aria-hidden
          onClick={(e) => {
            e.preventDefault();
            if (onClick) onClick();
            else setOpen(false);
          }}
        />
      ) : null}
    </AnimatePresence>
  );
}

type TriggerProps = {
  children: ReactNode;
  disabled?: boolean;
  className?: string;
  style?: CSSProperties;
  /** Accessible name when Trigger is the sole control (e.g. hamburger). */
  "aria-label"?: string;
};

export function Trigger({
  children,
  disabled = false,
  className = "",
  style,
  "aria-label": ariaLabel,
}: TriggerProps) {
  const { open, setOpen } = useMorphMenu();
  const shells = useMenuShells();

  return (
    <div className={shells.className} style={shells.triggerStyle} data-ios-pointer-attraction-disabled="">
      {shells.backdrop}
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="menu"
        className={className}
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: disabled ? "not-allowed" : "pointer",
          border: 0,
          background: "transparent",
          padding: 0,
          touchAction: "manipulation",
          WebkitTapHighlightColor: "transparent",
          ...style,
        }}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (!disabled) setOpen(!open);
        }}
        onKeyDown={(event) => {
          if (!disabled && event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        {children}
      </button>
    </div>
  );
}

type ContentProps = {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  onAnimationComplete?: () => void;
  onPointerLeave?: () => void;
};

export function Content({
  children,
  className = "",
  style,
  onAnimationComplete,
  onPointerLeave,
}: ContentProps) {
  const { open, contentRef, isOpenAnimationCompleteRef } = useMorphMenu();
  const shells = useMenuShells();

  useEffect(() => {
    if (!open) return;
    isOpenAnimationCompleteRef.current = true;
    onAnimationComplete?.();
    return () => { isOpenAnimationCompleteRef.current = false; };
  }, [open, isOpenAnimationCompleteRef, onAnimationComplete]);

  if (!open) return null;

  return (
    <div className={shells.className} style={shells.panelStyle} data-ios-pointer-attraction-disabled="">
      {shells.backdrop}
      <div
        ref={contentRef}
        role="menu"
        className={className}
        style={{ position: "relative", ...style }}
        onPointerLeave={onPointerLeave}
      >
        {children}
      </div>
    </div>
  );
}

type ItemProps = {
  children: ReactNode;
  onSelect?: () => void;
  onPointerEnter?: (event: ReactPointerEvent<HTMLDivElement>) => void;
  disabled?: boolean;
  closeOnSelect?: boolean;
  className?: string;
  style?: CSSProperties;
};

export function Item({
  children,
  onSelect,
  onPointerEnter,
  disabled = false,
  closeOnSelect = true,
  className = "",
  style,
}: ItemProps) {
  const { open, setOpen } = useMorphMenu();

  return (
    <div
      role="menuitem"
      aria-disabled={disabled || undefined}
      data-disabled={disabled || undefined}
      style={{
        cursor: disabled ? "not-allowed" : "pointer",
        userSelect: "none",
        touchAction: "manipulation",
        WebkitTapHighlightColor: "transparent",
        ...style,
      }}
      onClick={(e) => {
        e.preventDefault();
        if (disabled || !open) return;
        onSelect?.();
        if (closeOnSelect) setOpen(false);
      }}
      onPointerEnter={(event) => {
        if (!disabled && open) onPointerEnter?.(event);
      }}
      onPointerMove={(event) => {
        if (!disabled && open) onPointerEnter?.(event);
      }}
    >
      <div
        className={`pointer-events-none ${className}`}
      >
        {children}
      </div>
    </div>
  );
}

