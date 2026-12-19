import { describe, expect, it } from "vitest";
import { compareContexts, selectLenses } from "../registry/liquid-glass/page-order";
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
    expect(selectLenses(new Map([[1, 0], [2, 6]]), [3, 4, 5], () => true).portals).toEqual([3]);
    const many = new Map(Array.from({ length: 40 }, (_, i) => [i, i % 8] as const));
    expect(selectLenses(many, [], () => false).fixed).toHaveLength(MAX_PAGE_SHELLS);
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
    const passes = partitionLayers(page, [{ id: "0" }], null, node => levels.get(node)!);
    expect(passes.map(group => group.bounds.count)).toEqual([6, 6]);
    expect(passes[1].bounds.radii).toHaveLength(8);
    expect(passes[1].bounds.rects[20]).toBe(11);
    expect(passes[1].bounds.fills[20]).toBe(22);
    expect(passes[1].slots[5]).toBe(11);
    expect(() => partitionLayers(page, [], null, () => 0)).toThrow("shader capacity");
  });
});
