import { orderPage } from "./page-order";
import { managedDrawables, regionArtwork, surfaceSelector } from "./root-planes";
import type { GlassRenderer, preparePreview, renderGlass } from "./studio/render-glass";
import type { StudioSettings } from "./studio/studio-settings";
import { isElementNearViewport } from "./viewport-visibility";

type Renderer = { renderGlass: typeof renderGlass; preparePreview: typeof preparePreview };
type Settings = Partial<StudioSettings>;
export const materials = new WeakMap<HTMLElement, Settings>();

// The enclosing viewport owns the scrolling content. A full-bleed inert
// illustration can supply a separate texture without moving any controls.
// In native scrolling mode the first preview publishes its own output.
// A composited viewport shares its WebGL context with that preview.
export function watchPreviews(regions: HTMLElement, outer: HTMLElement, module: Renderer,
  ratio: number | "auto", defaults?: Settings, publish?: GlassRenderer["publish"]) {
  const previews = new Map<HTMLElement, ReturnType<typeof watch>>();
  function watch(host: HTMLElement, frame: HTMLElement, art: HTMLElement) {
    const firstRegion = host === regions.firstElementChild;
    const underlay = !publish && firstRegion;
    const lifetime = new AbortController();
    const { signal } = lifetime;
    let runtime: GlassRenderer | undefined;
    let output: HTMLCanvasElement | undefined;
    let started = false;
    let settings: Settings | undefined;
    let levels = new Map<HTMLElement, number>();
    function plane(node: HTMLElement) {
      const owner = node.classList.contains("glass-segmented-drag-surface")
        ? node.closest<HTMLElement>(".glass-segmented-surface") : node;
      return owner ? levels.get(owner) ?? -1 : -1;
    }
    let layers: { id: string }[] = [];
    function layout() {
      // Overlapping panes read the preceding material. Controls and
      // disjoint faces can share the first draw. Their labels stay live.
      const order = orderPage(host, [host], [], surfaceSelector);
      const first = order.levels.keys().next().value;
      const next = (first && materials.get(first)) ?? defaults;
      const changed = !runtime || settings !== next || order.passes !== layers.length + 1 ||
        levels.size !== order.levels.size || [...levels].some(([node, i]) => order.levels.get(node) !== i);
      if (!changed) return;
      settings = next;
      levels = order.levels;
      layers = Array.from({ length: order.passes - 1 }, (_, i) => ({ id: String(i) }));
      host.dataset.glassPlanes = String(order.passes);
      runtime?.update(settings, null, null, layers);
    }
    function dispose() {
      if (signal.aborted) return;
      lifetime.abort();
      runtime?.dispose();
      if (output) managedDrawables.delete(output);
      art.inert = false;
      delete host.dataset.glassRenderer;
      delete host.dataset.glassPlanes;
    }
    async function start() {
      if (started || signal.aborted) return;
      if (!firstRegion && !isElementNearViewport(host, 1.5 * window.innerHeight)) return;
      started = true;
      window.removeEventListener("scroll", start);
      try {
        const prepared = firstRegion ? undefined : await module.preparePreview(signal);
        if (signal.aborted) return prepared?.discard();
        if (!firstRegion && !prepared) return dispose();
        host.dataset.glassRenderer = "css";
        art.inert = true;
        layout();
        runtime = module.renderGlass(host, art, settings, mode => { host.dataset.glassRenderer = mode; },
          false, ratio, prepared, {
            preview: { outer, underlay, publish: firstRegion ? publish : undefined }, layers, projection: { foregrounds: [], plane }, onFallback: dispose,
          });
        if (!runtime) return dispose();
        if (frame.firstElementChild instanceof HTMLCanvasElement) {
          output = frame.firstElementChild;
          managedDrawables.add(output);
        }
      } catch (error) {
        dispose();
        console.warn("Using CSS glass", error);
      }
    }
    function update() {
      if (signal.aborted) return;
      if (!started) void start();
      else if (runtime) {
        runtime.setPixelRatio(ratio);
        layout();
      }
    }
    window.addEventListener("scroll", start, { signal, passive: true });
    void start();
    return { frame, update, dispose };
  }
  function sync(nextRatio: number | "auto", nextDefaults?: Settings) {
    ratio = nextRatio;
    defaults = nextDefaults;
    for (const [host, preview] of previews) {
      if (!regions.contains(host) || preview.frame.parentElement !== host || !preview.frame.inert ||
          !host.querySelector(surfaceSelector)) {
        preview.dispose();
        previews.delete(host);
      } else preview.update();
    }
    for (const frame of regions.querySelectorAll<HTMLElement>("[inert]")) {
      const host = frame.parentElement;
      if (!host || previews.has(host)) continue;
      const art = regionArtwork(frame);
      if (art) previews.set(host, watch(host, frame, art));
    }
  }
  sync(ratio, defaults);
  return { sync, dispose() { for (const preview of previews.values()) preview.dispose(); } };
}
