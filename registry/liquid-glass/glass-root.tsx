"use client";

import { useCallback, useContext, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { supportsGlassStage } from "./browser-support";
import { GlassMaterialContext } from "./paint/glass-paint";
import { samePage, transparentPortalNode } from "./page-order";
import { discoverScenes, portalMount, projectScene, surfaceSelector, type ScenePlan } from "./root-planes";
import { materials, watchPreviews } from "./region-previews";
import { observeNearViewport } from "./viewport-visibility";
import type { GlassLayer } from "./studio/glass-layers";
import type { GlassRenderer } from "./studio/render-glass";
import type { StudioSettings } from "./studio/studio-settings";

const limits = { auto: "auto", high: 2, balanced: 1.5, low: 1, css: 1 } as const;
export type GlassRootProps = {
  children: ReactNode;
  quality?: keyof typeof limits;
  onRendererChange?: (mode: "webgl" | "css") => void;
  onRendererFallback?: () => void;
  settings?: Partial<StudioSettings>;
};
type Options = Omit<GlassRootProps, "children" | "quality"> & { ratio: number | "auto" };

/** Share one optical preset across a region preview or a portal panel. */
export function GlassMaterial({ settings, children, blendWithBackdrop }: Pick<GlassRootProps, "settings" | "children"> & {
  /** Use native CSS luminosity when the region shares a stacking context with its backdrop. */
  blendWithBackdrop?: boolean;
}) {
  const parent = useContext(GlassMaterialContext);
  const value = useMemo(() => {
    const material = settings ? { ...parent, settings, local: settings } : parent;
    return blendWithBackdrop === undefined ? material : { ...material, blendWithBackdrop };
  }, [parent, settings, blendWithBackdrop]);
  return <GlassMaterialContext.Provider value={value}>{children}</GlassMaterialContext.Provider>;
}

function mountScene(host: HTMLElement, plan: ScenePlan, module: typeof import("./studio/render-glass"), options: Options) {
  const scene = projectScene(host, plan);
  let renderer: GlassRenderer | undefined;
  let previews: ReturnType<typeof watchPreviews> | undefined;
  // A portal always owns a pass. Preserve the base material when the
  // front panel overrides the lighting or blur.
  const defaults = {};
  function configure(plan: ScenePlan, opts: Options): { settings?: Options["settings"]; layers: GlassLayer[] } {
    const panels = plan.page?.portals;
    if (!panels?.length) return { settings: opts.settings, layers: scene.layers };
    const top = materials.get(panels[panels.length - 1]);
    return {
      settings: top ?? opts.settings,
      layers: scene.layers.map((layer, index) => {
        const panel = panels.find(p => plan.page?.levels.get(p) === index);
        return { ...layer, settings: (panel && materials.get(panel)) ?? (top ? opts.settings ?? defaults : undefined) };
      }),
    };
  }
  let config = configure(plan, options);
  let live = true;
  function dispose() {
    if (!live) return;
    live = false;
    previews?.dispose();
    renderer?.dispose();
    scene.release();
  }
  try {
    renderer = module.renderGlass(host, scene.drawable, config.settings, mode => {
      options.onRendererChange?.(mode);
      host.dataset.glassRenderer = mode;
    }, plan.mode === "scroll" || (plan.mode === "viewport" && !plan.native), options.ratio, undefined, {
      layers: config.layers, projection: scene.projection, onFallback: () => {
        options.onRendererFallback?.();
        dispose();
      },
    });
    if (!renderer) {
      options.onRendererFallback?.();
      dispose();
    } else if (plan.regions && host.parentElement) {
      previews = watchPreviews(plan.regions, host.parentElement, module, options.ratio, options.settings, renderer.publish);
    }
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    dispose,
    update(next: ScenePlan, opts: Options) {
      if (!live) return;
      renderer?.setPixelRatio(opts.ratio);
      const changed = !samePage(next.page, plan.page) || next.header !== plan.header || next.footer !== plan.footer || next.planes.some((group, i) => group.length !== plan.planes[i].length ||
        group.some((node, j) => node !== plan.planes[i][j]));
      if (changed) scene.assign(next);
      const nextConfig = configure(next, opts);
      if (changed || nextConfig.settings !== config.settings || opts.settings !== options.settings ||
          nextConfig.layers.some((layer, i) => layer.settings !== config.layers[i]?.settings)) {
        config = nextConfig;
        renderer?.update(config.settings, null, null, config.layers);
      }
      previews?.sync(opts.ratio, opts.settings);
      options = opts;
      plan = next;
    },
  };
}

function watchScene(host: HTMLElement, plan: ScenePlan, opts: Options) {
  const sections = Array.from(plan.regions?.children ?? []);
  let active: ReturnType<typeof mountScene> | undefined;
  let started = false, disposed = false;
  const stop = observeNearViewport(host, near => {
    if (!near || started) return;
    started = true;
    void import("./studio/render-glass").then(module => {
      if (!disposed) active = mountScene(host, plan, module, opts);
    }).catch(error => {
      if (!disposed) opts.onRendererFallback?.();
      console.warn("Using CSS glass", error);
    });
  });
  return {
    matches(next?: ScenePlan) {
      if (next?.mode !== plan.mode || next.regions !== plan.regions || next.native !== plan.native ||
          next.planes.length !== plan.planes.length) return false;
      const children = next.regions?.children;
      return !children || (children.length === sections.length && sections.every((node, i) => children[i] === node));
    },
    update(next: ScenePlan, options: Options) {
      plan = next;
      opts = options;
      active?.update(plan, opts);
    },
    dispose() {
      disposed = true;
      stop();
      active?.dispose();
    },
  };
}

function observeRoot(root: HTMLElement, options: Options, portals: Set<HTMLElement>) {
  const hosts = new Map<HTMLElement, ReturnType<typeof watchScene>>();
  let ancestors = new WeakSet<HTMLElement>();
  // Only oversubscribed pages need to exchange slots when a candidate
  // crosses the viewport. Keep observations stable across rediscovery.
  let watched = new Set<Element>();
  let visibility: IntersectionObserver | undefined;
  function watchOverflow(plans: Map<HTMLElement, ScenePlan>) {
    if (typeof IntersectionObserver === "undefined") return;
    const next = new Set<Element>();
    for (const plan of plans.values()) {
      for (const node of plan.page?.watch ?? []) next.add(node);
    }
    if (!next.size) {
      visibility?.disconnect();
      watched.clear();
      return;
    }
    // A rect touching the edge has zero visible area. Also notify when
    // it actually crosses that edge on the following frame.
    visibility ??= new IntersectionObserver(entries => {
      if (entries.some(entry => watched.has(entry.target))) sync();
    }, { threshold: [0, 0.000001] });
    for (const node of watched) if (!next.has(node)) visibility.unobserve(node);
    for (const node of next) if (!watched.has(node)) visibility.observe(node);
    watched = next;
  }
  // Only registered mounts affect order. Moving a panel changes its geometry,
  // but only a change in paint order or eligibility needs rediscovery.
  const order = (mount: Element) => {
    const style = getComputedStyle(mount);
    return [style.position, style.zIndex, style.display, style.visibility, transparentPortalNode(mount, style)].join("/");
  };
  const ordering = new WeakMap<Element, string>();
  const orderChanged = (target: EventTarget | null) => target instanceof HTMLElement &&
    ordering.has(target) && order(target) !== ordering.get(target);
  const mounts = new MutationObserver(records => {
    if (records.some(({ target, attributeName, addedNodes, removedNodes }) => {
      if (target === document.body) {
        // A DOM move can change the tie-breaker without any z-index edits.
        return [...addedNodes, ...removedNodes].some(n => n instanceof HTMLElement && ordering.has(n));
      }
      return target instanceof HTMLElement && (attributeName === "open" || attributeName === "popover" ||
        attributeName === "data-glass-css" || attributeName === "data-glass-backdrop" || orderChanged(target));
    })) sync();
  });
  function sync() {
    mounts.disconnect();
    // A single auto-z portal can also move behind its application.
    if (portals.size) mounts.observe(document.body, { childList: true });
    for (const shell of portals) {
      const mount = portalMount(shell);
      if (!mount) continue;
      // The inner surface can hide independently of its fixed mount.
      for (let node: HTMLElement | null = shell; node && node !== document.body; node = node.parentElement) {
        ordering.set(node, order(node));
        // Libraries also use data attributes to show portals without animation.
        mounts.observe(node, { attributes: true });
      }
    }
    ancestors = new WeakSet();
    const plans = discoverScenes(root, ancestors, portals);
    watchOverflow(plans);
    // All budget candidates can be off screen. Keep the intersection
    // observer alive without allocating an empty viewport.
    for (const [host, plan] of plans) if (plan.page?.passes === 0) plans.delete(host);
    for (const [host, scene] of hosts) {
      if (!scene.matches(plans.get(host))) {
        scene.dispose();
        hosts.delete(host);
      }
    }
    for (const [host, plan] of plans) {
      const scene = hosts.get(host);
      if (scene) scene.update(plan, options);
      else hosts.set(host, watchScene(host, plan, options));
    }
  }
  // Geometry and pointer movement are already observed by renderGlass.
  // Watch topology, including a previously empty scene gaining a sibling.
  const observer = new MutationObserver(records => {
    if (records.some(({ target, type, attributeName, addedNodes, removedNodes }) => {
      if (!(target instanceof HTMLElement)) return false;
      if (attributeName?.startsWith("data-glass-")) return true;
      const parent = target.parentElement;
      if (hosts.has(target) || (parent && hosts.has(parent))) return true;
      if (type === "attributes") {
        // Ignore unrelated style changes without querying the application
        // subtree. Only the scene host and its own branches affect ordering.
        if (!ancestors.has(target) && !(parent && ancestors.has(parent))) return false;
        const active = target.closest<HTMLElement>("[data-glass-planes]");
        return !active || (active.dataset.glassLayout === "viewport" && ancestors.has(target));
      }
      if (target.closest(surfaceSelector)) {
        return [...addedNodes, ...removedNodes].some(node => node instanceof HTMLElement &&
          (node.matches(surfaceSelector) || !!node.querySelector(surfaceSelector)));
      }
      return ancestors.has(target) || !!target.querySelector(surfaceSelector) ||
        Array.from(hosts.keys()).some(host => !root.contains(host) || host.contains(target));
    })) sync();
  });
  observer.observe(root, { subtree: true, childList: true, attributes: true,
    attributeFilter: ["data-glass-backdrop", "data-glass-css", "class", "style", "hidden"] });
  // showPopover() changes the pseudo-class without changing an attribute.
  const toggle = (event: Event) => {
    if (event.target instanceof HTMLElement && portals.has(event.target)) sync();
  };
  // Fades can start and finish without a DOM mutation. Replan only if
  // the registered portal gained or lost eligibility.
  const motion = (event: Event) => {
    if (orderChanged(event.target)) sync();
  };
  const motionEvents = ["transitionrun", "transitionend", "transitioncancel", "animationstart", "animationend", "animationcancel"];
  for (const type of motionEvents) document.addEventListener(type, motion, true);
  document.addEventListener("toggle", toggle, true);
  window.addEventListener("resize", sync);
  sync();
  return {
    sync,
    update(next: Options) { options = next; sync(); },
    dispose() {
      for (const type of motionEvents) document.removeEventListener(type, motion, true);
      document.removeEventListener("toggle", toggle, true);
      window.removeEventListener("resize", sync);
      observer.disconnect();
      mounts.disconnect();
      watched.clear();
      visibility?.disconnect();
      for (const scene of hosts.values()) scene.dispose();
    },
  };
}

/** Experimental. Discover bounded scenes, page navigation and React portals under one app root. */
export function GlassRoot({ children, quality = "auto", settings, onRendererChange, onRendererFallback }: GlassRootProps) {
  const element = useRef<HTMLDivElement>(null);
  const watcher = useRef<ReturnType<typeof observeRoot> | undefined>(undefined);
  const options = useRef<Options>({ ratio: limits[quality], settings });
  const portals = useRef(new Set<HTMLElement>());
  const pending = useRef(false);
  const register = useCallback((node: HTMLElement, local?: Options["settings"]) => {
    const portal = !node.closest("[data-glass-root]");
    if (!portal && !local) return () => {};
    const notify = () => {
      if (pending.current) return;
      pending.current = true;
      queueMicrotask(() => {
        pending.current = false;
        watcher.current?.sync();
      });
    };
    if (local) materials.set(node, local);
    if (portal) portals.current.add(node);
    notify();
    return () => {
      if (local) materials.delete(node);
      if (portal) portals.current.delete(node);
      notify();
    };
  }, []);
  const material = useMemo(() => ({ settings, register }), [settings, register]);
  const enabled = quality !== "css";
  useLayoutEffect(() => {
    options.current = { ratio: limits[quality], settings, onRendererChange, onRendererFallback };
    watcher.current?.update(options.current);
  }, [quality, settings, onRendererChange, onRendererFallback]);
  useLayoutEffect(() => {
    if (!enabled || !element.current || !supportsGlassStage()) return;
    const current = watcher.current = observeRoot(element.current, options.current, portals.current);
    return () => {
      current.dispose();
      watcher.current = undefined;
    };
  }, [enabled]);
  return (
    <div data-glass-root="" style={{ display: "contents" }} ref={element}>
      <GlassMaterialContext.Provider value={material}>{children}</GlassMaterialContext.Provider>
    </div>
  );
}
