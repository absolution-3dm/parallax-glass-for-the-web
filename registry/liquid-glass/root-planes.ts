import { portalContent } from "./portal-ink";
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
// Only the owning projection can admit a nested native section or a
// display-only preview canvas. Foreign canvases still disqualify a page.
export const managedDrawables = new WeakSet<Element>();

// Only move a full-size, purely decorative child. Keep the inert frame
// in its original place so a keyed preview can unmount as a unit.
export function regionArtwork(frame: HTMLElement) {
  const host = frame.parentElement;
  const art = frame.firstElementChild;
  if (!host || !frame.inert || frame.childElementCount !== 1 || hasText(frame) ||
      !(art instanceof HTMLDivElement) || art.inert || art.getAttribute("aria-hidden") !== "true" ||
      art.querySelector(surfaceSelector + ",a,button,input,select,textarea,[contenteditable],[tabindex]") ||
      !host.querySelector(surfaceSelector)) return;
  const css = getComputedStyle(frame);
  if (css.position !== "absolute" || css.inset !== "0px" || getComputedStyle(host).position === "static" ||
      !frame.clientWidth || !frame.clientHeight || art.offsetWidth !== frame.clientWidth ||
      art.offsetHeight !== frame.clientHeight) return;
  return art;
}

export type ScenePlan = {
  mode: "overlay" | "flow" | "scroll" | "viewport";
  page?: PageOrder;
  regions?: HTMLElement;
  native?: boolean;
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
function pagePlan(host: HTMLElement, branches: Branch[], portals: Set<HTMLElement>, portalOnly: boolean): ScenePlan | undefined {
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
  if ((!fixed.length && !portalOnly) || fixed.some(b => b.z <= 0 || (!portalOnly && !b.glass))) return;
  const page = branches.filter(b => !fixed.some(bar => bar.node === b.node));
  if (!page.length || page.some(b => !["relative", "static"].includes(b.style.position) || b.z > 0)) return;
  // GlassRoot itself is display:contents. For direct page content measure
  // the actual blocks that will be projected, never the application outside it.
  const contents = getComputedStyle(host).display === "contents";
  const rect = (contents ? page[0].node : host).getBoundingClientRect();
  const bottom = contents ? page[page.length - 1].node.getBoundingClientRect().bottom : rect.bottom;
  if (Math.abs(rect.top + window.scrollY) > 1 || Math.abs(rect.left) > 1 ||
      Math.abs(rect.width - document.documentElement.clientWidth) > 1 ||
      bottom + window.scrollY < window.innerHeight - 1) return;
  for (let ancestor: HTMLElement | null = host; ancestor && ancestor !== document.body; ancestor = ancestor.parentElement) {
    const style = getComputedStyle(ancestor);
    if (style.transform !== "none" || style.filter !== "none" || style.perspective !== "none" ||
        style.contain !== "none" || !["visible", "clip"].includes(style.overflowY)) return;
  }
  const pinned = fixed.sort((a, b) => a.z - b.z).map(b => b.node);
  const popups: HTMLElement[] = [];
  let topLayer: HTMLElement | undefined;
  for (const shell of portals) {
    const mount = portalMount(shell);
    if (!mount || !shell.matches(surfaceSelector)) continue;
    // The browser promotes a shown popover or modal above every stacking
    // context, even when its trigger lives in another panel. Only the front
    // native surface can keep its own DOM as the foreground.
    if (shell.matches(".glass-shell:popover-open") ||
        (shell.matches("div.glass-surface") && shell.parentElement?.matches("dialog:modal"))) {
      if (shell.checkVisibility({ visibilityProperty: true })) topLayer = shell;
      continue;
    }
    const style = getComputedStyle(mount);
    if (style.display === "none" || style.position !== "fixed") continue;
    const z = Number(style.zIndex) || 0;
    if (fixed.length ? z <= fixed[fixed.length - 1].z :
      z < 0 || (z === 0 && !(host.compareDocumentPosition(mount) & Node.DOCUMENT_POSITION_FOLLOWING))) continue;
    if (!shell.matches("div.glass-surface, div.glass-shell") || shell.closest("dialog,[popover]") ||
        shell.querySelector(boundary + ",iframe,video,dialog,[popover]") || !portalContent(shell)) continue;
    popups.push(shell);
  }
  const order = orderPage(host, pinned, popups, surfaceSelector, topLayer);
  if (portalOnly && !order.portals.length && !order.watch) return;
  const documentRoot = page.length === 1 ? page[0].node : undefined;
  const marked = documentRoot?.hasAttribute("data-glass-regions");
  const inferred = !marked && documentRoot && (managedDrawables.has(documentRoot) || previewDocument(documentRoot));
  const regions = marked || inferred ? documentRoot : undefined;
  // Reserve a stable foreground for pages with modals. Moving live labels
  // into a drawable on demand drops them for its first frame.
  const direct = !!regions && order.passes === 1 && !order.portals.length &&
    !regions.hasAttribute("data-glass-portals");
  // Retained slots are RGBA at device resolution. For large documents
  // use the bounded viewport texture instead of allocating every section.
  // Opening a portal above one fixed pass can expand the existing strip.
  // Keep the section slots mounted so neither handoff presents a blank page.
  const native = !!regions && order.passes === 1 + order.portals.length &&
    (!!inferred || regions.dataset.glassRegions === "native") && !!order.levels.size &&
    canSplitForeground(regions.firstElementChild) &&
    fixed.length === 1 && fixed[0].style.position === "fixed" &&
    regions.clientWidth * regions.clientHeight * window.devicePixelRatio ** 2 <= 32 * 1024 ** 2;
  return { mode: "viewport", planes: [native ? [] : page.map(b => b.node), direct ? [] : pinned, direct ? pinned : []],
    page: order, regions, native };
}

// The native strip inserts a full-size foreground canvas *inside* the
// first section when its artwork is split out. A grid/flex would lay out
// that canvas instead of the original children. Padding or borders would
// grow the measured height on every resize. Keep the section intact in
// the viewport renderer in those cases, even after its art moves out.
function canSplitForeground(first: Element | null) {
  if (!first?.querySelector(":scope > [inert]")) return true;
  const style = getComputedStyle(first);
  return unpaddedBlock(style) && ![style.borderLeftWidth, style.borderTopWidth,
    style.borderRightWidth, style.borderBottomWidth].some(value => parseFloat(value));
}

// An unmarked page can use independent previews when its entire main
// column consists of contiguous full-width blocks and a section owns
// full-bleed decorative artwork. A projected preview keeps its frame.
function previewDocument(main: HTMLElement) {
  if (main.tagName !== "MAIN" || hasText(main) || !unpaddedBlock(getComputedStyle(main))) return false;
  const frames = main.querySelectorAll<HTMLElement>(":scope > * > [inert]");
  if (![...frames].some(regionArtwork)) return false;
  const box = main.getBoundingClientRect();
  if (Math.abs(box.top + window.scrollY) > 1 || Math.abs(box.left) > 1 ||
      Math.abs(box.width - document.documentElement.clientWidth) > 1) return false;
  let y = box.top;
  for (const block of main.children) {
    if (!(block instanceof HTMLElement) || block.hasAttribute("slot")) return false;
    const rect = block.getBoundingClientRect();
    if (Math.abs(rect.top - y) > 1 || Math.abs(rect.left - box.left) > 1 ||
        Math.abs(rect.width - box.width) > 1) return false;
    y = rect.bottom;
  }
  return Math.abs(y - box.bottom) <= 1;
}

function hasText(host: HTMLElement) {
  return Array.from(host.childNodes).some(n => n.nodeType === 3 && n.textContent?.trim());
}

function unpaddedBlock(style: CSSStyleDeclaration) {
  return (style.display === "block" || style.display === "flow-root") &&
    style.writingMode === "horizontal-tb" && ![style.paddingLeft, style.paddingTop,
      style.paddingRight, style.paddingBottom].some(value => parseFloat(value));
}

function plan(host: HTMLElement, root: HTMLElement, portals: Set<HTMLElement>, portalOnly = false): ScenePlan | undefined {
  const contents = host === root;
  if (!host.matches("div,section,article,main,aside,header,footer,nav,figure") ||
      (host.shadowRoot && !owned.has(host.shadowRoot)) ||
      host.children.length < (portalOnly ? 1 : 2) || (!contents && (!host.clientWidth || !host.clientHeight))) return;
  const layout = getComputedStyle(host);
  const clipped = (overflow: string) => overflow === "hidden" || overflow === "clip";
  const scroll = layout.overflowY === "auto" || layout.overflowY === "scroll";
  const viewport = layout.overflowY === "visible" && (portalOnly || host.parentElement === root ||
    Array.from(host.children).some(child => getComputedStyle(child).position === "fixed"));
  if (portalOnly && !viewport) return;
  if ((!scroll && !viewport && (layout.position === "static" || !clipped(layout.overflowX) || !clipped(layout.overflowY))) ||
      Array.from(host.querySelectorAll(boundary + ",[drawable],iframe,video,[popover]," +
        (contents ? ":scope > * dialog" : "dialog"))).some(node => !managedDrawables.has(node)) ||
      hasText(host)) return;
  const branches: Branch[] = [];
  const block = unpaddedBlock(contents && host.parentElement ? getComputedStyle(host.parentElement) : layout);
  for (const node of host.children) {
    if (!(node instanceof HTMLElement) || (node.hasAttribute("slot") && assigned.get(node) !== node.slot)) return;
    const style = getComputedStyle(node);
    // A direct app dialog stays in the default slot, outside the drawable.
    if ((contents && node.matches("dialog")) || (viewport && style.display === "none")) continue;
    const ordinary = style.position === "static";
    const glass = node.matches(surfaceSelector) || !!node.querySelector(surfaceSelector);
    branches.push({ node, style, z: ordinary ? 0 : Number.parseInt(style.zIndex) || 0, glass, ordinary });
  }
  if (viewport) return block ? pagePlan(host, branches, portals, portalOnly) : undefined;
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

// Reuse an unpainted page block when its last bar unmounts. A painted
// main, direct text inside a block, or multiple siblings need projection
// one level higher so their own background and padding are sampled too.
function portalHost(root: HTMLElement) {
  const visible = Array.from(root.children).filter(node => getComputedStyle(node).display !== "none");
  const block = visible.length === 1 && visible[0];
  if (!(block instanceof HTMLElement) || !block.childElementCount || hasText(block)) return root;
  const style = getComputedStyle(block);
  return unpaddedBlock(style) && style.backgroundImage === "none" &&
    style.backgroundColor === "rgba(0, 0, 0, 0)" ? block : root;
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
  // A React portal has no in-tree lens to start the usual ancestor walk.
  // Keep discovery scoped to this root and never nest an existing scene.
  if (portals.size && !scenes.size) {
    ancestors.add(root);
    const host = portalHost(root);
    ancestors.add(host);
    if (!host.matches(surfaceSelector) && (host === root || host.closest(boundary) === root)) {
      const scene = plan(host, root, portals, true);
      if (scene) scenes.set(host, scene);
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
  const { mode, planes, native } = initial;
  const regions = native ? undefined : initial.regions;
  const sections = Array.from(regions?.children ?? []);
  const first = sections[0]?.querySelector<HTMLElement>(":scope > [inert]");
  const underlay = first && regionArtwork(first) ? sections[0] : undefined;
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
  // A shared preview moves its artwork out of the frame. Keep the
  // original discovery valid until this projection is released.
  if (initial.regions) managedDrawables.add(initial.regions);
  for (const section of sections) managedDrawables.add(section);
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
  const spacer = document.createElement("div");
  const stickyBars = viewport && !!initial.regions;
  if (stickyBars) {
    // During elastic overscroll the compositor can move a sticky canvas
    // without changing scrollY. Keep direct DOM labels on the same layer.
    // A native strip rides inside it. The full-page canvas is already sticky
    // and its frame must stay in flow to preserve the document height.
    spacer.style.cssText = "position:sticky;top:0;height:100dvh;margin-bottom:-100dvh;" +
      "transform:translateZ(0);pointer-events:none";
    if (native) {
      frame.style.cssText = "position:absolute;top:0;pointer-events:none";
      spacer.append(frame);
    }
    leading.style.pointerEvents = "auto";
    spacer.append(leading);
    shadow.insertBefore(spacer, top);
  }
  if (!native) {
    if (scrolling) shadow.insertBefore(leading, top);
    shadow.insertBefore(frame, top);
  }
  if (!native && mode !== "overlay") {
    drawable.style.cssText = "position:relative;display:flow-root;box-sizing:border-box;width:100%;height:auto;pointer-events:none";
  }
  if (viewport && !native) drawable.style.minHeight = "100dvh";
  if (mode === "flow") shadow.insertBefore(spacer, frame);
  const assignments = new Map<HTMLElement, number>();
  function assign(scene: ScenePlan) {
    const { planes } = scene;
    if (scene.page) {
      for (const [shell, label] of page?.labels ?? []) {
        if (scene.page.labels.get(shell) === label) continue;
        label.removeAttribute("drawable");
        managedDrawables.delete(label);
      }
      page = scene.page;
      for (const label of page.labels.values()) {
        managedDrawables.add(label);
        if (!label.hasAttribute("drawable")) label.setAttribute("drawable", "");
      }
      // Keep one foreground slot even for an empty top pass. Only optical
      // dependencies change on portal updates. The page canvas stays mounted.
      const count = Math.max(1, page.passes - 1);
      layers.splice(count);
      while (layers.length < count) layers.push({ id: String(layers.length) });
      host.dataset.glassPlanes = String(page.passes);
    }
    if (stickyBars) {
      // A portal can move the same bars into the drawable foreground.
      const front = planes[planes.length - 1].at(-1) ?? (native ? planes[1].at(-1) : undefined);
      spacer.hidden = !front;
      if (front) spacer.style.zIndex = getComputedStyle(front).zIndex;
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
      const front = i === planes.length - 1;
      if (front && !stickyBars && node !== header) continue;
      const name = front || node === header ? leading.name : "pg-plane-" + i;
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
    if (native && initial.regions?.contains(node)) return -1;
    const level = page?.levels.get(node);
    if (level !== undefined) return level;
    if (page && node.classList.contains("glass-segmented-drag-surface")) {
      const nav = node.closest<HTMLElement>(".glass-segmented-surface");
      if (nav) return page.levels.get(nav) ?? -1;
    }
    let branch = node;
    while (branch.parentElement && branch.parentElement !== host) branch = branch.parentElement;
    return (assignments.get(branch) ?? planes.length - 1) - 1;
  }
  function release() {
    const y = host.scrollTop;
    layout?.disconnect();
    if (initial.regions) managedDrawables.delete(initial.regions);
    for (const section of sections) managedDrawables.delete(section);
    for (const label of page?.labels.values() ?? []) {
      label.removeAttribute("drawable");
      managedDrawables.delete(label);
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
  return { drawable, layers, projection: { foregrounds, plane, regions, underlay, native: native ? initial.regions : undefined, get page() { return page; }, scrollHost: scrolling ? host : undefined }, assign, release };
}
