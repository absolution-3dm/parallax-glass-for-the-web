"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { supportsGlassStage } from "./browser-support";
import { GlassMaterialContext } from "./paint/glass-paint";
import { samePage } from "./page-order";
import { discoverScenes, portalMount, projectScene, surfaceSelector, type ScenePlan } from "./root-planes";
import { observeNearViewport } from "./viewport-visibility";
import type { GlassRenderer, renderGlass } from "./studio/render-glass";
import type { StudioSettings } from "./studio/studio-settings";

const limits = { auto: "auto", high: 2, balanced: 1.5, low: 1, css: 1 } as const;
export type GlassRootProps = {
  children: ReactNode;
  quality?: keyof typeof limits;
  settings?: Partial<StudioSettings>;
};
type Options = { ratio: number | "auto"; settings?: Partial<StudioSettings> };

function mountScene(host: HTMLElement, plan: ScenePlan, draw: typeof renderGlass, options: Options) {
  const scene = projectScene(host, plan);
  let renderer: GlassRenderer | undefined;
  let live = true;
  function dispose() {
    if (!live) return;
    live = false;
    renderer?.dispose();
    scene.release();
  }
  try {
    renderer = draw(host, scene.drawable, options.settings, mode => {
      host.dataset.glassRenderer = mode;
    }, plan.mode === "scroll" || plan.mode === "viewport", options.ratio, undefined, {
      layers: scene.layers, projection: scene.projection, onFallback: dispose,
    });
    if (!renderer) dispose();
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
      if (changed || opts.settings !== options.settings) {
        renderer?.update(opts.settings, null, null, scene.layers);
      }
      options = opts;
      plan = next;
    },
  };
}

function watchScene(host: HTMLElement, plan: ScenePlan, opts: Options) {
  let active: ReturnType<typeof mountScene> | undefined;
  let started = false, disposed = false;
  const stop = observeNearViewport(host, near => {
    if (!near || started) return;
    started = true;
    void import("./studio/render-glass").then(({ renderGlass }) => {
      if (!disposed) active = mountScene(host, plan, renderGlass, opts);
    }).catch(error => console.warn("Using CSS glass", error));
  });
  return {
    matches(next?: ScenePlan) {
      return next?.mode === plan.mode && next.planes.length === plan.planes.length;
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
  // Only registered mounts affect order. Moving a panel changes its geometry,
  // but only a change in paint order or eligibility needs rediscovery.
  const order = (mount: Element) => {
    const style = getComputedStyle(mount);
    return [style.position, style.zIndex, style.display, style.visibility, style.opacity === "0"].join("/");
  };
  const ordering = new WeakMap<Element, string>();
  const mounts = new MutationObserver(records => {
    if (records.some(({ target, attributeName, addedNodes, removedNodes }) => {
      if (target === document.body) {
        // A DOM move can change the tie-breaker without any z-index edits.
        return [...addedNodes, ...removedNodes].some(n => n instanceof HTMLElement && ordering.has(n));
      }
      return target instanceof HTMLElement && (attributeName?.startsWith("data-glass-") ||
        (ordering.has(target) && order(target) !== ordering.get(target)));
    })) sync();
  });
  function sync() {
    mounts.disconnect();
    if (portals.size > 1) mounts.observe(document.body, { childList: true });
    for (const shell of portals) {
      const mount = portalMount(shell);
      if (!mount) continue;
      ordering.set(mount, order(mount));
      const filter = ["data-glass-css", "data-glass-backdrop"];
      mounts.observe(mount, { attributes: true, attributeFilter: ["class", "style", "hidden", ...filter] });
      if (mount !== shell) mounts.observe(shell, { attributes: true, attributeFilter: filter });
    }
    ancestors = new WeakSet();
    const plans = discoverScenes(root, ancestors, portals);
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
    attributeFilter: ["data-glass-backdrop", "data-glass-css", "class", "style"] });
  window.addEventListener("resize", sync);
  sync();
  return {
    sync,
    update(next: Options) { options = next; sync(); },
    dispose() {
      window.removeEventListener("resize", sync);
      observer.disconnect();
      mounts.disconnect();
      for (const scene of hosts.values()) scene.dispose();
    },
  };
}

/** Experimental. Discover bounded scenes and fixed navigation below one app root. */
export function GlassRoot({ children, quality = "auto", settings }: GlassRootProps) {
  const element = useRef<HTMLDivElement>(null);
  const watcher = useRef<ReturnType<typeof observeRoot> | undefined>(undefined);
  const options = useRef<Options>({ ratio: limits[quality], settings });
  const portals = useRef(new Set<HTMLElement>());
  const pending = useRef(false);
  const register = useCallback((node: HTMLElement) => {
    if (node.closest("[data-glass-root]")) return () => {};
    const notify = () => {
      if (pending.current) return;
      pending.current = true;
      queueMicrotask(() => {
        pending.current = false;
        watcher.current?.sync();
      });
    };
    portals.current.add(node);
    notify();
    return () => { portals.current.delete(node); notify(); };
  }, []);
  const material = useMemo(() => ({ settings, register }), [settings, register]);
  const enabled = quality !== "css";
  useLayoutEffect(() => {
    options.current = { ratio: limits[quality], settings };
    watcher.current?.update(options.current);
  }, [quality, settings]);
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
