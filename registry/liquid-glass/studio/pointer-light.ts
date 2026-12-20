// Invert the portfolio's cubic-bezier(.23, 1, .32, 1) without a Motion dependency.
function ease(progress: number) {
  let low = 0, high = 1;
  for (let i = 0; i < 12; i++) {
    const t = (low + high) / 2;
    const x = 3 * t * (1 - t) * (0.23 * (1 - t) + 0.32 * t) + t ** 3;
    if (x < progress) low = t;
    else high = t;
  }
  return 1 - (1 - low) ** 3;
}

export const HOVER_POWER = 0.34;
export const CONTACT_REACH = 144;

/** One primary contact per canvas. The same light reaches a pressed chip
 * and its parent, even though the chip itself never takes pointer events. */
export function watchPointerLight(
  active: HTMLElement[], rects: Float32Array, repaint: () => void, signal: AbortSignal,
) {
  const hover = matchMedia("(any-hover: hover) and (any-pointer: fine)");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const light = { x: 0, y: 0, power: 0, spread: 0, mask: 0, sample };
  let owner: HTMLElement | null = null;
  let held: number | null = null;
  let x = 0, y = 0;
  let from = 0, target = 0, start = 0, duration = 0;
  let pressedAt = -Infinity;

  function hit(node: EventTarget | null) {
    if (!(node instanceof Element)) return null;
    // The control owns the hit target. Its lens is a decorative sibling of
    // the text, icons and Radix parts, even when the control is a link.
    const control = node.closest<HTMLElement>('[data-glass-control], [data-glass-optics="lit"]');
    const shell = control?.matches("[data-glass-control]")
      ? control.querySelector<HTMLElement>(':scope > [data-glass-optics="lit"]') : control;
    if (!shell || !active.includes(shell) ||
        shell.matches('[data-glass-pointer="false"]')) {
      return null;
    }
    return shell;
  }

  function powerAt(now: number) {
    if (now >= start + duration) return target;
    return from + (target - from) * ease((now - start) / duration);
  }

  function transition(next: number, event?: PointerEvent, shell = owner) {
    if (shell !== owner) {
      // Releasing over another control shouldn't transfer the press to it.
      owner = shell;
      from = target = duration = 0;
      pressedAt = -Infinity;
    }
    if (event) {
      x = event.clientX;
      y = event.clientY;
    }
    if (next !== target) {
      const now = performance.now();
      from = powerAt(now);
      if (next === 1) {
        pressedAt = now;
        // A down/up pair can arrive before the next canvas paint.
        from = Math.max(from, 0.55);
      }
      start = now;
      duration = next === 1 ? 80 : 180;
      target = next;
    }
    repaint();
  }

  function enter(event: PointerEvent) {
    if (held !== null || event.pointerType !== "mouse" || !hover.matches || event.buttons) return;
    const shell = hit(event.target);
    if (shell) transition(HOVER_POWER, event, shell);
  }
  function leave(event: PointerEvent) {
    if (held !== null || !owner || !target || event.pointerType !== "mouse") return;
    if (hit(event.target) !== owner || hit(event.relatedTarget) === owner) return;
    transition(0);
  }
  function down(event: PointerEvent) {
    if (held !== null || !event.isPrimary || event.button !== 0) return;
    const shell = hit(event.target);
    if (!shell) return;
    held = event.pointerId;
    transition(1, event, shell);
  }
  function move(event: PointerEvent) {
    // The pointer may already be over the control when WebGL takes over.
    if (!target) return enter(event);
    if (held !== null ? event.pointerId !== held : event.pointerType !== "mouse") return;
    if (x !== event.clientX || y !== event.clientY) transition(target, event);
  }
  function clear() {
    held = null;
    if (target) transition(0);
  }
  function end(event: PointerEvent) {
    if (event.pointerId !== held) return;
    held = null;
    if (event.type === "pointerup" && event.pointerType === "mouse" && hover.matches) {
      // A captured drag can end over a different shell or outside the UI.
      const shell = hit(document.elementFromPoint(event.clientX, event.clientY));
      if (shell) {
        transition(HOVER_POWER, event, shell);
        return;
      }
    }
    clear();
  }

  // Reuse the renderer's paint scheduling and measured geometry. No style
  // mutations, layout reads during motion, or timer running at steady state.
  function sample(stage: Pick<DOMRectReadOnly, "left" | "top">, time?: number) {
    if (!owner) return false;
    const index = active.indexOf(owner);
    const now = time === undefined ? performance.now() : Math.max(start, pressedAt, time);
    const power = powerAt(now);
    if (index < 0 || owner.matches('[data-glass-pointer="false"]') || (power === 0 && target === 0)) {
      owner = null;
      held = null;
      from = target = duration = 0;
      pressedAt = -Infinity;
      light.power = light.mask = 0;
      return true;
    }
    const i = 4 * index;
    const px = Math.max(rects[i], Math.min(x - stage.left, rects[i] + rects[i + 2]));
    const py = Math.max(rects[i + 1], Math.min(y - stage.top, rects[i + 1] + rects[i + 3]));
    const spread = reduced.matches ? 1 : Math.min(1, (now - pressedAt) / 160);
    let mask = 1 << index;
    for (let j = 0; j < active.length; j++) {
      if (j !== index && owner.contains(active[j])) mask |= 1 << j;
    }
    if (now < start + duration || spread < 1) repaint();
    if (power === light.power && spread === light.spread &&
        px === light.x && py === light.y && mask === light.mask) return false;
    Object.assign(light, { x: px, y: py, power, spread, mask });
    return true;
  }

  const options = { passive: true, signal };
  window.addEventListener("pointerover", enter, options);
  window.addEventListener("pointerout", leave, options);
  window.addEventListener("pointerdown", down, options);
  window.addEventListener("pointermove", move, options);
  window.addEventListener("pointerup", end, options);
  window.addEventListener("pointercancel", end, options);
  window.addEventListener("lostpointercapture", end, options);
  window.addEventListener("blur", clear, options);
  return light;
}
