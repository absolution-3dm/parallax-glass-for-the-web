import { orderPage, type PageOrder } from "./page-order";

/** Back to front. Entry zero contains ordinary paint. Each further entry
 * begins with glass and includes the siblings above it until the next glass. */
export function splitPlanes<T>(branches: { node: T; z: number; glass: boolean; ordinary?: boolean }[]) {
  const planes: T[][] = [[]];
  // Static block content paints before positioned auto/zero overlays,
  // including overlays declared before the article in JSX.
  const ordered = [...branches].sort((a, b) => a.z - b.z || Number(!!b.ordinary) - Number(!!a.ordinary));
  for (const { node, glass } of ordered) {
    if (glass) planes.push([]);
    planes[planes.length - 1].push(node);
  }
  return planes[0].length && planes.length > 1 ? planes : undefined;
}

export const surfaceSelector = '[data-glass-backdrop="true"]:not([data-glass-css]), .glass-shell:not([data-glass-css])';
const boundary = "[data-glass-root], [data-glass-renderer]:not([data-glass-planes]), [data-glass-source], canvas";
const owned = new WeakMap<ShadowRoot, HTMLSlotElement>();
const assigned = new WeakMap<HTMLElement, string>();
const labelDrawables = new WeakSet<Element>();

export type ScenePlan = {
  mode: "overlay" | "flow" | "scroll" | "viewport";
  page?: PageOrder;
  planes: HTMLElement[][];
  header?: HTMLElement;
  footer?: HTMLElement;
};

type Branch = {
  node: HTMLElement;
  style: CSSStyleDeclaration;
  glass: boolean;
  z: number;
  ordinary: boolean;
};

// One native scrollport. The sticky edges stay in the browser's flow.
// They share the same input image. Keep the entire article together.
function scrollPlan(branches: Branch[]): ScenePlan | undefined {
  let header: HTMLElement | undefined, footer: HTMLElement | undefined;
  const base: HTMLElement[] = [];
  const pinned: HTMLElement[] = [];
  for (const { node, style, glass, z } of branches) {
    if (style.position === "sticky") {
      if (!glass || z <= 0 || parseFloat(style.marginTop) || parseFloat(style.marginBottom)) return;
      if (node === branches[0].node && style.top !== "auto") header = node;
      else if (node === branches[branches.length - 1].node && style.bottom !== "auto") footer = node;
      else return;
      pinned.push(node);
    } else {
      if (!["static", "relative"].includes(style.position) || z > 0) return;
      base.push(node);
    }
  }
  if (!base.length || !pinned.length) return;
  return { mode: "scroll", planes: [base, pinned], header, footer };
}

// A portal must be owned by this React tree. Do not search the body.
export function portalMount(shell: HTMLElement) {
  if (!shell.isConnected || shell.ownerDocument !== document ||
      shell.closest("[data-glass-root], [data-glass-renderer], canvas")) return;
  let mount = shell;
  while (mount.parentElement && mount.parentElement !== document.body) mount = mount.parentElement;
  return mount.parentElement === document.body ? mount : undefined;
}

