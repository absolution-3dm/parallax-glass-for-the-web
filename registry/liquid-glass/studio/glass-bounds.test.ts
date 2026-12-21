import { afterEach, describe, expect, it, vi } from "vitest";
import { createGlassBounds } from "./glass-bounds";

function pill(left: number, width: number) {
  const rect = { left, top: 12, width, height: 48 };
  const vars = new Map([
    ["--glass-kit-base-alpha", "0"],
    ["--glass-kit-luminosity-rgb", "38 38 38"],
    ["--glass-kit-luminosity-alpha", "0.67"],
    ["--glass-kit-source-saturation", "2"],
  ]);
  const classes = new Set<string>();
  return {
    rect, vars, classes,
    dataset: {} as Record<string, string>,
    classList: { contains: (name: string) => classes.has(name) },
    hasAttribute: () => false,
    matches: () => false,
    querySelector: (): unknown => null,
    offsetHeight: 48,
    style: { opacity: "1", borderTopLeftRadius: "24px", getPropertyValue: (key: string) => vars.get(key) ?? "" },
    checkVisibility: () => true,
    getBoundingClientRect: () => rect,
  };
}

function measurePills(...shells: ReturnType<typeof pill>[]) {
  vi.stubGlobal("getComputedStyle", (el: HTMLElement) => el.style);
  const bounds = createGlassBounds();
  const viewport = { left: 0, top: 0, width: 1200, height: 720 };
  const measure = (changed = true) =>
    bounds.measure(shells as unknown as HTMLElement[], viewport as DOMRectReadOnly, changed);
  return { bounds, measure, viewport };
}

afterEach(() => vi.unstubAllGlobals());

