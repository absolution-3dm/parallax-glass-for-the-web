// Shared material classes for the trigger and menu panel.
export const morphGlassShellClassName =
  "glass-shell glass-shell-closed site-header-glass-shadow bg-transparent text-white";

/** @deprecated Use morphGlassShellClassName — kept for call-site clarity. */
export const morphClosedGlassPillClassName = morphGlassShellClassName;
export const morphOpenGlassPanelClassName = morphGlassShellClassName;

export const morphItemClassName =
  "relative z-10 flex items-center gap-3 whitespace-nowrap rounded-2xl px-3.5 py-2.5 text-[15px] font-medium text-white";

// Retained transition configuration for existing MorphMenu callers.
export const morphMenuAnimationConfig = {
  triggerBlur: 8,
  contentBlur: 10,
  contentDelay: 0,
} as const;

export const morphMenuRootProps = {
  direction: "bottom" as const,
  anchor: "end" as const,
  visualDuration: 0.28,
  bounce: 0,
  animationConfig: morphMenuAnimationConfig,
};

export const morphMenuContainerProps = {
  buttonSize: 48,
  menuRadius: 24,
  buttonRadius: 24,
  offset: 8,
};