// The scene must span the document, not an arbitrary ancestor of a
// fixed control. Never include a sibling application or an unrelated portal.
function pagePlan(host: HTMLElement, branches: Branch[], portals: Set<HTMLElement>): ScenePlan | undefined {
  // A display:contents wrapper has no paint or containing block. Classify
  // fixed-only subtrees without pulling ordinary scrolling content forward.
  function fixedZ(node: HTMLElement): number | undefined {
    const style = getComputedStyle(node);
    if (style.position === "fixed") return Number(style.zIndex) || 0;
    if (style.display !== "contents" || !node.childElementCount) return;
    let z = 0;
    for (const child of node.children) {
      const value = child instanceof HTMLElement ? fixedZ(child) : undefined;
      if (value === undefined || value <= 0) return;
      z = Math.max(z, value);
    }
    return z;
  }
  const fixed = branches.flatMap(branch => {
    const z = fixedZ(branch.node);
    return z === undefined ? [] : [{ ...branch, z }];
  });
  if (!fixed.length || fixed.some(b => b.z <= 0 || !b.glass)) return;
  const page = branches.filter(b => !fixed.some(bar => bar.node === b.node));
  if (!page.length || page.some(b => !["relative", "static"].includes(b.style.position) || b.z > 0)) return;
  const rect = host.getBoundingClientRect();
  if (Math.abs(rect.top + window.scrollY) > 1 || Math.abs(rect.left) > 1 ||
      Math.abs(rect.width - document.documentElement.clientWidth) > 1 ||
      rect.bottom + window.scrollY < window.innerHeight - 1) return;
  for (let ancestor: HTMLElement | null = host; ancestor && ancestor !== document.body; ancestor = ancestor.parentElement) {
    const style = getComputedStyle(ancestor);
    if (style.transform !== "none" || style.filter !== "none" || style.perspective !== "none" ||
        style.contain !== "none" || !["visible", "clip"].includes(style.overflowY)) return;
  }
  const pinned = fixed.sort((a, b) => a.z - b.z).map(b => b.node);
  const popups: HTMLElement[] = [];
  for (const shell of portals) {
    const mount = portalMount(shell);
    if (!mount || !shell.matches(surfaceSelector)) continue;
    const style = getComputedStyle(mount);
    if (style.display === "none" || style.position !== "fixed" || !(Number(style.zIndex) > fixed[fixed.length - 1].z)) continue;
    if (!shell.matches("div.glass-surface") || shell.querySelector(boundary + ",iframe,video,dialog,[popover]")) continue;
    popups.push(shell);
  }
  return { mode: "viewport", planes: [page.map(b => b.node), pinned, []],
    page: orderPage(host, pinned, popups, surfaceSelector) };
}

function plan(host: HTMLElement, root: HTMLElement, portals: Set<HTMLElement>): ScenePlan | undefined {
  if (!host.matches("div,section,article,main,aside,header,footer,nav,figure") ||
      (host.shadowRoot && !owned.has(host.shadowRoot)) ||
      host.children.length < 2 || !host.clientWidth || !host.clientHeight) return;
  const layout = getComputedStyle(host);
  const clipped = (overflow: string) => overflow === "hidden" || overflow === "clip";
  const scroll = layout.overflowY === "auto" || layout.overflowY === "scroll";
  const viewport = layout.overflowY === "visible" && (host.parentElement === root ||
    Array.from(host.children).some(child => getComputedStyle(child).position === "fixed"));
  if ((!scroll && !viewport && (layout.position === "static" || !clipped(layout.overflowX) || !clipped(layout.overflowY))) ||
      host.querySelector(boundary + ",iframe,video,dialog,[popover]") ||
      Array.from(host.querySelectorAll("[drawable]")).some(node => !labelDrawables.has(node)) ||
      Array.from(host.childNodes).some(n => n.nodeType === 3 && n.textContent?.trim())) return;
  const branches: Branch[] = [];
  const block = (layout.display === "block" || layout.display === "flow-root") &&
    layout.writingMode === "horizontal-tb" && ![layout.paddingLeft, layout.paddingTop,
      layout.paddingRight, layout.paddingBottom].some(value => parseFloat(value));
  for (const node of host.children) {
    if (!(node instanceof HTMLElement) || (node.hasAttribute("slot") && assigned.get(node) !== node.slot)) return;
    const style = getComputedStyle(node);
    const ordinary = style.position === "static";
    const glass = node.matches(surfaceSelector) || !!node.querySelector(surfaceSelector);
    branches.push({ node, style, z: ordinary ? 0 : Number.parseInt(style.zIndex) || 0, glass, ordinary });
  }
  if (viewport) return block ? pagePlan(host, branches, portals) : undefined;
  if (scroll) return block ? scrollPlan(branches) : undefined;
  const planes = splitPlanes(branches);
  if (!planes || planes.length > 9) return;
  const top = planes[planes.length - 1];
  let flow = false;
  for (const { node, style, ordinary, glass } of branches) {
    if (style.position === "absolute") continue;
    if (style.position === "relative" && top.includes(node)) continue;
    // Project all normal siblings into the same block formatting context.
    // Moving individual flex/grid items would alter their measured geometry.
    if (!block || glass || (!ordinary && style.position !== "relative") || !planes[0].includes(node)) return;
    flow = true;
  }
  if (flow && (top.some(node => getComputedStyle(node).position !== "absolute") || host.clientHeight > 4096)) return;
  if (Number.parseInt(getComputedStyle(top[0]).zIndex) < 0) return;
  return { mode: flow ? "flow" : "overlay", planes };
}