describe("refraction geometry", () => {
  it("keeps the clamped radius and records a change of corner profile", () => {
    const pane = pill(32, 160);
    const { bounds, measure } = measurePills(pane);
    measure();
    expect(bounds.radii[0]).toBe(24);
    pane.vars.set("--glass-corner-power", "3");
    expect(measure()).toBe(true);
    expect(bounds.radii[0]).toBe(-24);
    expect(measure()).toBe(false);
  });

  it("tracks a decorative lens offset without moving the DOM or adjacent lenses", () => {
    const pane = pill(32, 160);
    const { bounds, measure } = measurePills(pane, pill(220, 160));
    measure();
    pane.vars.set("--glass-render-offset-y", "-4.25");
    expect(measure()).toBe(true);
    expect(bounds.rects[1]).toBe(7.75);
    expect(bounds.rects[5]).toBe(12);
    expect(measure()).toBe(false);
    pane.vars.set("--glass-render-offset-y", "-80");
    measure();
    expect(bounds.count).toBe(1);
    pane.vars.delete("--glass-render-offset-y");
    measure();
    expect(bounds.count).toBe(2);
    expect(bounds.rects[1]).toBe(12);
  });

  it("keeps the colored base local to its lens and tracks tint changes", () => {
    const cta = pill(12, 160);
    cta.vars.set("--glass-kit-base-rgb", "0 113 227");
    cta.vars.set("--glass-kit-base-alpha", "0.82");
    const { bounds, measure } = measurePills(cta, pill(184, 160));
    measure();
    expect(bounds.bases.slice(0, 8)).toEqual(
      new Float32Array([0, 113 / 255, 227 / 255, 0.82, 1, 1, 1, 0]),
    );
    expect(measure()).toBe(false);
    cta.vars.delete("--glass-kit-base-rgb");
    expect(measure()).toBe(true);
    expect(bounds.bases[0]).toBe(1);
  });

  it("limits a reflection width override to its own shell and restores inheritance on removal", () => {
    const buttons = [pill(12, 160), pill(184, 160)];
    for (const button of buttons) button.dataset.glassReflectionWidth = "2";
    const panes = Array.from({ length: 5 }, (_, i) => pill(440 + i * 60, 320));
    const { bounds, measure } = measurePills(...buttons, ...panes);
    measure();
    expect([...bounds.reflectionWidths.slice(0, 7)]).toEqual([2, 2, -1, -1, -1, -1, -1]);
    expect(measure()).toBe(false);
    buttons[0].dataset.glassReflectionWidth = "0";
    delete buttons[1].dataset.glassReflectionWidth;
    expect(measure()).toBe(true);
    expect([...bounds.reflectionWidths.slice(0, 2)]).toEqual([0, -1]);
  });

  it("pins cached lenses to the controls through a top bounce and reversal", () => {
    const nav = pill(520, 160);
    const read = vi.spyOn(nav, "getBoundingClientRect");
    const { bounds, measure, viewport } = measurePills(nav, pill(1140, 48));
    measure();
    expect(measure(false)).toBe(false);
    expect(read).toHaveBeenCalledTimes(1);
    for (const top of [14, 7.5, 0]) {
      viewport.top = top;
      expect(measure(false)).toBe(true);
      expect(bounds.rects[1] + top).toBe(12);
      expect(bounds.rects[5] + top).toBe(12);
      expect(bounds.topEnd + top).toBe(60);
    }
    expect(measure(false)).toBe(false);
    expect(read).toHaveBeenCalledTimes(4);
  });

  it("packs only visible shells and reuses uniform storage as menus expand", () => {
    const mobile = pill(300, 48);
    mobile.checkVisibility = () => false;
    const menu = pill(620, 48);
    const { bounds, measure } = measurePills(pill(12, 104), pill(280, 160), mobile, menu);
    const { rects, radii } = bounds;
    expect(measure()).toBe(true);
    expect(bounds.count).toBe(3);
    expect([...rects.slice(0, 12)]).toEqual([12, 12, 104, 48, 280, 12, 160, 48, 620, 12, 48, 48]);
    expect(bounds.topEnd).toBe(60);

    menu.offsetHeight = 144;
    Object.assign(menu.rect, { left: 488, top: 48, width: 180, height: 144 });
    expect(measure()).toBe(true);
    expect(bounds.rects).toBe(rects);
    expect(bounds.radii).toBe(radii);
    expect(radii[2]).toBe(24);
    expect(bounds.topEnd).toBe(192);

    menu.checkVisibility = () => false;
    expect(measure()).toBe(true);
    expect(bounds.count).toBe(2);
    expect(bounds.topEnd).toBe(60);
    expect(measure()).toBe(false);
  });

  it("follows a scaled, translated pill without redrawing at rest", () => {
    const nav = pill(123.4, 160);
    const { bounds, measure } = measurePills(nav);
    expect(measure()).toBe(true);
    expect(measure()).toBe(false);
    Object.assign(nav.rect, { left: 122.7, height: 51.2 });
    expect(measure()).toBe(true);
    expect(bounds.radii[0]).toBeCloseTo(25.6);
    expect(measure()).toBe(false);
  });

  it("keeps a tilted face's local radius and reuses the projection as it moves", () => {
    // Simulate the browser matrix for a face tilted 60 degrees around Y.
    const translate = vi.fn((x: number, y: number) => ({
      m11: 2, m12: 0, m14: 0, m21: 0, m22: 1, m24: 0, m41: 2 * x, m42: y, m44: 1,
    }));
    vi.stubGlobal("DOMMatrixReadOnly", class {
      m11 = 0.5; m12 = 0; m14 = 0;
      m21 = 0; m22 = 1; m24 = 0;
      m41 = 0; m42 = 0; m44 = 1;
      inverse() { return { translate }; }
    });
    const face = pill(64, 32);
    Object.assign(face.style, {
      width: "64px",
      height: "48px",
      transform: "matrix3d(0.5,0,-0.866,0, 0,1,0,0, 0.866,0,0.5,0, 0,0,0,1)",
    });
    const { bounds, measure } = measurePills(face);
    measure();
    expect([...bounds.faceSizes.slice(0, 2)]).toEqual([32, 24]);
    expect(bounds.radii[0]).toBe(24);
    expect([...bounds.inverses.slice(0, 9)]).toEqual([2, 0, 0, 0, 1, 0, -32, -24, 1]);
    face.rect.left += 8;
    expect(measure()).toBe(true);
    expect(translate).toHaveBeenCalledTimes(1);
    expect(measure()).toBe(false);
    Object.assign(face.style, { transform: "none" });
    expect(measure()).toBe(true);
    expect(bounds.faceSizes[0]).toBe(0);
    expect(bounds.radii[0]).toBe(16);
  });

  it("tracks per-shell glow while Studio controls direction and opposing intensity", () => {
    const nav = pill(44, 140);
    const { bounds, measure } = measurePills(nav);
    measure();
    expect(bounds.glow[0]).toBeCloseTo(0.7);
    nav.vars.set("--glass-kit-light-degrees", "90");
    nav.vars.set("--glass-kit-glow-opposite-strength", "0.46");
    expect(measure()).toBe(false);
    nav.vars.set("--glass-kit-glow-strength", "0.2");
    expect(measure()).toBe(true);
    expect(bounds.glow[0]).toBeCloseTo(0.2);
    expect(measure()).toBe(false);
  });

  it("tracks theme and custom luminosity changes on the same rectangle", () => {
    const nav = pill(44, 140);
    const { bounds, measure } = measurePills(nav);
    measure();
    expect(bounds.bases[3]).toBe(0);
    expect(bounds.fills[0]).toBeCloseTo(38 / 255);
    expect(bounds.fills[3]).toBeCloseTo(0.67);
    nav.vars.set("--glass-kit-base-alpha", "0.62");
    nav.vars.set("--glass-kit-luminosity-rgb", "248 248 248");
    nav.vars.set("--glass-kit-luminosity-alpha", "0.2");
    expect(measure()).toBe(true);
    expect(bounds.bases[3]).toBeCloseTo(0.62);
    expect(bounds.fills[2]).toBeCloseTo(248 / 255);
    expect(bounds.fills[3]).toBeCloseTo(0.2);
    expect(measure()).toBe(false);
    expect(bounds.saturations[0]).toBe(2);
    nav.vars.set("--glass-kit-source-saturation", "1.6");
    expect(measure()).toBe(true);
    expect(bounds.saturations[0]).toBeCloseTo(1.6);
    nav.vars.set("--glass-kit-luminosity-rgb", " 255  0 128 ");
    expect(measure()).toBe(true);
    expect(bounds.fills[1]).toBe(0);
    expect(bounds.fills[2]).toBeCloseTo(128 / 255);
  });

  it("moves and fades the selection independently of the parent and the pressed lens", () => {
    const nav = pill(44, 160);
    const chip = pill(48, 76);
    Object.assign(chip.rect, { top: 16, height: 40 });
    chip.vars.set("--glass-state-gray", "255");
    chip.vars.set("--glass-state-alpha", "0.24");
    nav.classes.add("glass-segmented-surface");
    nav.querySelector = () => chip;
    const { bounds, measure, viewport } = measurePills(nav);
    measure();
    expect(bounds.count).toBe(1);
    expect([...bounds.selection]).toEqual([48, 16, 76, 40]);
    expect(bounds.selectionFill[1]).toBeCloseTo(0.24);
    chip.rect.left += 76;
    expect(measure()).toBe(true);
    expect(bounds.selection[0]).toBe(124);
    chip.style.opacity = "0.5";
    expect(measure()).toBe(true);
    expect(bounds.selectionFill[1]).toBeCloseTo(0.12);
    expect(measure()).toBe(false);
    viewport.top = 14;
    expect(measure(false)).toBe(true);
    expect(bounds.selection[1]).toBe(2);
    nav.checkVisibility = () => false;
    expect(measure()).toBe(true);
    expect(bounds.selectionFill[1]).toBe(0);
  });

  it("uses stage-local coordinates, tracks bottom controls and excludes off-stage controls", () => {
    const bottom = pill(320, 220);
    bottom.rect.top = 640;
    const { bounds, measure, viewport } = measurePills(pill(0, 48), bottom);
    Object.assign(viewport, { left: 90, top: 20 });
    measure();
    expect(bounds.count).toBe(1);
    expect([...bounds.rects.slice(0, 4)]).toEqual([230, 620, 220, 48]);
    expect(bounds.topEnd).toBe(0);
    expect(bounds.bottomStart).toBe(620);
    bottom.style.opacity = "0.4";
    expect(measure()).toBe(true);
    expect(bounds.strengths[0]).toBeCloseTo(0.4);
  });

  it("prepares a transparent portal before its fade and follows ancestor opacity", () => {
    const parent = { style: { opacity: "0" } };
    const pane = Object.assign(pill(16, 180), { parentElement: parent });
    pane.style.opacity = "0.8";
    const { bounds, viewport } = measurePills(pane);
    vi.stubGlobal("document", { body: {} });
    const portals = [pane as unknown as HTMLElement];
    const measure = () => bounds.measure(portals, viewport as DOMRectReadOnly, true, portals);
    expect(measure()).toBe(true);
    expect(bounds.active).toEqual(portals);
    expect(bounds.strengths[0]).toBe(0);
    parent.style.opacity = "0.5";
    expect(measure()).toBe(true);
    expect(bounds.strengths[0]).toBeCloseTo(0.4);
    expect(measure()).toBe(false);
  });

  it("follows the active chip above its parent without a resting lens", () => {
    const chip = pill(20, 80);
    chip.classes.add("glass-segmented-drag-surface");
    chip.vars.set("--glass-segmented-drag-progress", "0");
    const parent = pill(16, 160);
    parent.classes.add("glass-segmented-surface");
    Object.assign(parent, { contains: (shell: unknown) => shell === chip });
    const { bounds, measure } = measurePills(parent, chip);
    measure();
    expect(bounds.count).toBe(1);
    expect(bounds).toMatchObject({ navigationIndex: 0, dragIndex: -1 });
    chip.vars.set("--glass-segmented-drag-progress", "0.8");
    expect(measure()).toBe(true);
    expect(bounds.count).toBe(2);
    expect(bounds).toMatchObject({ navigationIndex: 0, dragIndex: 1 });
    expect(bounds.strengths[1]).toBeCloseTo(0.8);
    expect(bounds.fills[7]).toBe(0);
    expect(bounds.bases[7]).toBe(0);
    chip.vars.set("--glass-segmented-drag-progress", "0");
    expect(measure()).toBe(true);
    expect(bounds.count).toBe(1);
    expect(bounds.dragIndex).toBe(-1);
  });

  it("leaves a second segmented control and its active drag lens on CSS", () => {
    const first = pill(16, 160);
    const second = pill(200, 160);
    const drag = pill(204, 80);
    first.classes.add("glass-segmented-surface");
    second.classes.add("glass-segmented-surface");
    drag.classes.add("glass-segmented-drag-surface");
    Object.assign(first, { contains: () => false });
    Object.assign(second, { contains: (shell: unknown) => shell === drag });
    const { bounds, measure } = measurePills(first, second, drag);
    measure();
    expect(bounds.active).toEqual([first]);
    first.checkVisibility = () => false;
    expect(measure()).toBe(true);
    expect(bounds.active).toEqual([second, drag]);
  });

  it("caps the input to the shader array size", () => {
    const pills = Array.from({ length: 10 }, (_, i) => pill(i * 56, 48));
    const { bounds, measure } = measurePills(...pills);
    measure();
    expect(bounds.count).toBe(8);
    expect(bounds.rects.length).toBe(32);
    expect(bounds.radii.length).toBe(8);
    expect(bounds.active).toEqual(pills.slice(0, 8));
    pills[0].checkVisibility = () => false;
    expect(measure()).toBe(true);
    expect(bounds.active).toEqual(pills.slice(1, 9));
  });
});
