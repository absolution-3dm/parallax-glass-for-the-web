import { MAX_PAGE_SHELLS, MAX_SHELLS } from "./studio/glass-bounds";

export type PageOrder = {
  // In paint order, not registration order. Multiple surfaces can share a pass.
  levels: Map<HTMLElement, number>;
  labels: Map<HTMLElement, HTMLElement>;
  portals: HTMLElement[];
  passes: number;
  total: number;
  // Under pressure, replan when any candidate enters or leaves the viewport.
  watch?: HTMLElement[];
};

type Context = { node: HTMLElement; z: number };

// Compare only the first differing stacking contexts. A very large local
// z-index cannot escape a lower positioned or isolated ancestor.
function contexts(shell: HTMLElement, host: HTMLElement) {
  const path: Context[] = [];
  for (let node: HTMLElement | null = shell; node && node !== host; node = node.parentElement) {
    const css = getComputedStyle(node);
    const positioned = css.position !== "static";
    const indexed = css.zIndex !== "auto" && (positioned ||
      !!node.parentElement && /flex|grid/.test(getComputedStyle(node.parentElement).display));
    if (node === shell || indexed || css.position === "fixed" || css.position === "sticky" ||
        css.isolation === "isolate" || css.transform !== "none" || css.filter !== "none" ||
        css.perspective !== "none" || Number(css.opacity) < 1 || css.mixBlendMode !== "normal" ||
        css.translate !== "none" || css.rotate !== "none" || css.scale !== "none" ||
        /paint|layout|strict|content/.test(css.contain)) {
      path.unshift({ node, z: indexed ? Number(css.zIndex) : 0 });
    }
  }
  return path;
}

export function compareContexts(a: Context[], b: Context[]) {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i].node === b[i].node) continue;
    return a[i].z - b[i].z || (a[i].node.compareDocumentPosition(b[i].node) & 4 ? -1 : 1);
  }
  return a.length - b.length;
}

const MAX_PASSES = 8;

// A composite control has a fixed plane. A labelled surface depends on
// the lower surfaces it can sample. A skipped lens still paints its CSS
// in the base foreground, so an overlapping label stays above that plane.
type Backdrop<T> = number | ReadonlySet<T>;

export function selectLenses<T>(backdrops: ReadonlyMap<T, Backdrop<T>>, panels: T[],
  interactive: (item: T) => boolean, hasBars = backdrops.size > 0) {
  // A fixed foreground needs its own pass even when its lenses are hidden.
  // With only portals, the backmost selected panel reads the page directly.
  const base = hasBars ? 1 : 0;
  const portals = panels.slice(base - MAX_PASSES);
  const capacity = MAX_PAGE_SHELLS - portals.length;
  const fixed = Array.from(backdrops, ([node, below], index) => ({ node, below, index }));

  function pack(items: typeof fixed) {
    if (items.length > capacity) return;
    const count = new Uint8Array(MAX_PASSES - portals.length);
    const levels = new Map<T, number>();
    for (const { node, below } of items) {
      let level = typeof below === "number" ? below : 1;
      if (typeof below !== "number") {
        for (const [other, depth] of levels) {
          if (below.has(other)) level = Math.max(level, depth + 1);
        }
      }
      if (level >= count.length || count[level] >= MAX_SHELLS) return;
      count[level]++;
      levels.set(node, level);
    }
    return levels;
  }

  let levels = pack(fixed);
  if (!levels) {
    // Only overflow needs priority selection. Re-evaluate the dependencies
    // of at most 32 slots so a decoration cannot push a control out of range.
    const controls = new Set(fixed.filter(item => interactive(item.node)));
    let selected: typeof fixed = [];
    levels = new Map<T, number>();
    for (const item of [...controls, ...fixed.filter(item => !controls.has(item))]) {
      const next = [...selected, item].sort((a, b) => a.index - b.index);
      const plan = pack(next);
      if (!plan) continue;
      selected = next;
      levels = plan;
      if (selected.length === capacity) break;
    }
  }
  const passes = levels.size ? 1 + Math.max(...levels.values()) : base;
  return { fixed: [...levels.keys()], levels, portals, passes };
}

