import type { GlassMaterialParams } from "./materials/materials";

/** The WebGL path neutralizes saturation here and applies it before tint. */
export function glassBackdropFilter(blur: number, progress?: string) {
  if (progress) {
    const strength = `clamp(0, ${progress}, 1)`;
    return `blur(calc(var(--glass-tuning-blur, ${blur}px) * ${strength})) saturate(calc(1 + (var(--glass-kit-saturation, 2) - 1) * ${strength}))`;
  }
  return `blur(var(--glass-tuning-blur, ${blur}px)) saturate(var(--glass-kit-saturation, 2))`;
}

/** Numeric channels are shared with the stage shader. */
export function glassSurfaceCssVars({ blur, tint, fill }: GlassMaterialParams) {
  const color = Number.parseInt(fill.slice(1), 16);
  return {
    "--glass-blur": `${blur}px`,
    "--glass-kit-luminosity-rgb": `${color >> 16} ${(color >> 8) & 255} ${color & 255}`,
    "--glass-kit-luminosity-alpha": String(tint),
  };
}

/** CSS fallback for shells without live WebGL lighting. */
export function bindGlassPointer(surface: HTMLElement) {
  const clear = () => {
    surface.style.removeProperty("--glass-highlight-strength");
    // Fade at the last pointer position. Resetting coordinates here moves the
    // still-visible gradient to its 50% fallback during the opacity transition.
    surface.removeAttribute("data-glass-pressed");
  };
  const update = (event: PointerEvent) => {
    if (surface.dataset.glassOptics === "lit") return;
    if (event.pointerType !== "mouse" && event.type !== "pointerdown") return;
    const rect = surface.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) {
      clear();
      return;
    }
    surface.style.setProperty("--glass-pointer-x", `${event.clientX - rect.left}px`);
    surface.style.setProperty("--glass-pointer-y", `${event.clientY - rect.top}px`);
    surface.style.setProperty("--glass-highlight-strength", event.buttons ? "0.58" : "0.34");
    surface.toggleAttribute("data-glass-pressed", Boolean(event.buttons));
  };
  const release = (event: PointerEvent) => {
    clear();
    if (event.pointerType === "mouse") update(event);
  };
  surface.addEventListener("pointermove", update, { passive: true });
  surface.addEventListener("pointerenter", update, { passive: true });
  surface.addEventListener("pointerdown", update, { passive: true });
  surface.addEventListener("pointerup", release);
  surface.addEventListener("pointerleave", clear);
  surface.addEventListener("pointercancel", clear);
  window.addEventListener("pointerup", release);
  window.addEventListener("blur", clear);
  return () => {
    surface.removeEventListener("pointermove", update);
    surface.removeEventListener("pointerenter", update);
    surface.removeEventListener("pointerdown", update);
    surface.removeEventListener("pointerup", release);
    surface.removeEventListener("pointerleave", clear);
    surface.removeEventListener("pointercancel", clear);
    window.removeEventListener("pointerup", release);
    window.removeEventListener("blur", clear);
    clear();
    surface.style.removeProperty("--glass-pointer-x");
    surface.style.removeProperty("--glass-pointer-y");
  };
}
