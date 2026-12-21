import { glassOffsetY } from "../surface";

// Matches the shader arrays. Surfaces beyond this budget keep their CSS paint.
export const MAX_SHELLS = 8;
// CPU-only page measurements use one bit per surface for pointer and
// damage masks. Every GPU pass still gets the original eight-slot arrays.
export const MAX_PAGE_SHELLS = 32;

// The client rect encloses the projected corners, but contains no information
// about the tilt of the glass itself. Invert the CSS transform restricted to
// the z=0 face. The inverse takes coordinates relative to that rect's origin.
function unprojectFace(transform: string, halfWidth: number, halfHeight: number) {
  const m = new DOMMatrixReadOnly(transform);
  let left = Infinity, top = Infinity;
  for (const x of [-halfWidth, halfWidth]) {
    for (const y of [-halfHeight, halfHeight]) {
      const w = m.m14 * x + m.m24 * y + m.m44;
      if (w <= 0) return null;
      left = Math.min(left, (m.m11 * x + m.m21 * y + m.m41) / w);
      top = Math.min(top, (m.m12 * x + m.m22 * y + m.m42) / w);
    }
  }
  // Inverting the original 4x4 matrix would require the missing screen Z.
  const inverse = new DOMMatrixReadOnly([
    m.m11, m.m12, 0, m.m14,
    m.m21, m.m22, 0, m.m24,
    0, 0, 1, 0,
    m.m41, m.m42, 0, m.m44,
  ]).inverse().translate(left, top);
  if (!Number.isFinite(inverse.m11)) return null;
  return [
    inverse.m11, inverse.m12, inverse.m14,
    inverse.m21, inverse.m22, inverse.m24,
    inverse.m41, inverse.m42, inverse.m44,
  ];
}

function materialStrength(style: CSSStyleDeclaration) {
  const press = style.getPropertyValue("--glass-segmented-drag-progress");
  return Math.min(1, Math.max(0, parseFloat(style.opacity) * Number(press || 1)));
}

function writeColor(buffer: Float32Array, i: number, r: number, g: number, b: number, a: number) {
  const changed = buffer[i] !== Math.fround(r / 255) || buffer[i + 1] !== Math.fround(g / 255) ||
    buffer[i + 2] !== Math.fround(b / 255) || buffer[i + 3] !== Math.fround(a);
  if (changed) {
    buffer[i] = r / 255;
    buffer[i + 1] = g / 255;
    buffer[i + 2] = b / 255;
    buffer[i + 3] = a;
  }
  return changed;
}

type ControlRail = { track: HTMLElement; gap: string; values: number[] };

// The switch rail reaches the curved ends of the lens. Keep the two
// crescents outside those ends and the strips above/below a resting thumb.
function switchGap(track: HTMLElement, rail: DOMRectReadOnly, face: DOMRectReadOnly) {
  const radius = Math.min(face.width, face.height) / 2;
  const rx = radius * track.offsetWidth / rail.width;
  const ry = radius * 100 / rail.height;
  const left = Math.max(0, (face.left + radius - rail.left) * 100 / rail.width);
  const right = Math.max(0, (rail.right - face.right + radius) * 100 / rail.width);
  // Overdraw the outer end by a pixel. Rounding the mask size and its
  // position separately can otherwise clip the tip of the uncovered track.
  const cap = (side: string, edge: string, size: number) =>
    `radial-gradient(ellipse ${rx}px ${ry}% at ${edge}, transparent 95%, #000 100%) ${side} -1px center / calc(${size}% + 1px) 100% no-repeat`;
  return [cap("left", "right", left), cap("right", "left", right),
    `linear-gradient(#000 ${50 - ry}%, transparent ${50 - ry + 2}% ${50 + ry - 2}%, #000 ${50 + ry}%)`].join(", ");
}