export function discoverScenes(root: HTMLElement, ancestors: WeakSet<HTMLElement>, portals: Set<HTMLElement>) {
  const scenes = new Map<HTMLElement, ScenePlan>();
  const checked = new Set<HTMLElement>();
  for (const lens of root.querySelectorAll<HTMLElement>(surfaceSelector)) {
    if (lens.closest(boundary) !== root) continue;
    for (let node: HTMLElement | null = lens; node && node !== root && !ancestors.has(node); node = node.parentElement) {
      ancestors.add(node);
    }
    for (let host = lens.parentElement; host && host !== root; host = host.parentElement) {
      if (checked.has(host)) break;
      checked.add(host);
      if (host.closest(surfaceSelector)) continue;
      const scene = plan(host, root, portals);
      if (scene) {
        scenes.set(host, scene);
        break;
      }
    }
  }
  // A scrollport owns its article. Glass inside the article keeps CSS.
  // Elsewhere prefer the innermost eligible scene. Never nest drawables.
  for (const host of scenes.keys()) {
    for (let parent = host.parentElement; parent && parent !== root; parent = parent.parentElement) {
      if (scenes.get(parent)?.mode === "scroll" || scenes.get(parent)?.mode === "viewport") {
        scenes.delete(host);
        break;
      }
      scenes.delete(parent);
    }
  }
  return scenes;
}

