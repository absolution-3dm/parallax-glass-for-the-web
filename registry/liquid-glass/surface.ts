import type { GlassMaterialParams } from "./materials/materials";

// Ownership belongs to a shell, not its stage. A ninth lens, a nested CSS
// control or a surface outside the stage may still need its own CSS paint.
const paintListeners = new WeakMap<HTMLElement, () => void>();

export function watchGlassPaint(shell: HTMLElement, notify: () => void) {
  paintListeners.set(shell, notify);
  return () => { paintListeners.delete(shell); };
}

export function setGlassOptics(shell: HTMLElement, mode?: "lit" | "idle") {
  if (shell.dataset.glassOptics === mode) return;
  if (mode) shell.dataset.glassOptics = mode;
  else shell.removeAttribute("data-glass-optics");
  paintListeners.get(shell)?.();
}

// Opt-in decorative surfaces give this helper control of CSS translate.
// Update the transform directly in CSS mode. An inherited custom property
// would invalidate the entire SVG paint tree on each WebKit animation step.
const offsets = new WeakMap<HTMLElement, { y: number; repaint?: () => void }>();

export function setGlassOffsetY(shell: HTMLElement, y: number) {
  if (!Number.isFinite(y)) return;
  const offset = offsets.get(shell);
  if (offset) {
    if (offset.y === y) return;
    offset.y = y;
    if (offset.repaint) return offset.repaint();
  } else {
    offsets.set(shell, { y });
  }
  shell.style.setProperty("translate", "0 " + y + "px");
}

export function bindGlassOffset(shell: HTMLElement, repaint?: () => void) {
  const offset = offsets.get(shell);
  if (!offset || offset.repaint === repaint) return;
  offset.repaint = repaint;
  if (repaint) shell.style.removeProperty("translate");
  else shell.style.setProperty("translate", "0 " + offset.y + "px");
}

export function glassOffsetY(shell: HTMLElement) {
  const offset = offsets.get(shell);
  return offset?.repaint ? offset.y : undefined;
}

/** CSS fallback only. WebGL applies saturation in the material shader. */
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
  const target = surface.parentElement?.hasAttribute("data-glass-control") ? surface.parentElement : surface;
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
  target.addEventListener("pointermove", update, { passive: true });
  target.addEventListener("pointerenter", update, { passive: true });
  target.addEventListener("pointerdown", update, { passive: true });
  target.addEventListener("pointerup", release);
  target.addEventListener("pointerleave", clear);
  target.addEventListener("pointercancel", clear);
  window.addEventListener("pointerup", release);
  window.addEventListener("blur", clear);
  return () => {
    target.removeEventListener("pointermove", update);
    target.removeEventListener("pointerenter", update);
    target.removeEventListener("pointerdown", update);
    target.removeEventListener("pointerup", release);
    target.removeEventListener("pointerleave", clear);
    target.removeEventListener("pointercancel", clear);
    window.removeEventListener("pointerup", release);
    window.removeEventListener("blur", clear);
    clear();
    surface.style.removeProperty("--glass-pointer-x");
    surface.style.removeProperty("--glass-pointer-y");
  };
}
