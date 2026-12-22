import type { PageOrder } from "./page-order";
import { regionArtwork } from "./root-planes";
import type { Area } from "./studio/glass-layers";

type Drawable = HTMLCanvasElement & {
  requestPaint(): void;
  updateElementGeometry(node: Element, options: { canvasTransform: DOMMatrix }): void;
};
type Paint = CanvasRenderingContext2D & {
  drawElementImage(node: Element, x: number, y: number, w: number, h: number): void;
};
type Section = {
  node: HTMLElement;
  slot: HTMLSlotElement;
  artwork?: ReturnType<typeof separateArt>;
  canvas: Drawable;
  start: number;
  end: number;
  ready: boolean;
};
const owned = new WeakSet<ShadowRoot>();

// When the animation supplies its own drawable, keep it out of the
// foreground slot. Moving the lenses must not repaint stationary text.
function separateArt(node: HTMLElement) {
  const frame = node.querySelector<HTMLElement>(":scope > [inert]");
  if (!frame || frame.hasAttribute("slot") || !regionArtwork(frame) ||
      (node.shadowRoot && !owned.has(node.shadowRoot))) return;
  const root = node.shadowRoot ?? node.attachShadow({ mode: "open" });
  owned.add(root);
  const background = document.createElement("slot");
  background.name = "pg-art";
  const front = document.createElement("slot");
  root.replaceChildren(background, front);
  return {
    slot: front,
    split(active: boolean) {
      if (active) frame.slot = background.name;
      else if (frame.slot === background.name) frame.removeAttribute("slot");
    },
    dispose() {
      this.split(false);
      root.replaceChildren(front);
    },
  };
}