// Only our own slots move into the canvas. React continues to own every
// original parent/child pair, including keyed removals, focus and event paths.
export function projectScene(host: HTMLElement, initial: ScenePlan) {
  const { mode, planes } = initial;
  let header: HTMLElement | undefined, footer: HTMLElement | undefined;
  const scrolling = mode === "scroll";
  const viewport = mode === "viewport";
  let page: PageOrder | undefined;
  const savedTop = host.scrollTop;
  if (host.shadowRoot && !owned.has(host.shadowRoot)) throw new Error("Existing shadow tree");
  const shadow = host.shadowRoot ?? host.attachShadow({ mode: "open" });
  let top = owned.get(shadow);
  if (!top) {
    if (shadow.childNodes.length) throw new Error("Existing shadow tree");
    top = document.createElement("slot");
    owned.set(shadow, top);
    shadow.append(top);
  }
  const frame = document.createElement("div");
  frame.style.cssText = scrolling || viewport ? "position:relative;display:flow-root" : "position:absolute;inset:0";
  const layers = planes.slice(1, -1).map((_, index) => ({ id: String(index) }));
  function wrapper(index: number) {
    const node = document.createElement("div");
    node.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
    if (index) {
      node.dataset.glassLayer = layers[index - 1].id;
      if (viewport) node.style.transform = "translateZ(0)";
    }
    const slot = document.createElement("slot");
    slot.name = "pg-plane-" + index;
    slot.style.pointerEvents = "auto";
    node.append(slot);
    frame.append(node);
    return node;
  }
  const drawable = wrapper(0);
  const foregrounds = viewport ? [wrapper(1)] : layers.map((_, index) => wrapper(index + 1));
  const leading = document.createElement("slot");
  leading.name = "pg-plane-header";
  if (scrolling) shadow.insertBefore(leading, top);
  shadow.insertBefore(frame, top);
  const spacer = document.createElement("div");
  if (mode !== "overlay") {
    drawable.style.cssText = "position:relative;display:flow-root;box-sizing:border-box;width:100%;height:auto;pointer-events:none";
  }
  if (viewport) drawable.style.minHeight = "100dvh";
  if (mode === "flow") shadow.insertBefore(spacer, frame);
  const assignments = new Map<HTMLElement, number>();
  function assign(scene: ScenePlan) {
    const { planes } = scene;
    if (scene.page) {
      for (const [shell, label] of page?.labels ?? []) {
        if (scene.page.labels.get(shell) === label) continue;
        label.removeAttribute("drawable");
        labelDrawables.delete(label);
      }
      page = scene.page;
      for (const label of page.labels.values()) {
        labelDrawables.add(label);
        if (!label.hasAttribute("drawable")) label.setAttribute("drawable", "");
      }
      // Keep one foreground slot even for an empty top pass. Only optical
      // dependencies change on portal updates. The page canvas stays mounted.
      const count = Math.max(1, page.passes - 1);
      layers.splice(count);
      while (layers.length < count) layers.push({ id: String(layers.length) });
      host.dataset.glassPlanes = String(page.passes);
    }
    const oldHeader = header;
    const barsChanged = header !== scene.header || footer !== scene.footer;
    header = scene.header;
    footer = scene.footer;
    const next = new Map<HTMLElement, number>();
    planes.forEach((group, i) => group.forEach(node => next.set(node, i)));
    for (const [node, i] of assignments) {
      if (!assigned.has(node) || (next.get(node) === i && (oldHeader === node) === (header === node))) continue;
      if (assigned.get(node) === node.slot) node.removeAttribute("slot");
      assigned.delete(node);
    }
    assignments.clear();
    for (const [node, i] of next) {
      assignments.set(node, i);
      if (i === planes.length - 1 && node !== header) continue;
      const name = node === header ? leading.name : "pg-plane-" + i;
      assigned.set(node, name);
      if (node.slot !== name) node.slot = name;
    }
    if (barsChanged) {
      layout?.disconnect();
      if (header) layout?.observe(header);
      if (footer) layout?.observe(footer);
    }
    if (barsChanged || mode === "flow") syncLayout();
  }

  // The sticky bars reserve their original layout space in the source.
  // Offset the wrapper by the same amount so the canvas starts at scrollTop=0.
  // For an auto-height card the spacer alone preserves the original flow.
  function syncLayout() {
    if (scrolling) {
      const start = header?.getBoundingClientRect().height ?? 0;
      const end = footer?.getBoundingClientRect().height ?? 0;
      drawable.style.paddingBlock = start + "px " + end + "px";
      frame.style.marginBlock = -start + "px " + -end + "px";
    } else if (mode === "flow") {
      spacer.style.height = drawable.getBoundingClientRect().height + "px";
    }
  }
  const layout = mode === "overlay" || viewport ? undefined : new ResizeObserver(syncLayout);
  assign(initial);
  if (mode === "flow") layout?.observe(drawable);
  if (scrolling && host.scrollTop !== savedTop) host.scrollTop = savedTop;
  function plane(node: HTMLElement) {
    const level = page?.levels.get(node);
    if (level !== undefined) return level;
    let branch = node;
    while (branch.parentElement && branch.parentElement !== host) branch = branch.parentElement;
    return (assignments.get(branch) ?? planes.length - 1) - 1;
  }
  function release() {
    const y = host.scrollTop;
    layout?.disconnect();
    for (const label of page?.labels.values() ?? []) {
      label.removeAttribute("drawable");
      labelDrawables.delete(label);
    }
    for (const node of assignments.keys()) {
      if (assigned.has(node) && assigned.get(node) === node.slot) node.removeAttribute("slot");
      assigned.delete(node);
    }
    assignments.clear();
    leading.remove();
    frame.remove();
    spacer.remove();
    if (scrolling && host.scrollTop !== y) host.scrollTop = y;
    delete host.dataset.glassLayout;
    delete host.dataset.glassRenderer;
    delete host.dataset.glassPlanes;
    delete host.dataset.glassRatio;
    delete host.dataset.glassActive;
    delete host.dataset.glassTotal;
  }
  host.dataset.glassLayout = mode;
  host.dataset.glassPlanes = String(page?.passes ?? planes.length - 1);
  host.dataset.glassRenderer = "css";
  return { drawable, layers, projection: { foregrounds, plane, get page() { return page; }, scrollHost: scrolling ? host : undefined }, assign, release };
}
