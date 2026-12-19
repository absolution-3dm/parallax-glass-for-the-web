import { MAX_PAGE_SHELLS, MAX_SHELLS } from "./studio/glass-bounds";

export type PageOrder = {
  // In paint order, not registration order. Multiple surfaces can share a pass.
  levels: Map<HTMLElement, number>;
  labels: Map<HTMLElement, HTMLElement>;
  portals: HTMLElement[];
  passes: number;
  total: number;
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

// Each page pass has its own shader uniforms. Reserve capacity in the
// CPU measurement buffer for controls before filling decorative slots.
const MAX_PASSES = 8;
export function selectLenses<T>(levels: Map<T, number>, panels: T[], interactive: (item: T) => boolean) {
  const count = new Uint8Array(MAX_PASSES);
  const selected = new Set<T>();
  const fixed = Array.from(levels.keys());
  const priority = new Set(fixed.filter(interactive));
  for (const item of [...priority, ...fixed.filter(item => !priority.has(item))]) {
    const level = levels.get(item)!;
    if (level >= MAX_PASSES || count[level] >= MAX_SHELLS || selected.size >= MAX_PAGE_SHELLS) continue;
    selected.add(item);
    count[level]++;
  }
  let passes = MAX_PASSES;
  while (passes > 1 && !count[passes - 1]) passes--;
  const portals = panels.slice(0, Math.min(MAX_PASSES - passes, MAX_PAGE_SHELLS - selected.size));
  return { fixed: fixed.filter(node => selected.has(node)), portals, passes };
}

export function orderPage(host: HTMLElement, bars: HTMLElement[], popups: HTMLElement[], selector: string): PageOrder {
  const items = bars.flatMap(bar => [
    ...(bar.matches(selector) ? [bar] : []), ...bar.querySelectorAll<HTMLElement>(selector),
  ]);
  const sort = (nodes: HTMLElement[], root: HTMLElement) => nodes
    .filter(node => node.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
    .map(node => ({ node, path: contexts(node, root) }))
    .sort((a, b) => compareContexts(a.path, b.path)).map(item => item.node);
  const ordered = sort(items, host);
  const panels = sort(popups, document.body);
  const proposed = new Map<HTMLElement, number>();
  const labels = new Map<HTMLElement, HTMLElement>();
  const lower: { shell: HTMLElement; rect: DOMRect; level: number }[] = [];
  for (const shell of ordered) {
    const rect = shell.getBoundingClientRect();
    let level = 0;
    for (const prior of lower) {
      const r = prior.rect;
      if (prior.shell.contains(shell) || (rect.left < r.right && rect.right > r.left &&
          rect.top < r.bottom && rect.bottom > r.top)) level = Math.max(level, prior.level + 1);
    }
    if (level) {
      const label = shell.querySelector<HTMLElement>(":scope > .glass-surface__content");
      // Composite controls own their labels outside the material shell.
      // Leave those internals on their existing plane.
      if (label && !shell.classList.contains("pg-surface")) labels.set(shell, label);
      else level = 0;
    }
    lower.push({ shell, rect, level });
    proposed.set(shell, level);
  }
  const { fixed, portals, passes } = selectLenses(proposed, panels, node =>
    !!node.querySelector("a,button,input,select,textarea,[tabindex]") || !!node.closest("a,button,[tabindex]"));
  const levels = new Map(fixed.map(node => [node, proposed.get(node)!]));
  for (const shell of labels.keys()) if (!levels.has(shell)) labels.delete(shell);
  portals.forEach((shell, i) => levels.set(shell, passes + i));
  return { levels, labels, portals, passes: passes + portals.length, total: ordered.length + panels.length };
}

export function samePage(a?: PageOrder, b?: PageOrder) {
  if (!a || !b) return a === b;
  if (a.total !== b.total || a.levels.size !== b.levels.size || a.portals.length !== b.portals.length) return false;
  const order = Array.from(b.levels.keys());
  let i = 0;
  for (const [shell, level] of a.levels) {
    if (order[i++] !== shell || level !== b.levels.get(shell) || a.labels.get(shell) !== b.labels.get(shell)) return false;
  }
  return true;
}