// Keep each section in one live, device-resolution slot throughout a scroll.
// Moving the slot into a fresh canvas as it crosses a fixed lens can expose
// an empty frame before the first paint.
export function scrollRegions(main: HTMLElement, frame: HTMLElement, invalidate: () => void,
  fallback: (error: unknown) => void) {
  if (main.shadowRoot && !owned.has(main.shadowRoot)) throw new Error("Existing shadow tree");
  if (Array.from(main.children).some(n => !(n instanceof HTMLElement) || n.hasAttribute("slot"))) {
    throw new Error("Unsupported section layout");
  }
  const root = main.shadowRoot ?? main.attachShadow({ mode: "open" });
  if (!owned.has(root)) {
    root.append(document.createElement("slot"));
    owned.add(root);
  }
  // The compositor can scroll ordinary layers ahead of a fixed WebGL canvas.
  // Keep the document's scroll range in flow, but present the live slots at
  // the exact offset sampled by the bar. Leave them in flow until it draws.
  const extent = document.createElement("div");
  const content = document.createElement("div");
  extent.style.overflow = "clip";
  extent.append(content);
  root.append(extent);
  const items: Section[] = [];
  const events = new AbortController();
  const { signal } = events;
  const sample = document.createElement("canvas");
  const ctx = sample.getContext("2d");
  const resize = new ResizeObserver(measure);
  let left = 0, width = 0, height = 0;
  let presented: number | undefined;
  let art: HTMLCanvasElement | undefined;

  function present(y: number) {
    if (presented === y) return;
    if (presented === undefined) {
      // A zero-height anchor stays pinned all the way to the last row.
      content.style.cssText = "position:sticky;top:0;height:0;will-change:transform";
    }
    content.style.transform = `translateY(${-y}px)`;
    presented = y;
  }
  function dispose() {
    events.abort();
    resize.disconnect();
    for (const item of items) {
      item.artwork?.dispose();
      if (item.node.slot === item.slot.name) item.node.removeAttribute("slot");
      item.slot.remove();
      item.canvas.remove();
    }
    extent.remove();
  }
  function layout(page: PageOrder, pad: number) {
    let x0 = innerWidth, x1 = 0, y1 = 0;
    for (const shell of page.levels.keys()) {
      const rect = shell.getBoundingClientRect();
      x0 = Math.min(x0, rect.left);
      x1 = Math.max(x1, rect.right);
      y1 = Math.max(y1, rect.bottom);
    }
    // Keep the fixed foreground in viewport coordinates. A scrim can
    // cover every row until the last portal finishes fading out.
    if (page.portals.length || main.hasAttribute("data-glass-portals")) {
      x0 = 0;
      x1 = document.documentElement.clientWidth;
    }
    if (page.portals.length) y1 = innerHeight;
    left = Math.max(0, Math.floor(x0 - pad));
    width = Math.min(document.documentElement.clientWidth, Math.ceil(x1 + pad)) - left;
    height = Math.min(innerHeight, Math.ceil(y1 + pad));
    frame.style.left = left + "px";
    frame.style.width = width + "px";
    frame.style.height = height + "px";
    measure();
  }
  function measure() {
    if (signal.aborted || !height) return;
    let start = 0;
    for (const item of items) {
      const rect = item.node.getBoundingClientRect();
      item.start = start;
      item.end = start += rect.height;
      const css = rect.height + "px";
      if (item.canvas.style.height !== css) item.canvas.style.height = css;
    }
    extent.style.height = start + "px";
    invalidate();
  }
  function publish(output?: HTMLCanvasElement, area?: Area) {
    if (signal.aborted) return;
    if (art !== output) {
      art = output;
      items[0]?.artwork?.split(!!output);
      measure();
    } else if (items[0]?.artwork && items[0].end > window.scrollY) {
      if (area && (area.top * items[0].end >= window.scrollY + height ||
          area.bottom * items[0].end <= window.scrollY || area.right * main.clientWidth <= left ||
          area.left * main.clientWidth >= left + width)) return;
      invalidate();
    }
  }
  function add(node: HTMLElement) {
    const slot = document.createElement("slot");
    slot.name = "pg-region-" + items.length;
    const canvas = document.createElement("canvas") as Drawable;
    canvas.setAttribute("content", "drawable");
    canvas.style.cssText = "display:block;width:100%";
    const context = canvas.getContext("2d") as Paint | null;
    if (!context?.drawElementImage) throw new Error("Native section painting unavailable");
    const live = document.createElement("div");
    live.style.cssText = "display:flow-root;width:100%";
    live.setAttribute("drawable", "");
    canvas.append(live);
    const artwork = items.length ? undefined : separateArt(node);
    if (artwork) {
      canvas.style.position = "relative";
      live.style.height = "100%";
      live.style.position = "relative";
    }
    const item: Section = { node, slot, artwork, canvas, start: 0, end: 0, ready: false };
    items.push(item);
    canvas.style.height = node.getBoundingClientRect().height + "px";
    if (artwork) {
      content.append(slot);
      artwork.slot.replaceWith(canvas);
      live.append(artwork.slot);
    } else {
      live.append(slot);
      content.append(canvas);
    }
    node.slot = slot.name;
    canvas.addEventListener("paint", () => {
      if (signal.aborted) return;
      try {
        const rect = live.getBoundingClientRect();
        const w = Math.round(rect.width * devicePixelRatio);
        const h = Math.round(rect.height * devicePixelRatio);
        if (!w || !h) return;
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
          canvas.updateElementGeometry(live, { canvasTransform: new DOMMatrix() });
        }
        context.clearRect(0, 0, w, h);
        context.drawElementImage(live, 0, 0, w, h);
        item.ready = true;
        if (item.start < window.scrollY + height && item.end > window.scrollY) invalidate();
      } catch (error) { fallback(error); }
    }, { signal });
    canvas.addEventListener("contextlost", fallback, { signal });
    resize.observe(node);
    canvas.requestPaint();
  }
  function upload(gl: WebGL2RenderingContext, w: number, h: number, y: number) {
    let compositing = false;
    const pageWidth = main.clientWidth;
    for (const item of items) {
      const top = Math.max(y, item.start), bottom = Math.min(y + height, item.end);
      if (bottom <= top) continue;
      if (!item.ready) return false;
      const source = item.canvas;
      const first = Math.round((top - y) * h / height);
      const rows = Math.round((bottom - y) * h / height) - first;
      if (!rows) continue;
      const sx = source.width / pageWidth, sy = source.height / (item.end - item.start);
      const backdrop = item.artwork && art;
      // Directly sample a single device-scale section. At seams, combine
      // the two cropped areas before making a single WebGL transfer.
      if (!backdrop && first === 0 && rows === h && Math.round(sx * width) === w &&
          Math.round(sy * height) === h && source.width >= w && source.height >= h) {
        gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, Math.min(source.width - w, Math.round(left * sx)));
        gl.pixelStorei(gl.UNPACK_SKIP_ROWS, Math.min(source.height - h, Math.round((top - item.start) * sy)));
        try {
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, source);
        } finally {
          gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
          gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
        }
        return true;
      }
      if (!ctx) throw new Error("No 2D context for section sampling");
      if (!compositing) {
        if (sample.width !== w) sample.width = w;
        if (sample.height !== h) sample.height = h;
        ctx.clearRect(0, 0, w, h);
        compositing = true;
      }
      const composite = (layer: HTMLCanvasElement) => {
        const scaleX = layer.width / pageWidth, scaleY = layer.height / (item.end - item.start);
        ctx.drawImage(layer, left * scaleX, (top - item.start) * scaleY, width * scaleX,
          (bottom - top) * scaleY, 0, first, w, rows);
      };
      if (backdrop) composite(backdrop);
      composite(source);
    }
    if (!compositing) return false;
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, sample);
    return true;
  }
  try {
    for (const section of main.children) add(section as HTMLElement);
  } catch (error) {
    dispose();
    throw error;
  }
  return { upload, present, dispose, layout, publish };
}