// Measure the live track and optional fill in the same frame as the lens.
function measureRail(shell: HTMLElement, face: DOMRectReadOnly, viewport: DOMRectReadOnly): ControlRail | undefined {
  if (!shell.classList.contains("pg-surface")) return;
  const thumb = shell.parentElement;
  if (!thumb?.matches(".pg-slider-thumb:focus, .pg-switch-thumb")) return;
  const control = thumb.closest(".pg-slider, .pg-switch");
  if (!control || (!control.hasAttribute("data-pg-lifted") && getComputedStyle(thumb).scale === "none")) return;
  const isSwitch = thumb.classList.contains("pg-switch-thumb");
  const track = control.querySelector<HTMLElement>(isSwitch ? ".pg-switch-track" : ".pg-slider-track");
  const fill = isSwitch ? null : track?.querySelector<HTMLElement>(".pg-slider-range");
  if (!track || (!isSwitch && !fill)) return;
  const rail = track.getBoundingClientRect(), range = fill?.getBoundingClientRect();
  if (!rail.width || !rail.height) return;
  const values = [rail.left - viewport.left, rail.top - viewport.top, rail.width, rail.height];
  if (range) values.push(range.left - viewport.left, range.top - viewport.top, range.width, range.height);
  else values.push(0, 0, 0, 0);
  for (const part of [track, fill]) {
    if (!part) {
      values.push(0, 0, 0, 0);
      continue;
    }
    const style = getComputedStyle(part);
    // Leave unsupported custom paints in the DOM rather than losing them.
    if (style.backgroundImage !== "none" || !style.backgroundColor.startsWith("rgb")) return;
    const [r, g, b, a = 1] = style.backgroundColor.match(/[\d.]+/g)!.map(Number);
    values.push(r / 255, g / 255, b / 255, a * Number(style.opacity));
  }
  if (isSwitch) return { track, gap: switchGap(track, rail, face), values };
  // Only one thumb owns focus. Leave half a CSS pixel under the soft
  // boundary so the original rail meets the refracted one without a seam.
  const vertical = track.dataset.orientation === "vertical";
  const size = vertical ? rail.height : rail.width;
  const start = vertical ? face.top - rail.top : face.left - rail.left;
  const end = start + (vertical ? face.height : face.width);
  const gap = `linear-gradient(to ${vertical ? "bottom" : "right"}, #000 ${100 * (start + .5) / size}%, transparent 0 ${100 * (end - .5) / size}%, #000 0)`;
  return { track, gap, values };
}

