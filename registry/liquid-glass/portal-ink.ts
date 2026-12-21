type DrawableCanvas = HTMLCanvasElement & {
  requestPaint(): void;
  updateElementGeometry(element: Element, options: { canvasTransform: DOMMatrix }): void;
};
type DrawableContext = CanvasRenderingContext2D & {
  drawElementImage(element: HTMLElement, x: number, y: number, width: number, height: number): void;
};

const owned = new WeakMap<ShadowRoot, HTMLSlotElement>();

// A third-party shell can expose its own single content wrapper alongside
// the material. Keep ambiguous markup on CSS and never wrap or move nodes.
export function portalContent(shell: HTMLElement) {
  if (!shell.classList.contains("glass-shell")) {
    return shell.querySelector<HTMLElement>(":scope > .glass-surface__content");
  }
  if (shell.childElementCount !== 2 || !shell.querySelector(":scope > .glass-shell__paint") ||
      Array.from(shell.childNodes).some(n => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())) return null;
  return shell.querySelector<HTMLElement>(":scope > :not(.glass-shell__paint)");
}

// Native uploads are scoped to the nearest canvas. A lower portal needs
// its own small 2D source for the sharp content sampled by higher glass.
// Keep the original content in the portal so focus and React events survive.
export function createPortalInk(shell: HTMLElement, invalidate: () => void, failure: (error: unknown) => void) {
  const label = portalContent(shell);
  if (!label || shell.querySelector(":scope > [slot]") || label.querySelector("canvas, [drawable]")) {
    throw new Error("Unsupported portal content");
  }
  const canvas = document.createElement("canvas") as DrawableCanvas;
  canvas.setAttribute("content", "drawable");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;border-radius:inherit;z-index:2";
  // Moving the only in-flow child into an absolute canvas would collapse
  // an auto-height portal. Keep its place and follow the live slot's size.
  const autoHeight = (shell.computedStyleMap?.().get("height")?.toString() ?? shell.style.height) === "auto";
  if (autoHeight) {
    canvas.style.position = "relative";
    canvas.style.minWidth = "0";
    canvas.style.height = label.offsetHeight + "px";
  }
  const context = canvas.getContext("2d") as DrawableContext | null;
  if (!context?.drawElementImage) throw new Error("Portal drawing unavailable");
  const wrapper = document.createElement("div");
  wrapper.setAttribute("drawable", "");
  wrapper.style.cssText = "position:relative;width:100%;height:100%;border-radius:inherit;overflow:hidden";
  if (autoHeight) wrapper.style.height = "auto";
  const slot = document.createElement("slot");
  slot.name = "pg-portal-content";
  wrapper.append(slot);
  canvas.append(wrapper);

  const existing = shell.shadowRoot;
  const shadow = existing ?? shell.attachShadow({ mode: "open" });
  if (existing) {
    if (shadow.childNodes.length !== 1 || shadow.firstChild !== owned.get(shadow)) {
      throw new Error("Existing shadow tree");
    }
  } else {
    const pass = document.createElement("slot");
    shadow.append(pass);
    owned.set(shadow, pass);
  }

  const nativeRatio = () => Math.min(window.devicePixelRatio, 2);
  let ratio = nativeRatio();
  let ready = false, disposed = false, timer = 0;
  const resize = new ResizeObserver(() => {
    if (autoHeight && wrapper.offsetHeight !== canvas.clientHeight) {
      canvas.style.height = wrapper.offsetHeight + "px";
    }
    request();
  });
  function dispose() {
    if (disposed) return;
    disposed = true;
    ready = false;
    clearTimeout(timer);
    resize.disconnect();
    canvas.removeEventListener("paint", paint);
    canvas.removeEventListener("contextlost", fail);
    if (label!.slot === slot.name) label!.removeAttribute("slot");
    canvas.remove();
  }
  function fail(error: unknown) {
    if (disposed) return;
    dispose();
    failure(error);
  }
  function request() {
    if (disposed) return;
    try { canvas.requestPaint(); } catch (error) { fail(error); }
  }
  function paint(event: Event) {
    if (disposed || !canvas.clientWidth || !canvas.clientHeight) return;
    try {
      const w = Math.max(1, Math.round(canvas.clientWidth * ratio));
      const h = Math.max(1, Math.round(canvas.clientHeight * ratio));
      const resized = w !== canvas.width || h !== canvas.height;
      const changed = (event as Event & { changedElements?: Element[] }).changedElements;
      if (ready && !resized && changed?.length === 0) return;
      if (resized) {
        canvas.width = w;
        canvas.height = h;
      }
      context!.clearRect(0, 0, w, h);
      context!.drawElementImage(wrapper, 0, 0, w, h);
      if (!ready || resized) canvas.updateElementGeometry(wrapper, { canvasTransform: new DOMMatrix() });
      clearTimeout(timer);
      ready = true;
      invalidate();
    } catch (error) { fail(error); }
  }

  try {
    shadow.append(canvas);
    label.slot = slot.name;
    canvas.addEventListener("paint", paint);
    canvas.addEventListener("contextlost", fail);
    resize.observe(canvas);
    if (autoHeight) resize.observe(wrapper);
    timer = window.setTimeout(() => fail(new Error("No portal paint")), 2000);
    canvas.requestPaint();
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    canvas,
    get ready() { return ready; },
    // An opacity-zero drawable still routes hit tests to its live controls.
    present(visibleInWebGL: boolean, dpr: number) {
      const next = visibleInWebGL ? dpr : nativeRatio();
      if (ratio !== next) {
        ratio = next;
        request();
      }
      const opacity = visibleInWebGL && ready ? "0" : "1";
      if (canvas.style.opacity !== opacity) canvas.style.opacity = opacity;
    },
    dispose,
  };
}
