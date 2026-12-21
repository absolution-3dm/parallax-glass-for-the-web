import { describe, expect, it, vi } from "vitest";
import { compareContexts, orderPage, selectLenses } from "../registry/liquid-glass/page-order";
import { createGlassBounds, MAX_PAGE_SHELLS } from "../registry/liquid-glass/studio/glass-bounds";
import { partitionLayers } from "../registry/liquid-glass/studio/glass-layers";

describe("automatic viewport", () => {
  it("keeps a child's z-index local and breaks ties by document order", () => {
    const parent = { node: {} as HTMLElement, z: 1 };
    const first = { node: { compareDocumentPosition: () => 4 } as unknown as HTMLElement, z: 1 };
    const second = { node: {} as HTMLElement, z: 2 };
    expect(compareContexts([parent, first, { ...second, z: 999 }], [parent, second])).toBeLessThan(0);
    expect(compareContexts([parent, first], [parent, { ...second, z: 1 }])).toBeLessThan(0);
    expect(compareContexts([parent], [parent, first])).toBeLessThan(0);
  });

  it("limits each shader pass independently and reserves room for live controls", () => {
    const proposals = new Map(Array.from({ length: 12 }, (_, i) => [i, Math.floor(i / 10)] as const));
    const selected = selectLenses(proposals, [12, 13], i => i >= 8);
    expect(selected.fixed).toEqual([0, 1, 2, 3, 4, 5, 8, 9, 10, 11]);
    expect(selected.portals).toEqual([12, 13]);
    expect(selected.passes).toBe(2);
  });

  it("reserves the three portal passes before admitting six overlapping decorations", () => {
    const fixed = new Map(Array.from({ length: 6 }, (_, i) => [i, i] as const));
    const result = selectLenses(fixed, [6, 7, 8], () => false);
    expect(result.fixed).toEqual([0, 1, 2, 3, 4]);
    expect(result.portals).toEqual([6, 7, 8]);
    expect(result.passes + result.portals.length).toBe(8);
  });

  it("keeps the front seven portals in paint order when even the portals alone exceed capacity", () => {
    const fixed = new Map([[0, 0]]);
    const panels = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    expect(selectLenses(fixed, panels, () => true).portals).toEqual([3, 4, 5, 6, 7, 8, 9]);
    expect(selectLenses(fixed, [...panels.slice(1), 1], () => true).portals).toEqual([4, 5, 6, 7, 8, 9, 1]);
  });

  it("reserves a pass for an entering portal, leaving permanently transparent siblings out", () => {
    const body = {} as HTMLElement;
    class Effect {
      getKeyframes() { return [{ opacity: 0 }, { opacity: 1 }]; }
    }
    const fade = { playState: "running", effect: new Effect() };
    const parent = { opacity: "0", parentElement: body, getAnimations: () => [fade] };
    const panel = { checkVisibility: () => true, parentElement: parent } as unknown as HTMLElement;
    const hidden = { checkVisibility: () => true, opacity: "0", getAnimations: () => [] } as unknown as HTMLElement;
    vi.stubGlobal("document", { body });
    vi.stubGlobal("KeyframeEffect", Effect);
    vi.stubGlobal("getComputedStyle", (node: unknown) => node);
    try {
      const plan = () => orderPage(body, [], [panel, hidden], "");
      expect(plan().portals).toEqual([panel]);
      fade.playState = "finished";
      expect(plan().portals).toEqual([]);
      parent.opacity = "1";
      expect(plan().portals).toEqual([panel]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("starts portal-only pages at level zero and reserves the base when a hidden bar remains", () => {
    const host = {} as HTMLElement;
    const panels = Array.from({ length: 9 }, (_, index) => ({
      position: "fixed", zIndex: String(index), checkVisibility: () => true,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 50, height: 50, right: 50, bottom: 50 }),
    })) as unknown as HTMLElement[];
    const hidden = { matches: () => true, querySelectorAll: () => [], checkVisibility: () => false } as unknown as HTMLElement;
    vi.stubGlobal("document", { body: host, documentElement: { clientWidth: 200, clientHeight: 200 } });
    vi.stubGlobal("getComputedStyle", (node: unknown) => node);
    try {
      const single = orderPage(host, [], [panels[0]], "");
      expect(single.passes).toBe(1);
      expect(single.levels.get(panels[0])).toBe(0);
      const all = orderPage(host, [], [...panels].reverse(), "");
      expect(all.total).toBe(9);
      expect(all.passes).toBe(8);
      expect(all.portals).toEqual(panels.slice(1));
      expect([...all.levels.values()]).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
      expect(all.watch).toEqual(panels);
      // The top layer has priority even when every ordinary z-index is higher.
      const modal = orderPage(host, [], panels.slice(1), "", panels[0]);
      expect(modal.portals).toEqual([...panels.slice(2), panels[0]]);
      expect(modal.levels.get(panels[0])).toBe(7);
      const pinned = orderPage(host, [hidden], panels, "");
      expect(pinned.passes).toBe(8);
      expect(pinned.portals).toEqual(panels.slice(2));
      expect([...pinned.levels.values()]).toEqual([1, 2, 3, 4, 5, 6, 7]);
      expect(orderPage(host, [], [], "").passes).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("reserves global measurement slots for portals and controls even when every pass fits", () => {
    const many = new Map(Array.from({ length: 40 }, (_, i) => [i, i % 5] as const));
    expect(selectLenses(many, [], () => false).fixed).toHaveLength(MAX_PAGE_SHELLS);
    const result = selectLenses(many, [40, 41, 42], i => i >= 37);
    expect(result.fixed.length + result.portals.length).toBe(MAX_PAGE_SHELLS);
    expect(result.fixed.slice(-3)).toEqual([37, 38, 39]);
    expect(result.portals).toEqual([40, 41, 42]);
  });

  it("recomputes the depth of a control when lower decorations keep CSS", () => {
    const fixed = new Map<number, number | Set<number>>([[0, 0]]);
    for (let i = 1; i < 6; i++) fixed.set(i, new Set(fixed.keys()));
    const result = selectLenses(fixed, [6, 7, 8], i => i === 5);
    expect([...result.levels]).toEqual([[0, 0], [1, 1], [2, 2], [3, 3], [5, 4]]);
    // Even a CSS-only predecessor still paints ink into the base layer.
    const pair = new Map<number, number | Set<number>>([[0, 0], [1, new Set([0])], [2, new Set([1])]]);
    expect(selectLenses(pair, [3, 4, 5, 6, 7, 8], i => i === 2).levels.get(2)).toBe(1);
  });

  it("tracks overflow candidates across viewport entry and releases unused label drawables", () => {
    const host = {} as HTMLElement;
    let owner: unknown;
    const surface = (z: number, left = 0) => ({
      position: "fixed", zIndex: String(z), left,
      checkVisibility: () => true, matches: () => true, contains: () => false,
      classList: { contains: () => false }, closest: () => null,
      querySelectorAll: (query: string) => query.includes("button") && owner ? [{ closest: () => owner }] : [],
      querySelector: (query: string) => query.startsWith(":scope") ? {} : null,
      getBoundingClientRect() {
        return { left: this.left, top: 0, width: 50, height: 50, right: this.left + 50, bottom: 50 };
      },
    });
    vi.stubGlobal("document", { body: host, documentElement: { clientWidth: 200, clientHeight: 200 } });
    vi.stubGlobal("getComputedStyle", (node: unknown) => node);
    try {
      const samples = Array.from({ length: 6 }, (_, index) => surface(index));
      const dialogs = [surface(6), surface(7), surface(8, 201)];
      const plan = () => orderPage(host, samples as unknown as HTMLElement[], dialogs as unknown as HTMLElement[], "");
      const outside = plan();
      expect(outside.total).toBe(9);
      expect(outside.watch).toEqual([...samples, ...dialogs]);
      expect(outside.portals).toEqual(dialogs.slice(0, 2));
      expect(outside.labels.size).toBe(5);
      dialogs[2].left = 199;
      const entered = plan();
      expect(entered.portals).toEqual(dialogs);
      expect(entered.labels.size).toBe(4);
      expect(entered.levels.size).toBe(8);
      expect([...entered.labels.keys()]).toEqual(samples.slice(1, 5));
      // All ancestors see the same button, but only the innermost owns it.
      owner = samples[5];
      expect([...plan().labels.keys()]).toEqual([...samples.slice(1, 4), samples[5]]);
      dialogs.push(surface(9, -100));
      samples[0].left = -100;
      expect([...plan().levels.keys()]).toEqual([...samples.slice(1), ...dialogs.slice(0, 3)]);
      dialogs.pop();
      expect(plan().watch).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("packs global geometry into independent eight-slot uniforms", () => {
    const page = createGlassBounds(MAX_PAGE_SHELLS);
    const levels = new Map<HTMLElement, number>();
    for (let i = 0; i < 12; i++) {
      const node = {} as HTMLElement;
      levels.set(node, Math.floor(i / 6));
      page.active.push(node);
      page.rects[i * 4] = i;
      page.fills[i * 4] = i * 2;
      page.count++;
    }
    const rail = { track: page.active[11], gap: "none", values: Array(16).fill(0) };
    page.rails.set(11, rail);
    const passes = partitionLayers(page, [{ id: "0" }], null, node => levels.get(node)!);
    expect(passes.map(group => group.bounds.count)).toEqual([6, 6]);
    expect(passes[1].bounds.radii).toHaveLength(8);
    expect(passes[1].bounds.rects[20]).toBe(11);
    expect(passes[1].bounds.fills[20]).toBe(22);
    expect(passes[0].bounds.rails.size).toBe(0);
    expect(passes[1].bounds.rails.get(5)).toBe(rail);
    expect(passes[1].slots[5]).toBe(11);
    expect(() => partitionLayers(page, [], null, () => 0)).toThrow("shader capacity");
  });
});