// Reserve an entering panel's pass while its first frame is still transparent.
// A permanently hidden sibling must not use up a pass in a crowded stack.
export function transparentPortalNode(node: Element, style = getComputedStyle(node)) {
  return style.opacity === "0" && !node.getAnimations().some(animation =>
    animation.playState === "running" && animation.effect instanceof KeyframeEffect &&
    animation.effect.getKeyframes().some(frame => frame.opacity !== undefined));
}

function portalVisible(shell: HTMLElement) {
  if (!shell.checkVisibility({ visibilityProperty: true })) return false;
  for (let node: HTMLElement | null = shell; node && node !== document.body; node = node.parentElement) {
    if (transparentPortalNode(node)) return false;
  }
  return true;
}

export function orderPage(host: HTMLElement, bars: HTMLElement[], popups: HTMLElement[], selector: string,
  topLayer?: HTMLElement): PageOrder {
  const items = bars.flatMap(bar => [
    ...(bar.matches(selector) ? [bar] : []), ...bar.querySelectorAll<HTMLElement>(selector),
  ]);
  const sort = (nodes: HTMLElement[], root: HTMLElement) => nodes
    .map(node => ({ node, path: contexts(node, root) }))
    .sort((a, b) => compareContexts(a.path, b.path)).map(item => item.node);
  const ordered = sort(items.filter(node => node.checkVisibility({ opacityProperty: true, visibilityProperty: true })), host);
  const panels = sort(popups.filter(portalVisible), document.body);
  if (topLayer) panels.push(topLayer);
  const total = ordered.length + panels.length;
  const rects = new Map(ordered.map(shell => [shell, shell.getBoundingClientRect()]));

  // A button in a nested panel belongs to the innermost surface. Its
  // decorative ancestors must not all occupy the same priority tier.
  const controls = "a,button,input,select,textarea,[tabindex]";
  function interactive(node: HTMLElement) {
    if (node.classList.contains("pg-surface") || node.closest(controls)) return true;
    for (const control of node.querySelectorAll(controls)) {
      if (control.closest(selector) === node) return true;
    }
    return false;
  }

  function layout(nodes: HTMLElement[], popups: HTMLElement[]): PageOrder {
    const backdrops = new Map<HTMLElement, Backdrop<HTMLElement>>();
    const labels = new Map<HTMLElement, HTMLElement>();
    for (const shell of nodes) {
      const rect = rects.get(shell)!;
      const below = new Set<HTMLElement>();
      for (const prior of backdrops.keys()) {
        const r = rects.get(prior)!;
        if (prior.contains(shell) || (rect.left < r.right && rect.right > r.left &&
            rect.top < r.bottom && rect.bottom > r.top)) below.add(prior);
      }
      // Composite controls own their labels outside the material shell.
      const label = below.size && !shell.classList.contains("pg-surface") &&
        shell.querySelector<HTMLElement>(":scope > .glass-surface__content");
      if (label) labels.set(shell, label);
      backdrops.set(shell, label ? below : 0);
    }
    const { levels, portals, passes } = selectLenses(backdrops, popups, interactive, bars.length > 0);
    for (const shell of labels.keys()) if (!levels.has(shell)) labels.delete(shell);
    portals.forEach((shell, i) => levels.set(shell, passes + i));
    return { levels, labels, portals, passes: passes + portals.length, total };
  }

  const all = layout(ordered, panels);
  if (all.levels.size === total) return all;
  const { clientWidth, clientHeight } = document.documentElement;
  const visible = (node: HTMLElement) => {
    const r = rects.get(node) ?? node.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.left < clientWidth && r.top < clientHeight && r.right > 0 && r.bottom > 0;
  };
  const fixed = ordered.filter(visible);
  const onscreen = panels.filter(visible);
  const plan = fixed.length + onscreen.length === total ? all : layout(fixed, onscreen);
  plan.watch = [...ordered, ...panels];
  return plan;
}

export function samePage(a?: PageOrder, b?: PageOrder) {
  if (!a || !b) return a === b;
  if (a.passes !== b.passes || a.total !== b.total || a.levels.size !== b.levels.size || a.portals.length !== b.portals.length) return false;
  const order = Array.from(b.levels.keys());
  let i = 0;
  for (const [shell, level] of a.levels) {
    if (order[i++] !== shell || level !== b.levels.get(shell) || a.labels.get(shell) !== b.labels.get(shell)) return false;
  }
  return true;
}