export function createGlassBounds(capacity = MAX_SHELLS) {
  const rails = new Map<number, ControlRail>();
  const rects = new Float32Array(capacity * 4);
  const faceSizes = new Float32Array(capacity * 2);
  const inverses = new Float32Array(capacity * 9);
  const transforms: string[] = [];
  const radii = new Float32Array(capacity);
  const strengths = new Float32Array(capacity);
  const glow = new Float32Array(capacity);
  const reflectionWidths = new Float32Array(capacity);
  const bases = new Float32Array(capacity * 4);
  const fills = new Float32Array(capacity * 4);
  const saturations = new Float32Array(capacity);
  const selection = new Float32Array(4);
  const selectionFill = new Float32Array(2);
  const active: HTMLElement[] = [];
  const origins = new Float64Array(capacity);
  const bounds = {
    rects, faceSizes, inverses, radii, strengths, glow, reflectionWidths, bases, fills, saturations, selection, selectionFill, active, rails,
    count: 0, firstChanged: 0, changedMask: 0, topEnd: 0, bottomStart: 0, navigationIndex: -1, dragIndex: -1, offsetOnly: false, measure,
  };
  let lastLeft = NaN, lastTop = NaN;

  function measureFace(style: CSSStyleDeclaration, index: number) {
    // Simple translation and scale already work in client-rect coordinates.
    // A moving tilted face reuses its inverse while the wrapper translates.
    const transform = style.transform?.startsWith("matrix3d(") ? style.transform : "";
    const width = transform ? Math.fround(parseFloat(style.width) / 2) : 0;
    const height = transform ? Math.fround(parseFloat(style.height) / 2) : 0;
    const i = index * 2;
    if (transforms[index] === transform && faceSizes[i] === width && faceSizes[i + 1] === height) return false;
    transforms[index] = transform;
    const inverse = width && height && unprojectFace(transform, width, height);
    faceSizes[i] = inverse ? width : 0;
    faceSizes[i + 1] = inverse ? height : 0;
    if (inverse) inverses.set(inverse, index * 9);
    return true;
  }

  function measurePaint(shell: HTMLElement, style: CSSStyleDeclaration, index: number) {
    // The pressed navigation chip only contributes light.
    const kit = !shell.classList.contains("glass-segmented-drag-surface");
    const saturation = kit ? Number(style.getPropertyValue("--glass-kit-source-saturation") || 1) : 1;
    const override = Number(shell.dataset?.glassReflectionWidth);
    // Negative values inherit the stage width. Zero disables reflection.
    const width = Number.isFinite(override) ? Math.fround(Math.max(0, override)) : -1;
    const changed = saturations[index] !== Math.fround(saturation) || reflectionWidths[index] !== width;
    reflectionWidths[index] = width;
    saturations[index] = saturation;
    const i = index * 4;
    let baseChanged, fillChanged;
    if (kit) {
      // Computed tokens include local theme and custom material overrides.
      const rgb = style.getPropertyValue("--glass-kit-luminosity-rgb").trim().split(/\s+/);
      const alpha = Number(style.getPropertyValue("--glass-kit-luminosity-alpha"));
      const base = style.getPropertyValue("--glass-kit-base-rgb").trim() || "255 255 255";
      const [r, g, b] = base.split(/\s+/).map(Number);
      baseChanged = writeColor(bases, i, r, g, b, Number(style.getPropertyValue("--glass-kit-base-alpha")));
      fillChanged = writeColor(fills, i, +rgb[0] || 0, +rgb[1] || 0, +rgb[2] || 0, alpha);
    } else {
      baseChanged = writeColor(bases, i, 0, 0, 0, 0);
      fillChanged = writeColor(fills, i, 0, 0, 0, 0);
    }
    return changed || baseChanged || fillChanged;
  }

  // Reuse layout and material data for decorative motion. Store the original
  // top at DOM precision so the wave never accumulates rounding error.
  function translate(height: number) {
    let first = bounds.count, topEnd = 0, bottomStart = height;
    for (let i = 0; i < bounds.count; i++) {
      const y = glassOffsetY(active[i]);
      const index = 4 * i + 1;
      const top = y === undefined ? rects[index] : Math.fround(origins[i] + y);
      const bottom = top + rects[index + 2];
      // Repack the array if a shell leaves the stage.
      if (bottom <= 0 || top >= height) return;
      if (top !== rects[index]) {
        first = Math.min(first, i);
        bounds.changedMask |= 1 << i;
      }
      if (top < height / 2) topEnd = Math.max(topEnd, bottom);
      else bottomStart = Math.min(bottomStart, top);
    }
    if (first === bounds.count) return false;
    for (let i = first; i < bounds.count; i++) {
      const y = glassOffsetY(active[i]);
      if (y !== undefined) rects[i * 4 + 1] = origins[i] + y;
    }
    bounds.firstChanged = first;
    bounds.topEnd = topEnd;
    bounds.bottomStart = bottomStart;
    bounds.offsetOnly = true;
    return true;
  }

  function measure(shells: HTMLElement[], viewport: DOMRectReadOnly, controlsChanged = true, portals?: readonly HTMLElement[]) {
    bounds.offsetOnly = false;
    bounds.changedMask = 0;
    // Preserve the stage-local transform as the viewport moves.
    if (!controlsChanged && viewport.left === lastLeft && viewport.top === lastTop) {
      const moved = translate(viewport.height);
      if (moved !== undefined) return moved;
    }
    lastLeft = viewport.left;
    lastTop = viewport.top;
    let count = 0, topEnd = 0, bottomStart = viewport.height;
    let navigationIndex = -1, dragIndex = -1;
    bounds.changedMask = 0;
    bounds.firstChanged = 0;
    let navigation: HTMLElement | null = null;
    for (const shell of shells) {
      const portal = portals?.includes(shell);
      if (!shell.checkVisibility({ opacityProperty: !portal, visibilityProperty: true })) continue;
      const rect = shell.getBoundingClientRect();
      const style = getComputedStyle(shell);
      // Decorative faces can animate in the shader without moving a DOM layer.
      const offsetY = glassOffsetY(shell) ?? Number(style.getPropertyValue("--glass-render-offset-y"));
      const dy = Number.isFinite(offsetY) ? offsetY : 0;
      const left = rect.left - viewport.left, top = rect.top - viewport.top + dy;
      const { width, height } = rect;
      if (width <= 0 || height <= 0 || left + width <= 0 || top + height <= 0 ||
          left >= viewport.width || top >= viewport.height) continue;

      // Only one selection uniform is available. Additional navigation
      // groups keep the original CSS selection and material together.
      if (navigation && shell.classList.contains("glass-segmented-surface")) continue;
      if (shell.classList.contains("glass-segmented-drag-surface") &&
          (!navigation || !navigation.contains(shell))) continue;
      let strength = materialStrength(style);
      if (portal) {
        // The page canvas sits outside the portal. Reproduce the opacity
        // inherited by its live content, including a zero-strength first draw.
        for (let node = shell.parentElement; node && node !== document.body; node = node.parentElement) {
          strength *= Number(getComputedStyle(node).opacity);
        }
      } else if (!strength) continue;
      if (!bounds.changedMask) bounds.firstChanged = count;
      let changed = false;
      const rail = measureRail(shell, rect, viewport);
      const previous = rails.get(count);
      if (rail) {
        if (!previous || rail.track !== previous.track || rail.values.some((v, i) => v !== previous.values[i])) changed = true;
        rails.set(count, rail);
      } else if (rails.delete(count)) changed = true;
      // Use the measured scale for magnetic presses, auto-height previews
      // and toolbar transitions. A rounded-full value clamps to half height.
      if (measureFace(style, count)) changed = true;
      const halfWidth = faceSizes[count * 2] || width / 2;
      const halfHeight = faceSizes[count * 2 + 1] || height / 2;
      const scale = faceSizes[count * 2] ? 1 : height / (shell.offsetHeight || height);
      const corner = parseFloat(style.borderTopLeftRadius) * scale;
      // Encode cubic corners in the sign so all passes share one shape array.
      const extent = Math.min(halfWidth, halfHeight, Number.isFinite(corner) ? corner : Infinity);
      const radius = style.getPropertyValue("--glass-corner-power").trim() === "3" ? -extent : extent;
      const i = count * 4;
      origins[count] = rect.top - viewport.top;
      if (active[count] !== shell) {
        active[count] = shell;
        changed = true;
      }
      if (measurePaint(shell, style, count)) changed = true;
      // Direction and the opposing light come from Studio's live material.
      const power = Math.fround(Number(style.getPropertyValue("--glass-kit-glow-strength") || "0.7"));
      if (glow[count] !== power) {
        glow[count] = power;
        changed = true;
      }
      if (shell.classList.contains("glass-segmented-surface")) {
        navigation = shell;
        navigationIndex = count;
      }
      if (shell.classList.contains("glass-segmented-drag-surface")) dragIndex = count;
      // Compare at shader precision so fractional transforms settle at rest.
      if (rects[i] !== Math.fround(left) || rects[i + 1] !== Math.fround(top) ||
          rects[i + 2] !== Math.fround(width) || rects[i + 3] !== Math.fround(height) ||
          radii[count] !== Math.fround(radius) || strengths[count] !== Math.fround(strength)) {
        rects[i] = left;
        rects[i + 1] = top;
        rects[i + 2] = width;
        rects[i + 3] = height;
        radii[count] = radius;
        strengths[count] = strength;
        changed = true;
      }
      if (changed) bounds.changedMask |= 1 << count;
      if (top < viewport.height / 2) topEnd = Math.max(topEnd, top + height);
      else bottomStart = Math.min(bottomStart, top);
      if (++count === capacity) break;
    }
    active.length = count;
    for (const index of rails.keys()) if (index >= count) rails.delete(index);
    // The single navigation selection moves independently, without adding
    // another refractive lens or displacing other controls from the array.
    const chip = navigation?.querySelector<HTMLElement>(".glass-state-chip__fill");
    if (chip) {
      const rect = chip.getBoundingClientRect();
      const style = getComputedStyle(chip);
      const gray = Number(style.getPropertyValue("--glass-state-gray")) / 255;
      const alpha = Number(style.getPropertyValue("--glass-state-alpha")) * Number(style.opacity);
      const x = rect.left - viewport.left, y = rect.top - viewport.top;
      if (selection[0] !== Math.fround(x) || selection[1] !== Math.fround(y) ||
          selection[2] !== Math.fround(rect.width) || selection[3] !== Math.fround(rect.height) ||
          selectionFill[0] !== Math.fround(gray) || selectionFill[1] !== Math.fround(alpha)) {
        selection.set([x, y, rect.width, rect.height]);
        selectionFill.set([gray, alpha]);
        bounds.changedMask |= 1 << navigationIndex;
      }
    } else if (selectionFill[1]) {
      selectionFill[1] = 0;
      if (navigationIndex >= 0) bounds.changedMask |= 1 << navigationIndex;
    }
    const repacked = count !== bounds.count || navigationIndex !== bounds.navigationIndex || dragIndex !== bounds.dragIndex;
    if (repacked || navigation) bounds.firstChanged = 0;
    if (repacked) bounds.changedMask = count === 32 ? -1 : (1 << count) - 1;
    bounds.navigationIndex = navigationIndex;
    bounds.dragIndex = dragIndex;
    bounds.count = count;
    bounds.topEnd = topEnd;
    bounds.bottomStart = bottomStart;
    return repacked || bounds.changedMask !== 0;
  }

  return bounds;
}
