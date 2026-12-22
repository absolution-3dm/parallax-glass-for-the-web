import { afterEach, describe, expect, it, vi } from "vitest";
import { setGlassOffsetY, watchGlassPaint } from "../surface";
import * as portalInk from "../portal-ink";
import * as regions from "../scroll-regions";
import * as glassLayers from "./glass-layers";
import { preparePreview, renderGlass } from "./render-glass";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Drive native paint events separately from layout changes. Blur radius 1
// keeps filtering inline so every draw here is a complete refraction draw.
function setup({
  scrolling = false, nested = false, decorative = false, sectioned = false, underlay = false, maxPixelRatio = 2,
  withPopover = false, layered = false, localScroll = false, pagePortal = false, native = false,
} = {}, parentSection?: object) {
  const loseContext = vi.fn();
  const gl = {
    isContextLost: () => false,
    getExtension: (name: string) => name === "WEBGL_lose_context" ? { loseContext } : null,
    BLEND: 8, ONE: 1, ONE_MINUS_SRC_ALPHA: 9, blendFunc: vi.fn(), clear: vi.fn(),
    DRAW_FRAMEBUFFER: 6, COLOR_BUFFER_BIT: 7, NEAREST: 10, blitFramebuffer: vi.fn(),
    SCISSOR_TEST: 5, enable: vi.fn(), disable: vi.fn(), scissor: vi.fn(),
    NO_ERROR: 0, getError: vi.fn(() => 0), getParameter: () => 4096,
    createProgram: () => ({}), createShader: () => ({}), createTexture: () => ({}),
    shaderSource: vi.fn(), compileShader: vi.fn(), attachShader: vi.fn(), deleteShader: vi.fn(),
    linkProgram: vi.fn(), getProgramParameter: () => true, useProgram: vi.fn(),
    getUniformLocation: (_program: unknown, name: string) => name,
    createFramebuffer: () => ({}), deleteFramebuffer: vi.fn(), bindFramebuffer: vi.fn(),
    framebufferTexture2D: vi.fn(), FRAMEBUFFER_COMPLETE: 1, checkFramebufferStatus: () => 1,
    uniform1i: vi.fn(), uniform1f: vi.fn(), uniform2f: vi.fn(), uniform4f: vi.fn(),
    uniform4fv: vi.fn(), uniform2fv: vi.fn(), uniform1fv: vi.fn(), uniformMatrix3fv: vi.fn(),
    texParameteri: vi.fn(), bindTexture: vi.fn(), pixelStorei: vi.fn(), activeTexture: vi.fn(),
    viewport: vi.fn(), texImage2D: vi.fn(), texSubImage2D: vi.fn(), texElementSubImage2D: vi.fn(), drawArrays: vi.fn(),
    deleteTexture: vi.fn(), deleteProgram: vi.fn(),
  };
  const moveBefore = (node: { parentNode: unknown }, parent: unknown) => { node.parentNode = parent; };
  const container = {
    top: 0, clientWidth: 900, clientHeight: 480,
    getBoundingClientRect() { return { left: 0, top: this.top, width: this.clientWidth, height: this.clientHeight }; },
    style: { height: "", removeProperty: vi.fn() },
    insertBefore: vi.fn((node: { parentNode: unknown }) => moveBefore(node, container)), contains: () => false,
    moveBefore: (node: { parentNode: unknown }) => moveBefore(node, container),
  };
  const sections = [480, 375.25, 744.75].map((height, index) => ({
    hasAttribute: (name: string) => underlay && index === 0 && name === "data-glass-underlay",
    closest: (): unknown => host,
    setAttribute: vi.fn(), removeAttribute: vi.fn(), getBoundingClientRect: () => ({ height }),
  }));
  const source = {
    querySelector: () => sectioned ? { children: sections } : null,
    parentElement: container, parentNode: container, offsetHeight: 1600, inert: decorative,
    setAttribute: vi.fn(), removeAttribute: vi.fn(),
  };
  const raster = { clearRect: vi.fn(), drawElementImage: vi.fn() };
  const getContext = vi.fn((type: string) => type === "2d" ? raster : gl);
  function makeCanvas() {
    return Object.assign(new EventTarget(), {
      isConnected: true, width: 0, height: 0, clientWidth: 900, clientHeight: 480,
      content: "", style: {},
      setAttribute(name: string, value: string) { if (name === "content") this.content = value; },
      moveBefore(node: { parentNode: unknown }) { moveBefore(node, this); },
      getContext,
      remove: vi.fn(), requestPaint: vi.fn(), updateElementGeometry: vi.fn(),
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 480 }),
    });
  }
  const canvas = makeCanvas();
  const shells = [20, 300].map(left => ({
    left, top: 50, offsetHeight: 40, dataset: {} as Record<string, string>,
    style: {
      opacity: "1", borderTopLeftRadius: "20px",
      getPropertyValue: () => "", setProperty: vi.fn(), removeProperty: vi.fn(),
    },
    classList: { contains: () => false }, checkVisibility: (): boolean => true,
    hasAttribute: () => false, closest: (): unknown => host,
    removeAttribute() { delete this.dataset.glassOptics; },
    getBoundingClientRect() { return { left: this.left, top: this.top, width: 120, height: 40 }; },
  }));
  const slot = {
    isConnected: true, moveBefore: vi.fn((node: { parentNode: unknown }) => moveBefore(node, slot)),
  };
  const ink = {
    dataset: { glassLayer: "rear" }, parentElement: slot, parentNode: slot,
    contains: (node: unknown) => node === shells[0], setAttribute: vi.fn(), removeAttribute: vi.fn(),
  };
  if (layered) {
    Object.assign(shells[0], { closest: (query: string): unknown => query === "[data-glass-layer]" ? ink : host });
  }
  const mount = Object.assign(new EventTarget(), { contains: (node: unknown) => node === shells[1] });
  const outer = { append: vi.fn() };
  const host = Object.assign(new EventTarget(), {
    parentElement: parentSection ?? { closest: () => nested ? outer : null },
    contains: (node: unknown) => node !== mount, dataset: {},
    append: vi.fn(),
    querySelectorAll: (query: string) => query.includes("[data-glass-slot]") ? (layered ? [ink] : []) : shells,
  });
  // The viewport and its child receive the same window scroll events.
  if (!parentSection) vi.stubGlobal("window", Object.assign(new EventTarget(), { devicePixelRatio: 1, setTimeout: () => 0 }));
  vi.stubGlobal("document", { body: new EventTarget(), createElement: vi.fn(makeCanvas).mockReturnValueOnce(canvas) });
  vi.stubGlobal("DOMMatrix", class {
    translate(x: number, y: number) { return { x, y }; }
  });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  vi.stubGlobal("getComputedStyle", (node: HTMLElement) => node.style);
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  let notifyStyle: (() => void) | undefined;
  vi.stubGlobal("MutationObserver", class {
    constructor(private notify: (records: Partial<MutationRecord>[]) => void) {}
    observe(target: unknown) {
      if (target === mount) notifyStyle = () => this.notify([
        { target: mount as unknown as Node, type: "attributes", attributeName: "style" },
      ]);
    }
    disconnect() {}
  });
  const report = vi.fn(), onFallback = vi.fn();
  const popover = { ...shells[0], left: 500, dataset: {} as Record<string, string>, matches: () => true };
  if (localScroll) vi.stubGlobal("HTMLElement", class {});
  const [bar, panel] = shells as unknown as HTMLElement[];
  if (pagePortal) {
    vi.stubGlobal("HTMLElement", EventTarget);
    Object.assign(mount, { parentElement: document.body, style: { opacity: "1" }, getAnimations: () => [] });
    Object.assign(panel, { parentElement: mount, getAnimations: () => [] });
  }
  const page = { levels: new Map([[bar, 0], [panel, 1]]), labels: new Map(), portals: [panel], passes: 2, total: 2 };
  const projection = pagePortal ? {
    native: native ? { hasAttribute: () => true } as unknown as HTMLElement : undefined,
    foregrounds: layered ? [ink as unknown as HTMLElement] : [],
    plane: (node: HTMLElement) => page.levels.get(node) ?? -1, page,
  } : localScroll ? {
    foregrounds: [], plane: () => 0,
    scrollHost: Object.assign(host, { clientHeight: 480 }) as unknown as HTMLElement,
  } : undefined;
  const runtime = renderGlass(host as unknown as HTMLElement, source as unknown as HTMLElement,
    { blurRadius: 1 }, report, scrolling, maxPixelRatio, undefined,
    { onFallback, projection,
      layers: layered || pagePortal ? [{ id: "rear", settings: { blurRadius: 1, refDistance: 0.09 } }] : undefined,
      popover: withPopover ? popover as unknown as HTMLElement : undefined })!;
  const drawableCanvas = source.parentNode as unknown as ReturnType<typeof makeCanvas>;
  function paint(changedElements: unknown[] = []) {
    drawableCanvas.dispatchEvent(Object.assign(new Event("paint"), { changedElements }));
  }
  function movePortal(x: number) {
    shells[1].left = x;
    notifyStyle?.();
  }
  return { gl, loseContext, canvas, source, container, host, shells, popover, runtime, report, onFallback, paint, outer, drawableCanvas,
    raster, sections, getContext, slot, ink, movePortal, page };
}

function setupPortal() {
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal("requestAnimationFrame", (tick: FrameRequestCallback) => frames.push(tick));
  const scene = setup({ scrolling: true, pagePortal: true });
  scene.paint([scene.source]);
  expect(scene.gl.drawArrays).toHaveBeenCalledTimes(2);
  scene.gl.drawArrays.mockClear();
  scene.gl.uniform4fv.mockClear();
  scene.gl.texElementSubImage2D.mockClear();
  scene.canvas.requestPaint.mockClear();
  return { ...scene, frames };
}

function setupUnderlay() {
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal("requestAnimationFrame", (tick: FrameRequestCallback) => frames.push(tick));
  const page = setup({ scrolling: true, sectioned: true, underlay: true });
  const art = setup({ nested: true, decorative: true, maxPixelRatio: 1.5 }, page.sections[0]);
  window.devicePixelRatio = 2;
  for (const shell of art.shells) shell.top = 340;
  page.runtime.update({ blurRadius: 12 });
  art.runtime.update({ blurRadius: 5 });
  art.paint([art.source]);
  page.paint([page.source]);
  return { page, art, gl: page.gl, frames };
}

describe("stage paint lifecycle", () => {
  it("keeps native section slots and refreshes a fading foreground before portal refraction", () => {
    const strip = {
      upload: vi.fn(() => true), present: vi.fn(), layout: vi.fn(), publish: vi.fn(), dispose: vi.fn(),
    };
    vi.spyOn(regions, "scrollRegions").mockReturnValue(strip);
    const { page, gl, ink, runtime, paint, container, canvas, onFallback } =
      setup({ native: true, pagePortal: true, layered: true });
    paint([ink]);
    expect(gl.uniform1i).toHaveBeenCalledWith("uCompositePage", 1);
    expect(gl.texElementSubImage2D).toHaveBeenCalledOnce();
    paint([ink]);
    expect(gl.texElementSubImage2D).toHaveBeenCalledTimes(2);
    expect(strip.upload).toHaveBeenCalledOnce();

    page.levels.delete(page.portals.pop()!);
    page.passes = page.total = 1;
    container.clientHeight = 160;
    runtime.update({ blurRadius: 1 }, null, null, [{ id: "rear" }]);
    expect(canvas.style).toMatchObject({ height: "480px" });
    paint([ink]);
    expect(canvas.style).toMatchObject({ height: "160px" });
    expect(gl.uniform1i).toHaveBeenCalledWith("uCompositePage", 0);
    expect(gl.clear).toHaveBeenCalledOnce();
    expect(onFallback).not.toHaveBeenCalled();
    expect(strip.dispose).not.toHaveBeenCalled();
    runtime.dispose();
  });

  it("releases a shared context exactly once when its owner unmounts", () => {
    const { page, art } = setupUnderlay();
    art.runtime.dispose();
    expect(page.loseContext).not.toHaveBeenCalled();
    page.runtime.dispose();
    page.runtime.dispose();
    expect(page.loseContext).toHaveBeenCalledOnce();
  });

  it("leaves lost contexts and contexts without explicit release alone", () => {
    const lost = setup();
    lost.gl.isContextLost = () => true;
    lost.runtime.dispose();
    expect(lost.loseContext).not.toHaveBeenCalled();
    const unsupported = setup();
    unsupported.gl.getExtension = () => null;
    unsupported.runtime.dispose();
    expect(unsupported.loseContext).not.toHaveBeenCalled();
  });

  it("draws each stage once with the lower foreground between them and restores live controls", () => {
    const { gl, canvas, source, ink, slot, paint, runtime, shells } = setup({ layered: true });
    paint([source, ink]);
    expect(gl.drawArrays).toHaveBeenCalledTimes(3);
    expect(gl.uniform1i.mock.calls.filter(([name]) => name === "uCount")).toEqual([["uCount", 1], ["uCount", 1]]);
    expect(gl.uniform1f.mock.calls.filter(([name]) => name === "u_refDistance"))
      .toEqual([["u_refDistance", 0.09], ["u_refDistance", 0.05]]);
    expect(gl.uniform4f.mock.calls.filter(([name]) => name === "uSource"))
      .toEqual([["uSource", 0, 480, 0, 480], ["uSource", 480, -480, 0, 480]]);
    expect(gl.blendFunc).toHaveBeenCalledWith(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const draw = gl.drawArrays.mock.invocationCallOrder;
    expect(gl.blendFunc.mock.invocationCallOrder[0]).toBeGreaterThan(draw[0]);
    expect(gl.blendFunc.mock.invocationCallOrder[0]).toBeLessThan(draw[1]);
    expect(canvas.updateElementGeometry.mock.calls.map(call => call[0])).toEqual([source, ink]);
    expect(ink.parentNode).toBe(canvas);
    expect(gl.texElementSubImage2D.mock.calls.map(call => call[4])).toEqual([source, ink]);

    // A compositor animation can move a shell without a resize event.
    gl.texElementSubImage2D.mockClear();
    gl.uniform4fv.mockClear();
    shells[0].left += 19;
    paint([ink]);
    expect(gl.texElementSubImage2D.mock.calls.map(call => call[4])).toEqual([ink]);
    expect(gl.uniform4fv.mock.calls.find(call => call[0] === "uShells[0]")?.[1][0]).toBe(shells[0].left);
    shells[1].top += 12;
    window.dispatchEvent(new Event("resize"));
    paint();
    expect(gl.texElementSubImage2D).toHaveBeenCalledOnce();
    runtime.dispose();
    expect(ink.parentNode).toBe(slot);
    expect(ink.removeAttribute).toHaveBeenCalledWith("drawable");
    expect(shells.every(shell => !shell.dataset.glassOptics)).toBe(true);
  });

  it("reuses the rear pass and covers both positions of a moving front lens", () => {
    const { gl, paint, source, ink, shells, runtime } = setup({ layered: true });
    paint([source, ink]);
    gl.drawArrays.mockClear();
    gl.texElementSubImage2D.mockClear();
    gl.scissor.mockClear();
    shells[1].left += 100;
    window.dispatchEvent(new Event("resize"));
    paint();
    expect(gl.drawArrays).toHaveBeenCalledOnce();
    expect(gl.texElementSubImage2D).not.toHaveBeenCalled();
    expect(gl.scissor).toHaveBeenCalledOnce();
    const [x, y, width, height] = gl.scissor.mock.calls[0];
    expect(x).toBeLessThan(300);
    expect(x + width).toBeGreaterThan(520);
    expect(y).toBeLessThan(480 - 90);
    expect(y + height).toBeGreaterThan(480 - 50);
    expect(width).toBeLessThan(900);
    expect(height).toBeLessThan(480);

    // Switching materials still invalidates the whole stack.
    runtime.update({ blurRadius: 1 }, null, null, [{ id: "rear", settings: { blurRadius: 1 } }]);
    paint();
    expect(gl.drawArrays).toHaveBeenCalledTimes(4);
    expect(gl.scissor).toHaveBeenCalledOnce();
    runtime.dispose();
  });

  it("clears the initial CSS paint before cropping subsequent label uploads", () => {
    const { gl, paint, source, ink, runtime } = setup({ layered: true });
    let left = 48;
    Object.assign(ink, { querySelector: () => ({
      dataset: { glassInk: "8" },
      getBoundingClientRect: () => ({ left, right: left + 50, top: 25, bottom: 55, width: 50, height: 30 }),
    }) });
    paint([source, ink]);
    gl.texElementSubImage2D.mockClear();
    paint([ink]);
    expect(gl.texElementSubImage2D.mock.calls[0].slice(2)).toEqual([0, 0, ink,
      { sx: 0, sy: 0, swidth: 900, sheight: 480, width: 900, height: 480 }]);
    left += 30;
    paint([ink]);
    expect(gl.texElementSubImage2D.mock.calls[1].slice(2)).toEqual([38, 15, ink,
      { sx: 38, sy: 15, swidth: 100, sheight: 50, width: 100, height: 50 }]);
    runtime.dispose();
  });

  it("alternates two targets for deeper glass and returns to a single draw without reuploading", () => {
    const { gl, paint, source, shells, runtime } = setup();
    for (const [i, shell] of shells.entries()) {
      const closest = shell.closest;
      Object.assign(shell, { closest: (query: string) => query === "[data-glass-layer]" ? { dataset: { glassLayer: String(i) } } : closest() });
    }
    paint([source]);
    gl.drawArrays.mockClear();
    runtime.update({ blurRadius: 1 }, null, null, [{ id: "0" }, { id: "1" }, { id: "2" }]);
    paint();
    expect(gl.framebufferTexture2D).toHaveBeenCalledTimes(2);
    expect(gl.drawArrays).toHaveBeenCalledTimes(4);
    expect(gl.uniform1i).toHaveBeenCalledWith("uCount", 0);
    gl.uniform1i.mockClear();
    runtime.update({ blurRadius: 1 });
    paint();
    expect(gl.uniform1i).toHaveBeenCalledWith("uCount", 2);
    expect(gl.drawArrays).toHaveBeenCalledTimes(5);
    expect(gl.texElementSubImage2D).toHaveBeenCalledOnce();
    expect(gl.deleteFramebuffer).toHaveBeenCalledTimes(2);
    runtime.dispose();
  });

  it("rolls back every drawable when a layer target is incomplete", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { gl, source, container, shells, slot, ink, paint, report } = setup({ layered: true });
    gl.checkFramebufferStatus = () => 0;
    paint([source, ink]);
    expect(report).toHaveBeenCalledWith("css");
    expect(source.parentNode).toBe(container);
    expect(ink.parentNode).toBe(slot);
    expect(shells.every(shell => !shell.dataset.glassOptics)).toBe(true);
    expect(gl.deleteFramebuffer).toHaveBeenCalledOnce();
  });

  it("skips empty foreground uploads and blends while a lone portal reads the live page", () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (tick: FrameRequestCallback) => frames.push(tick));
    const { gl, page, ink, source, runtime, paint, movePortal, slot } = setup({
      scrolling: true, pagePortal: true, layered: true,
    });
    const [bar, panel] = page.levels.keys();
    const layers = [{ id: "rear" }];
    page.levels = new Map([[panel, 0]]);
    page.total = page.passes = 1;
    runtime.update({ blurRadius: 1 }, null, null, layers);
    paint([source, ink]);
    expect(gl.texElementSubImage2D).toHaveBeenCalledOnce();
    expect(gl.texElementSubImage2D.mock.calls[0][4]).toBe(source);
    expect(gl.drawArrays).toHaveBeenCalledOnce();
    gl.drawArrays.mockClear();
    gl.texElementSubImage2D.mockClear();
    movePortal(360);
    frames.shift()!(16);
    paint([ink]);
    expect(gl.drawArrays).toHaveBeenCalledTimes(2);
    expect(gl.uniform1i).toHaveBeenCalledWith("uBottomRow", 479);
    expect(gl.scissor).toHaveBeenCalledOnce();
    expect(gl.texElementSubImage2D).not.toHaveBeenCalled();
    page.levels = new Map([[bar, 0], [panel, 1]]);
    page.total = page.passes = 2;
    runtime.update({ blurRadius: 1 }, null, null, layers);
    paint([ink]);
    expect(gl.texElementSubImage2D.mock.calls[0][4]).toBe(ink);
    expect(gl.drawArrays).toHaveBeenCalledTimes(5);
    expect(gl.scissor).toHaveBeenCalledOnce();
    runtime.dispose();
    expect(ink.parentNode).toBe(slot);
  });

  it("keeps a fixed shell's controls in one drawable and uploads only below a menu", () => {
    const { gl, canvas, page, shells, runtime, paint } = setupPortal();
    const [bar, panel] = page.levels.keys();
    const ink = {
      canvas: { width: 120, height: 40 } as ReturnType<typeof portalInk.createPortalInk>["canvas"],
      ready: true, present: vi.fn(), dispose: vi.fn(),
    };
    const create = vi.spyOn(portalInk, "createPortalInk").mockReturnValue(ink);
    Object.assign(panel, { classList: { contains: (name: string) => name === "glass-shell" } });
    const menu = { ...shells[1], dataset: {}, hasAttribute: (name: string) => name === "popover" } as unknown as HTMLElement;
    function update(open: boolean) {
      page.portals = open ? [panel, menu] : [panel];
      page.levels = new Map([bar, ...page.portals].map((shell, i) => [shell, i]));
      page.total = page.passes = page.levels.size;
      runtime.update({ blurRadius: 1 }, null, null, page.portals.map((_, i) => ({ id: String(i) })));
      paint();
    }

    update(false);
    expect(create).toHaveBeenCalledOnce();
    const repaint = create.mock.calls[0][1];
    expect(ink.present).toHaveBeenLastCalledWith(false, 1);
    expect(gl.texSubImage2D).not.toHaveBeenCalled();
    canvas.requestPaint.mockClear();
    repaint();
    expect(canvas.requestPaint).not.toHaveBeenCalled();

    update(true);
    expect(ink.present).toHaveBeenLastCalledWith(true, 1);
    expect(gl.texSubImage2D).toHaveBeenCalledOnce();
    repaint();
    paint();
    expect(gl.texSubImage2D).toHaveBeenCalledTimes(2);

    update(false);
    expect(create).toHaveBeenCalledOnce();
    expect(ink.dispose).not.toHaveBeenCalled();
    expect(ink.present).toHaveBeenLastCalledWith(false, 1);
    canvas.requestPaint.mockClear();
    repaint();
    expect(canvas.requestPaint).not.toHaveBeenCalled();
    expect(gl.texSubImage2D).toHaveBeenCalledTimes(2);
    runtime.dispose();
    expect(ink.dispose).toHaveBeenCalledOnce();
  });

  it("draws the latest portal position before native paint and reuses the lower pass", () => {
    const { gl, canvas, movePortal, frames, paint, source, runtime } = setupPortal();
    movePortal(325);
    movePortal(357);
    expect(frames).toHaveLength(1);
    expect(canvas.requestPaint).toHaveBeenCalledOnce();
    frames.shift()!(16);
    expect(gl.drawArrays).toHaveBeenCalledTimes(2);
    expect(gl.uniform4fv.mock.calls.find(([name]) => name === "uShells[0]")?.[1][0]).toBe(357);
    expect(gl.texElementSubImage2D).not.toHaveBeenCalled();
    expect(gl.texSubImage2D).not.toHaveBeenCalled();
    paint();
    expect(gl.drawArrays).toHaveBeenCalledTimes(2);

    movePortal(389);
    frames.shift()!(32);
    expect(gl.drawArrays).toHaveBeenCalledTimes(4);
    paint([source]);
    expect(gl.texElementSubImage2D).toHaveBeenCalledOnce();
    expect(gl.drawArrays).toHaveBeenCalledTimes(6);
    runtime.dispose();
  });

  it("restores the lower pass before clipping refraction to the current portal shadow", () => {
    const { gl, getContext, movePortal, frames, paint, runtime } = setupPortal();
    expect(getContext).toHaveBeenCalledWith("webgl2", expect.objectContaining({ preserveDrawingBuffer: false }));
    expect(gl.scissor).not.toHaveBeenCalled();
    movePortal(325);
    movePortal(357);
    frames.shift()!(16);
    expect(gl.uniform1i).toHaveBeenCalledWith("uBottomRow", -1);
    // Copy the sharp input across the viewport first. Only the new 120px
    // face, 5 shadow radii and 2px rounding margin need refraction.
    expect(gl.scissor).toHaveBeenCalledWith(316, 346, 202, 122);
    expect(gl.drawArrays.mock.invocationCallOrder[0]).toBeLessThan(gl.scissor.mock.invocationCallOrder[0]);
    expect(gl.drawArrays.mock.invocationCallOrder[1]).toBeGreaterThan(gl.scissor.mock.invocationCallOrder[0]);
    expect(gl.disable).toHaveBeenLastCalledWith(gl.SCISSOR_TEST);
    movePortal(389);
    paint();
    expect(gl.scissor).toHaveBeenLastCalledWith(348, 346, 202, 122);
    movePortal(-30);
    paint();
    expect(gl.scissor).toHaveBeenLastCalledWith(0, 346, 131, 122);
    expect(gl.drawArrays).toHaveBeenCalledTimes(6);
    runtime.dispose();
  });

  it("keeps full WebGL refraction when the optional copy program cannot link", () => {
    vi.spyOn(glassLayers, "createPortalCopy").mockImplementationOnce(() => { throw new Error("Link failure"); });
    const { gl, movePortal, paint, runtime, report } = setupPortal();
    movePortal(330);
    paint();
    expect(gl.drawArrays).toHaveBeenCalledOnce();
    expect(gl.scissor).not.toHaveBeenCalled();
    expect(report).toHaveBeenLastCalledWith("webgl");
    runtime.dispose();
  });

  it("maps wrapped native page rows when dragging a lone portal after a scroll", () => {
    const { gl, container, page, runtime, paint, movePortal } = setupPortal();
    page.levels = new Map([[page.portals[0], 0]]);
    page.total = page.passes = 1;
    runtime.update({ blurRadius: 1 }, null, null, [{ id: "rear" }]);
    paint();
    gl.drawArrays.mockClear();
    container.top = -320;
    window.dispatchEvent(new Event("scroll"));
    paint();
    expect(gl.drawArrays).toHaveBeenCalledOnce();
    expect(gl.scissor).not.toHaveBeenCalled();
    expect(gl.uniform1i.mock.calls.some(([name]) => name === "uBottomRow")).toBe(false);
    // The 720-row ring starts at physical row 320. The shader wraps the
    // last 80 visible rows back to the beginning without a second draw.
    movePortal(330);
    paint();
    expect(gl.uniform1i).toHaveBeenCalledWith("uBottomRow", 799);
    expect(gl.drawArrays).toHaveBeenCalledTimes(3);
    expect(gl.scissor).toHaveBeenCalledOnce();
    runtime.dispose();
  });

  it("repaints across scroll, backdrop, lower lens and material changes during drag", () => {
    const { gl, source, shells, container, movePortal, paint, runtime } = setupPortal();
    container.top = -50;
    window.dispatchEvent(new Event("scroll"));
    movePortal(310);
    paint();
    movePortal(320);
    paint([source]);
    shells[0].left += 10;
    movePortal(330);
    paint();
    runtime.update({ blurRadius: 1, shadowExpand: 8 }, null, null, [{ id: "rear" }]);
    movePortal(340);
    paint();
    expect(gl.drawArrays).toHaveBeenCalledTimes(8);
    expect(gl.scissor).not.toHaveBeenCalled();
    expect(gl.uniform1i.mock.calls.some(([name]) => name === "uBottomRow")).toBe(false);
    movePortal(350);
    paint();
    expect(gl.scissor).toHaveBeenCalledOnce();
    runtime.dispose();
  });

  it.each([true, false])("reuses only intermediate pixels from the same scroll frame (specialized shader %s)", specialized => {
    const { gl, shells, page, container, paint, runtime, report } = setupPortal();
    const [bar, portal] = page.levels.keys();
    const extra = [[100, 45], [250, 65], [460, 300]].map(([left, top]) =>
      ({ ...shells[0], left, top, dataset: {} } as unknown as HTMLElement));
    const nodes = [bar, ...extra, portal];
    page.levels = new Map(nodes.map((node, level) => [node, level]));
    page.total = page.passes = nodes.length;
    const layers = extra.concat(portal).map((_, i) => ({ id: String(i) }));
    const label = {} as HTMLElement;
    page.labels.set(extra[1], label);
    const compile = vi.spyOn(gl, "createProgram");
    if (!specialized) compile.mockImplementationOnce(() => { throw new Error("No optional program"); });
    runtime.update({ blurRadius: 1, shadowFactor: 0, shadowX: 0, shadowY: 0 }, null, null, layers);
    paint([label]);
    const single = compile.mock.results[0].value;
    expect(gl.scissor).not.toHaveBeenCalled();
    gl.drawArrays.mockClear();
    gl.useProgram.mockClear();
    gl.uniform2f.mockClear();

    function scroll(y: number) {
      container.top = -y;
      window.dispatchEvent(new Event("scroll"));
      paint([label]);
    }
    scroll(20);
    expect(gl.drawArrays).toHaveBeenCalledTimes(6); // Five lenses and the live label.
    // The first two writes seed both targets. Each subsequent intermediate
    // includes the preceding pass, even where its label misses this lens.
    expect(gl.scissor.mock.calls).toEqual([[98, 373, 274, 64], [248, 138, 334, 279]]);
    expect(gl.disable).toHaveBeenLastCalledWith(gl.SCISSOR_TEST);
    expect(gl.uniform2f).toHaveBeenCalledWith("uGap", 85, 480);
    expect(gl.uniform2f).toHaveBeenCalledWith("uGap", 0, 300);
    if (specialized) expect(gl.useProgram.mock.calls.filter(([p]) => p === single)).toHaveLength(4);

    gl.scissor.mockClear();
    extra[0].getBoundingClientRect = () => ({ left: 170, top: 45, width: 120, height: 40 } as DOMRect);
    scroll(40);
    expect(gl.scissor).not.toHaveBeenCalled();
    scroll(60);
    expect(gl.scissor).toHaveBeenCalledTimes(2);
    expect(report).toHaveBeenLastCalledWith("webgl");
    runtime.dispose();
    if (specialized) expect(gl.deleteProgram).toHaveBeenCalledWith(single);
  });

  it("probes a submitted frame once without redrawing and cancels the probe on manual quality", () => {
    const { gl, canvas, frames, movePortal, paint, runtime } = setupPortal();
    runtime.setPixelRatio("auto");
    paint();
    expect(frames).toHaveLength(0);
    movePortal(320);
    frames.shift()!(16);
    paint();
    expect(frames).toHaveLength(1);
    canvas.requestPaint.mockClear();
    frames.shift()!(32);
    expect(gl.drawArrays).toHaveBeenCalledTimes(2);
    expect(canvas.requestPaint).not.toHaveBeenCalled();
    expect(frames).toHaveLength(0);

    movePortal(335);
    frames.shift()!(48);
    expect(frames).toHaveLength(1);
    runtime.setPixelRatio(1);
    expect(cancelAnimationFrame).toHaveBeenLastCalledWith(1);
    frames.shift()!(64);
    paint();
    movePortal(350);
    frames.shift()!(80);
    paint();
    expect(frames).toHaveLength(0);
    expect(gl.drawArrays).toHaveBeenCalledTimes(6);
    runtime.dispose();
  });

  it("skips the queued portal frame if native paint has already consumed the movement", () => {
    const { gl, movePortal, frames, paint, runtime } = setupPortal();
    movePortal(320);
    paint();
    expect(gl.drawArrays).toHaveBeenCalledTimes(2);
    frames.shift()!(16);
    expect(gl.drawArrays).toHaveBeenCalledTimes(2);
    runtime.dispose();
  });

  it("defers a resized portal viewport to native paint and stops pending work on teardown", () => {
    const { gl, canvas, movePortal, frames, paint, runtime } = setupPortal();
    movePortal(320);
    canvas.clientWidth += 100;
    frames.shift()!(16);
    expect(gl.drawArrays).not.toHaveBeenCalled();
    expect(gl.texElementSubImage2D).not.toHaveBeenCalled();
    paint();
    expect(gl.drawArrays).toHaveBeenCalledTimes(2);
    expect(gl.texElementSubImage2D).toHaveBeenCalledOnce();
    expect(gl.scissor).not.toHaveBeenCalled();
    movePortal(360);
    runtime.dispose();
    frames.shift()!(32);
    expect(gl.drawArrays).toHaveBeenCalledTimes(2);
  });

  it("adds and removes a portal without rebuilding the viewport or reuploading its backdrop", () => {
    const { gl, paint, source, popover, runtime, getContext, container } = setup({ scrolling: true });
    const settings = { blurRadius: 1 };
    paint([source]);
    expect(gl.uniform1i).toHaveBeenCalledWith("uCount", 2);
    gl.texElementSubImage2D.mockClear();
    runtime.update(settings, popover as unknown as HTMLElement);
    paint();
    expect(gl.uniform1i).toHaveBeenCalledWith("uCount", 3);
    expect(popover.dataset.glassOptics).toBe("lit");
    gl.uniform1i.mockClear();
    runtime.update(settings, null);
    paint();
    expect(gl.uniform1i).toHaveBeenCalledWith("uCount", 2);
    expect(popover.dataset.glassOptics).toBeUndefined();
    expect(getContext).toHaveBeenCalledOnce();
    expect(container.insertBefore).toHaveBeenCalledOnce();
    expect(gl.texElementSubImage2D).not.toHaveBeenCalled();
    runtime.dispose();
  });

  it("draws a portaled popover with the viewport lenses and restores its CSS on teardown", () => {
    const { gl, paint, source, popover, runtime } = setup({ scrolling: true, withPopover: true });
    expect(popover.dataset.glassOptics).toBeUndefined();
    paint([source]);
    expect(gl.uniform1i).toHaveBeenCalledWith("uCount", 3);
    expect(gl.drawArrays).toHaveBeenCalledOnce();
    expect(popover.dataset.glassOptics).toBe("lit");
    runtime.dispose();
    expect(popover.dataset.glassOptics).toBeUndefined();
  });

  it("draws an external foreground shell and its native popover together", () => {
    const { gl, paint, source, popover, shells, runtime, getContext } = setup({ scrolling: true });
    const panel = { ...shells[0], left: 400, dataset: {} as Record<string, string>, isConnected: true, matches: () => true };
    paint([source]);
    runtime.update({ blurRadius: 1 }, popover as unknown as HTMLElement, panel as unknown as HTMLElement);
    paint();
    expect(gl.uniform1i).toHaveBeenCalledWith("uCount", 4);
    expect(panel.dataset.glassOptics).toBe("lit");
    expect(popover.dataset.glassOptics).toBe("lit");
    runtime.update({ blurRadius: 1 }, null, panel as unknown as HTMLElement);
    paint();
    expect(gl.uniform1i).toHaveBeenCalledWith("uCount", 3);
    expect(panel.dataset.glassOptics).toBe("lit");
    expect(popover.dataset.glassOptics).toBeUndefined();
    expect(getContext).toHaveBeenCalledOnce();
    runtime.dispose();
    expect(panel.dataset.glassOptics).toBeUndefined();
  });

  it("waits for preview linking without blocking other frames or touching an aborted preview", async () => {
    const { gl, getContext, runtime, host, source, raster, report, loseContext } = setup({ nested: true, decorative: true });
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (tick: FrameRequestCallback) => frames.push(tick));
    const advance = async () => {
      for (const tick of frames.splice(0)) tick(0);
      await Promise.resolve();
    };
    let ready = false;
    const check = vi.fn((_program: WebGLProgram, property: number) => property === 2 ? ready : true);
    Object.assign(gl, {
      LINK_STATUS: 1, getProgramParameter: check, flush: vi.fn(), isContextLost: () => false,
      getExtension: (name: string) => name === "WEBGL_lose_context" ? { loseContext } : { COMPLETION_STATUS_KHR: 2 },
    });
    getContext.mockClear();
    const cancelled = new AbortController();
    const pending = preparePreview(new AbortController().signal);
    const skipped = preparePreview(cancelled.signal);
    await advance();
    expect(getContext).toHaveBeenCalledOnce();
    cancelled.abort();
    await advance();
    expect(await skipped).toBeUndefined();
    expect(getContext).toHaveBeenCalledOnce();
    expect(check.mock.calls.map(call => call[1])).toEqual([2]);
    ready = true;
    await advance();
    const prepared = await pending;
    expect(prepared?.gl).toBe(gl);
    expect(check.mock.calls.map(call => call[1])).toEqual([2, 2, 1]);
    // A browser may support the parent drawable without implementing
    // drawElementImage on the nested two-dimensional source.
    Object.assign(raster, { drawElementImage: undefined });
    const unsupported = renderGlass(host as unknown as HTMLElement, source as unknown as HTMLElement,
      {}, report, false, 2, prepared);
    expect(unsupported).toBeUndefined();
    expect(gl.deleteProgram).toHaveBeenCalledWith(prepared!.program);
    expect(loseContext).toHaveBeenCalledOnce();
    gl.deleteProgram.mockClear();

    const interrupted = new AbortController();
    const inFlight = preparePreview(interrupted.signal);
    await advance();
    interrupted.abort();
    await advance();
    expect(await inFlight).toBeUndefined();
    expect(loseContext).toHaveBeenCalledTimes(2);
    expect(gl.deleteProgram).toHaveBeenCalledOnce();
    runtime.dispose();
  });

  it("batches offscreen changes but refreshes each section before scrolling into it", () => {
    const { page, gl } = setupUnderlay();
    const timer = vi.spyOn(window, "setTimeout");
    gl.texElementSubImage2D.mockClear();
    page.paint([page.source, page.sections[1], page.sections[2]]);
    page.paint([page.source, page.sections[1]]);
    expect(gl.texElementSubImage2D).not.toHaveBeenCalled();
    page.container.top = -1;
    window.dispatchEvent(new Event("scroll"));
    page.paint();
    expect(gl.texElementSubImage2D.mock.calls.map(call => call[4])).toEqual([page.sections[1]]);
    // The other section warms in a later frame. A subsequent scroll
    // through either section should reuse the uploaded pixels.
    const warm = timer.mock.lastCall![0] as () => void;
    warm();
    page.paint();
    page.container.top = -500;
    window.dispatchEvent(new Event("scroll"));
    page.paint();
    expect(gl.texElementSubImage2D.mock.calls.map(call => call[4])).toEqual(page.sections.slice(1));
    page.runtime.dispose();
  });

  it("flushes deferred artwork only when increased splay can reach beyond the viewport", () => {
    const { page, gl } = setupUnderlay();
    page.runtime.update({ refDistance: 0.14 });
    gl.texElementSubImage2D.mockClear();
    page.paint([page.source, page.sections[1]]);
    expect(gl.texElementSubImage2D).not.toHaveBeenCalled();
    page.runtime.update({ refDistance: 0.14, refSplay: 100 });
    page.paint();
    expect(gl.texElementSubImage2D.mock.calls.map(call => call[4])).toEqual(page.sections.slice(1));
    page.runtime.dispose();
  });

  it("adapts to resolution and size changes without replacing the canvas or drawable", () => {
    const { canvas, source, gl, runtime, paint, getContext } = setup();
    window.devicePixelRatio = 2;
    runtime.setPixelRatio("auto");
    paint([source]);
    expect(canvas.width).toBe(1800);
    canvas.clientWidth = canvas.clientHeight = 1000;
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: canvas.clientWidth, height: canvas.clientHeight });
    paint();
    expect(canvas.width).toBe(1414);
    runtime.setPixelRatio(1);
    paint();
    expect(canvas.width).toBe(1000);
    expect(source.parentNode).toBe(canvas);
    expect(getContext).toHaveBeenCalledTimes(1);
    expect(gl.uniform2f).toHaveBeenCalledWith("uViewport", 1000, 1000);
    runtime.dispose();
  });

  it("caps decorative backing pixels while preserving CSS coordinates", () => {
    const { gl, canvas, drawableCanvas, paint, runtime } = setup({
      nested: true, decorative: true, maxPixelRatio: 1.5,
    });
    window.devicePixelRatio = 2;
    paint();
    expect(canvas.width).toBe(1350);
    expect(drawableCanvas.height).toBe(720);
    expect(gl.uniform2f).toHaveBeenCalledWith("uViewport", 900, 480);
    window.devicePixelRatio = 1;
    paint();
    expect(canvas.width).toBe(900);
    expect(drawableCanvas.height).toBe(480);
    runtime.dispose();
  });

  it("uses the local scrollport for geometry and reuses nearby rows", () => {
    const { gl, canvas, host, container, source, paint, runtime } = setup({ scrolling: true, localScroll: true });
    expect(canvas.style).toMatchObject({ height: "480px" });
    paint([source]);
    const calls = canvas.updateElementGeometry.mock.calls.length;
    container.top = -30;
    window.dispatchEvent(new Event("scroll"));
    expect(canvas.updateElementGeometry).toHaveBeenCalledTimes(calls);
    host.dispatchEvent(new Event("scroll"));
    expect(canvas.updateElementGeometry).toHaveBeenLastCalledWith(source, { canvasTransform: { x: 0, y: -30 } });
    paint();
    const uploads = gl.texElementSubImage2D.mock.calls.length;
    container.top = -90;
    host.dispatchEvent(new Event("scroll"));
    paint();
    expect(gl.texElementSubImage2D).toHaveBeenCalledTimes(uploads);
    expect(canvas.height).toBe(480);
    expect(container.style.height).toBe("1600px");
    runtime.dispose();
    expect(source.parentNode).toBe(container);
  });

  it("scrolls the original backdrop and its hit targets together beneath a fixed lens", () => {
    const { gl, canvas, container, source, paint, report, shells } = setup({ scrolling: true });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(container.style.height).toBe("1600px");
    shells[0].dataset.glassReflectionWidth = "2";
    paint([source]);
    const widths = gl.uniform1fv.mock.calls.find(([name]) => name === "uReflectionWidths[0]")![1];
    expect([...widths.slice(0, 2)]).toEqual([2, -1]);
    for (const y of [10, 110, 525.5, 50, 0]) {
      container.top = -y;
      window.dispatchEvent(new Event("scroll"));
      expect(canvas.updateElementGeometry).toHaveBeenLastCalledWith(source, { canvasTransform: { x: 0, y: -y } });
      paint();
      const [, top, height] = gl.uniform4f.mock.calls.filter(([name]) => name === "uSource").at(-1)!;
      expect(top).toBeLessThanOrEqual(0);
      expect(top + height).toBeGreaterThanOrEqual(480);
      expect(Number.isInteger(top)).toBe(true);
      if (y === 10) expect(gl.texElementSubImage2D.mock.calls.at(-1)?.at(-1)).toMatchObject({ sy: 480, sheight: 240 });
      if (y === 110) {
        expect(top).toBe(-110);
        expect(gl.texElementSubImage2D).toHaveBeenCalledTimes(2);
      }
    }
    expect(gl.drawArrays).toHaveBeenCalledTimes(6);
    expect(gl.uniform1i.mock.calls.filter(([name]) => name === "uCount")).toHaveLength(1);
    canvas.dispatchEvent(new Event("webglcontextlost"));
    expect(report).toHaveBeenLastCalledWith("css");
    expect(container.style.removeProperty).toHaveBeenCalledWith("height");
    expect(source.parentNode).toBe(container);
    expect(shells.every(shell => !shell.dataset.glassOptics)).toBe(true);
  });

  it("moves cached sections and hit targets together, refreshing just the changed section", () => {
    const { gl, canvas, source, container, sections, paint, runtime } = setup({ scrolling: true, sectioned: true });
    paint([source]);
    expect(gl.texElementSubImage2D.mock.calls.map(call => call.at(-1).height)).toEqual([480, 375, 745]);
    gl.texElementSubImage2D.mockClear();
    container.top = -570.5;
    window.dispatchEvent(new Event("scroll"));
    paint();
    expect(gl.texElementSubImage2D).not.toHaveBeenCalled();
    expect(canvas.updateElementGeometry).toHaveBeenCalledWith(sections[1], { canvasTransform: { x: 0, y: -90.5 } });
    expect(gl.uniform4f).toHaveBeenCalledWith("uSource", -571, 1600, 0, 1600);
    paint([source, sections[1]]);
    expect(gl.texElementSubImage2D).toHaveBeenCalledOnce();
    expect(gl.texElementSubImage2D.mock.calls[0].slice(3)).toEqual([480, sections[1],
      expect.objectContaining({ sy: 0, height: 375 })]);
    paint([source]);
    expect(gl.texElementSubImage2D).toHaveBeenCalledTimes(4);
    runtime.dispose();
    for (const node of sections) expect(node.removeAttribute).toHaveBeenCalledWith("drawable");
  });

  it("defers filtering changed rows outside the navigation's sampling window", () => {
    const { gl, source, sections, paint, runtime, container } = setup({ scrolling: true, sectioned: true });
    runtime.update({ blurRadius: 12 });
    paint([source]);
    gl.drawArrays.mockClear();
    gl.texElementSubImage2D.mockClear();
    paint([source, sections[2]]);
    expect(gl.texElementSubImage2D).toHaveBeenCalledOnce();
    expect(gl.drawArrays).toHaveBeenCalledOnce();
    paint([source, sections[0]]);
    expect(gl.drawArrays).toHaveBeenCalledTimes(5);
    container.top = -800;
    window.dispatchEvent(new Event("scroll"));
    paint();
    expect(gl.drawArrays).toHaveBeenCalledTimes(9);
    expect(gl.texElementSubImage2D).toHaveBeenCalledTimes(2);
    runtime.dispose();
  });

  it("bounds inward rays from the top of a single aligned lens, with a conservative fallback", () => {
    const { gl, source, shells, paint, runtime } = setup({ scrolling: true, sectioned: true });
    shells[1].checkVisibility = () => false;
    runtime.update({ blurRadius: 12, refSplay: 0 });
    paint([source]);
    // Y = 50, maximum travel ~119, plus scroll slack, AA and kernel padding.
    expect(gl.scissor).toHaveBeenLastCalledWith(0, 0, 450, 214);
    runtime.update({ blurRadius: 12, refDistance: -0.05, refSplay: 0 });
    paint();
    expect(gl.scissor).toHaveBeenLastCalledWith(0, 0, 450, 234);
    runtime.update({ blurRadius: 12 });
    paint();
    expect(gl.scissor).toHaveBeenLastCalledWith(0, 0, 450, 238);
    expect(gl.drawArrays).toHaveBeenCalledTimes(12);
    runtime.dispose();
  });

  it("retains a five-pass underlay and only filters pixels that a nearer lens can sample", () => {
    const { page, art, gl } = setupUnderlay();
    const { shells, runtime, source, host, paint } = art;
    const layers = ["base", "one", "two", "three"].map(id => ({ id }));
    // One free control, then five overlapping faces from back to front.
    for (const [i, left] of [65, 675, 650, 610, 545, 480].entries()) {
      if (!shells[i]) shells.push({ ...shells[1], dataset: {} });
      const layer = layers[Math.max(0, i - 1)];
      Object.assign(shells[i], { left, closest: (query: string) => query === "[data-glass-layer]"
        ? layer && { dataset: { glassLayer: layer.id } } : host });
    }
    const settings = { blurRadius: 5, shadowExpand: 8 };
    runtime.update(settings, null, null, layers);
    paint([source]);
    const move = (left: number, wave = false) => {
      gl.drawArrays.mockClear();
      gl.scissor.mockClear();
      gl.blitFramebuffer.mockClear();
      gl.texImage2D.mockClear();
      shells[0].left = left;
      if (wave) for (const pane of shells.slice(1)) pane.top -= 1;
      host.dispatchEvent(new Event("scroll"));
      paint();
      expect(gl.texImage2D).not.toHaveBeenCalled();
    };
    move(85);
    expect(gl.drawArrays).toHaveBeenCalledOnce();
    // Old left and new right, 5 shadow radii on each side and 2px AA.
    expect(gl.scissor).toHaveBeenCalledWith(35, 83, 335, 185);
    expect(gl.blitFramebuffer).toHaveBeenCalledTimes(2);
    for (const args of gl.blitFramebuffer.mock.calls) {
      expect(args.slice(0, 8)).toEqual([35, 83, 370, 268, 35, 83, 370, 268]);
    }

    move(165);
    // Only the sharp exterior reflection can reach this shadow.
    expect(gl.drawArrays).toHaveBeenCalledTimes(2);
    move(205);
    // Now the blur reads it too. Update a strip in the existing grid.
    expect(gl.drawArrays).toHaveBeenCalledTimes(4);
    expect(gl.scissor.mock.calls[1][2]).toBeLessThan(80);
    move(100, true);
    expect(gl.drawArrays).toHaveBeenCalledTimes(13);
    expect(gl.scissor.mock.calls.at(-1)![0]).toBeGreaterThan(500);
    expect(gl.blitFramebuffer).toHaveBeenCalledTimes(2);

    // Paint overlap and a fresh background both require the normal stack.
    move(310);
    expect(gl.drawArrays).toHaveBeenCalledTimes(13);
    expect(gl.blitFramebuffer).not.toHaveBeenCalled();
    gl.drawArrays.mockClear();
    paint([source]);
    expect(gl.drawArrays).toHaveBeenCalledTimes(15);
    expect(gl.blitFramebuffer).not.toHaveBeenCalled();
    art.runtime.dispose();
    page.runtime.dispose();
  });

  it("moves lit panes without DOM reads and restores their current CSS offset on teardown", () => {
    const { gl, shells, paint, runtime, canvas, host } = setup();
    const pane = shells[1] as unknown as HTMLElement;
    const rect = vi.spyOn(pane, "getBoundingClientRect");
    setGlassOffsetY(pane, 0);
    paint();
    canvas.requestPaint.mockClear();
    gl.uniform4fv.mockClear();
    gl.uniform1fv.mockClear();
    rect.mockClear();
    shells[1].style.setProperty.mockClear();
    for (const y of [1.125, -2.5, -2.5]) setGlassOffsetY(pane, y);
    expect(canvas.requestPaint).toHaveBeenCalledOnce();
    paint();
    expect(rect).not.toHaveBeenCalled();
    expect(gl.uniform4fv).toHaveBeenCalledOnce();
    expect(gl.uniform4fv.mock.calls[0][1][5]).toBe(47.5);
    expect(gl.uniform1fv).not.toHaveBeenCalled();
    expect(shells[1].style.setProperty).not.toHaveBeenCalled();

    shells[1].top = 80;
    host.dispatchEvent(new Event("scroll"));
    paint();
    expect(rect).toHaveBeenCalledOnce();
    expect(gl.uniform4fv.mock.calls[0][1][5]).toBe(77.5);
    runtime.dispose();
    expect(shells[1].style.setProperty).toHaveBeenLastCalledWith("translate", "0 -2.5px");
    setGlassOffsetY(pane, 3);
    expect(shells[1].style.setProperty).toHaveBeenLastCalledWith("translate", "0 3px");
  });

  it("reuses page uploads across the smaller default navigation blur windows", () => {
    const { gl, source, container, paint, runtime } = setup({ scrolling: true, sectioned: true });
    runtime.update({ blurRadius: 12 });
    paint([source]);
    // The page spans 1600 rows. The padded 720-row window uses half-resolution targets.
    expect(gl.texImage2D.mock.calls.map(args => args[4])).toEqual([1600, 360, 360]);
    // Include 240 scroll rows, a 90px shell bottom, the ~126px splayed RGB ray and kernel.
    expect(gl.scissor).toHaveBeenCalledWith(0, 0, 450, 238);
    expect(gl.disable).toHaveBeenCalledWith(gl.SCISSOR_TEST);
    gl.texElementSubImage2D.mockClear();
    gl.drawArrays.mockClear();
    function scrollTo(y: number) {
      container.top = -y;
      window.dispatchEvent(new Event("scroll"));
      paint();
    }
    scrollTo(100);
    expect(gl.drawArrays).toHaveBeenCalledOnce();
    expect(gl.uniform4f).toHaveBeenCalledWith("uSource", -100, 720, 0, 720);
    scrollTo(500);
    expect(gl.drawArrays).toHaveBeenCalledTimes(5);
    expect(gl.uniform2f).toHaveBeenCalledWith("uWindow", 470, 720);
    expect(gl.uniform4f).toHaveBeenCalledWith("uSource", -30, 720, 470, 720);
    expect(gl.texElementSubImage2D).not.toHaveBeenCalled();
    runtime.dispose();
  });

  it("clears cached CSS panes outside the foreground ink once after the WebGL handoff", () => {
    const { page, gl, frames } = setupUnderlay();
    const hero = page.sections[0];
    Object.assign(hero, {
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 480 }),
      querySelector: () => ({ dataset: { glassInk: "0" },
        getBoundingClientRect: () => ({ left: 10, top: 20, right: 200, bottom: 90, width: 190, height: 70 }) }),
    });
    page.paint([hero]);
    gl.texElementSubImage2D.mockClear();
    frames.splice(0).forEach(tick => tick(16));
    page.paint();
    expect(gl.texElementSubImage2D).toHaveBeenCalledOnce();
    expect(gl.texElementSubImage2D.mock.calls[0][5].width).toBe(1800);
    page.paint([hero]);
    expect(gl.texElementSubImage2D.mock.calls[1][5].width).toBeLessThan(1800);
    page.runtime.dispose();
  });

  it("draws moving underlay lenses in the viewport context without uploading either backdrop again", () => {
    const { page, art, gl } = setupUnderlay();
    expect(art.getContext.mock.calls.map(([type]) => type)).toEqual(["2d"]);
    expect(page.host.append).toHaveBeenCalledWith(art.drawableCanvas);
    expect(gl.uniform2f).toHaveBeenCalledWith("uUnderlayRows", 0, 960);
    expect(art.raster.drawElementImage).toHaveBeenCalledWith(art.source, 0, 0, 1350, 720);
    expect(gl.texElementSubImage2D).toHaveBeenCalledOnce();
    expect(gl.texSubImage2D).toHaveBeenCalledOnce();
    gl.drawArrays.mockClear();
    gl.scissor.mockClear();
    page.canvas.requestPaint.mockClear();
    for (const shell of art.shells) shell.left += 80;
    art.host.dispatchEvent(new Event("scroll"));
    art.paint();
    expect(page.canvas.requestPaint).toHaveBeenCalled();
    page.paint();
    // Both lens footprints lie below the navigation's filtered rows.
    // The scissor must erase the old position as well as draw the new one.
    expect(gl.drawArrays).toHaveBeenCalledTimes(2);
    const [x, , width, height] = gl.scissor.mock.calls[0];
    expect(x).toBeLessThanOrEqual(20 * 1.5);
    expect(x + width).toBeGreaterThanOrEqual((300 + 80 + 120) * 1.5);
    expect(height).toBeLessThan(720);
    // The outer stage scales up the changed texture, then includes its
    // own navigation even though the moved panes are further down.
    expect(gl.scissor).toHaveBeenCalledTimes(2);
    const [vx, vy, vw, vh] = gl.scissor.mock.calls[1];
    expect(vx + vw).toBeGreaterThanOrEqual((300 + 80 + 120) * 2);
    expect(vy + vh).toBeGreaterThanOrEqual((480 - 50) * 2);
    expect(vw * vh).toBeLessThan(1800 * 960);
    expect(gl.disable).toHaveBeenLastCalledWith(gl.SCISSOR_TEST);

    // Scrolling into previously invalidated rows restores the three blur
    // passes once, then reuses the expanded coverage on the next scroll.
    gl.drawArrays.mockClear();
    page.container.top = -160;
    window.dispatchEvent(new Event("scroll"));
    page.paint();
    expect(gl.drawArrays).toHaveBeenCalledTimes(4);
    page.container.top = -170;
    window.dispatchEvent(new Event("scroll"));
    page.paint();
    expect(gl.drawArrays).toHaveBeenCalledTimes(5);
    // At this offset the same animation is within reach of the lens.
    // Refresh its Gaussian without waiting for a change to the page DOM.
    gl.drawArrays.mockClear();
    art.shells[1].left += 10;
    art.host.dispatchEvent(new Event("scroll"));
    art.paint();
    page.paint();
    expect(gl.drawArrays).toHaveBeenCalledTimes(5);
    expect(gl.texElementSubImage2D).toHaveBeenCalledTimes(2);
    expect(gl.texSubImage2D).toHaveBeenCalledOnce();
    expect(art.raster.drawElementImage).toHaveBeenCalledOnce();
    page.runtime.dispose();
  });

  it("skips a static rear control but includes any pane in front of a changed lens", () => {
    const { page, art, gl } = setupUnderlay();
    function move(index: number) {
      gl.scissor.mockClear();
      art.shells[index].top -= 5;
      art.host.dispatchEvent(new Event("scroll"));
      art.paint();
      return gl.scissor.mock.calls[0];
    }
    const [frontX] = move(1);
    expect(frontX).toBeGreaterThan((20 + 120) * 1.5);
    const [x, , width] = move(0);
    expect(x).toBeLessThanOrEqual(20 * 1.5);
    expect(x + width).toBeGreaterThanOrEqual((300 + 120) * 1.5);
    page.runtime.dispose();
  });

  it("stops compositing a detached underlay and keeps the viewport live", () => {
    const { page, art, gl } = setupUnderlay();
    gl.uniform2f.mockClear();
    gl.drawArrays.mockClear();
    art.runtime.dispose();
    page.paint();
    expect(art.source.parentNode).toBe(art.container);
    expect(gl.uniform2f).toHaveBeenCalledWith("uUnderlayRows", 0, 0);
    expect(gl.drawArrays).toHaveBeenCalledTimes(4);
    expect(page.report).toHaveBeenLastCalledWith("webgl");
    page.runtime.dispose();
  });

  it.each(["unmount", "beforeprint"])("releases the shared viewport on %s without reporting a failure", reason => {
    const { page, art } = setupUnderlay();
    if (reason === "unmount") page.runtime.dispose();
    else window.dispatchEvent(new Event("beforeprint"));
    expect(art.report).toHaveBeenLastCalledWith("css");
    if (reason === "beforeprint") expect(page.report).toHaveBeenLastCalledWith("css");
    for (const stage of [page, art]) {
      expect(stage.onFallback).not.toHaveBeenCalled();
      expect(stage.source.parentNode).toBe(stage.container);
      expect(stage.shells.every(shell => !shell.dataset.glassOptics)).toBe(true);
    }
  });

  it("restores both original backdrops and CSS paint on shared context loss", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { page, art, gl } = setupUnderlay();
    for (const stage of [page, art]) expect(stage.report).toHaveBeenLastCalledWith("webgl");
    page.canvas.dispatchEvent(new Event("webglcontextlost"));
    gl.drawArrays.mockClear();
    for (const stage of [page, art]) {
      expect(stage.source.parentNode).toBe(stage.container);
      expect(stage.report).toHaveBeenLastCalledWith("css");
      expect(stage.onFallback).toHaveBeenCalledOnce();
      expect(stage.shells.every(shell => !shell.dataset.glassOptics)).toBe(true);
      stage.runtime.dispose();
      stage.paint([stage.source]);
      expect(stage.drawableCanvas.remove).toHaveBeenCalledOnce();
    }
    expect(gl.drawArrays).not.toHaveBeenCalled();
    expect(gl.deleteFramebuffer).toHaveBeenCalledTimes(3); // two blur chains and the underlay
  });

  it("keeps the decorative source outside the viewport drawable and reuses it during a drag", () => {
    const { gl, canvas, source, container, host, shells, runtime, paint, outer, drawableCanvas, raster } =
      setup({ nested: true, decorative: true });
    expect(canvas.content).toBe("");
    expect(drawableCanvas.content).toBe("drawable");
    expect(outer.append).toHaveBeenCalledWith(drawableCanvas);
    expect(source.parentNode).toBe(drawableCanvas);
    paint([source]);
    shells[0].left += 24;
    host.dispatchEvent(new Event("scroll"));
    paint();
    expect(gl.drawArrays).toHaveBeenCalledTimes(2);
    expect(raster.drawElementImage).toHaveBeenCalledExactlyOnceWith(source, 0, 0, 900, 480);
    expect(gl.texSubImage2D).toHaveBeenCalledTimes(1);
    expect(gl.texElementSubImage2D).not.toHaveBeenCalled();
    runtime.dispose();
    expect(source.parentNode).toBe(container);
    expect(drawableCanvas.remove).toHaveBeenCalledOnce();
  });

  it("measures fixed controls from their host when another stage moves the artwork", () => {
    const { host, gl, source, paint, runtime } = setup({ nested: true, decorative: true });
    Object.assign(host, {
      contains: () => false,
      getBoundingClientRect: () => ({ left: 8, top: 16, width: 900, height: 480 }),
    });
    paint([source]);
    const rects = gl.uniform4fv.mock.calls.find(([name]) => name === "uShells[0]")?.[1] as Float32Array;
    expect(Array.from(rects.slice(0, 4))).toEqual([12, 34, 120, 40]);
    runtime.dispose();
  });

  it("leaves interactive child backdrops in place inside a viewport", () => {
    const { source, container, runtime, outer } = setup({ nested: true });
    expect(runtime).toBeUndefined();
    expect(source.parentNode).toBe(container);
    expect(outer.append).not.toHaveBeenCalled();
  });

  it("uses one draw for two moving lenses and uploads only a changed backdrop", () => {
    const { gl, host, source, shells, runtime, report, paint } = setup();
    expect(report).not.toHaveBeenCalled();
    paint([source]);
    expect(report).toHaveBeenCalledWith("webgl");
    expect(gl.uniform1i).toHaveBeenCalledWith("uCount", 2);
    expect(shells.every(shell => shell.dataset.glassOptics === "lit")).toBe(true);
    expect(gl.drawArrays).toHaveBeenCalledTimes(1);
    for (const shell of shells) shell.left += 24;
    host.dispatchEvent(new Event("scroll"));
    paint();
    paint();
    expect(gl.drawArrays).toHaveBeenCalledTimes(2);
    expect(gl.texElementSubImage2D).toHaveBeenCalledTimes(1);
    runtime.update({ blurRadius: 1, refDispersion: 0 });
    paint();
    expect(gl.drawArrays).toHaveBeenCalledTimes(3);
    expect(gl.texElementSubImage2D).toHaveBeenCalledTimes(1);
    paint([source]);
    expect(gl.drawArrays).toHaveBeenCalledTimes(4);
    expect(gl.texElementSubImage2D).toHaveBeenCalledTimes(2);
    runtime.dispose();
  });

  it("hands paint to WebGL after its first draw and restores only the released shells", () => {
    const { gl, source, host, shells, paint, runtime } = setup();
    const events: string[] = [];
    const stop = shells.map((shell, index) => watchGlassPaint(shell as unknown as HTMLElement, () => {
      events.push([index, shell.dataset.glassOptics ?? "css", gl.drawArrays.mock.calls.length].join("/"));
    }));
    expect(events).toEqual([]);
    paint([source]);
    expect(events).toEqual(["0/lit/1", "1/lit/1"]);
    shells[0].checkVisibility = () => false;
    host.dispatchEvent(new Event("scroll"));
    paint();
    expect(events.slice(2)).toEqual(["0/css/2"]);
    runtime.dispose();
    expect(events.slice(3)).toEqual(["1/css/2"]);
    stop.forEach(unsubscribe => unsubscribe());
  });

  it("softens the finished frame on the GPU only when requested and releases its targets on reset", () => {
    const { gl, source, shells, paint, runtime } = setup();
    paint([source]);
    expect(gl.texImage2D).toHaveBeenCalledOnce();
    runtime.update({ blurRadius: 1, shellBlur: 2 });
    gl.drawArrays.mockClear();
    paint();
    // One refraction draw, two Gaussian passes, then one masked composite.
    expect(gl.drawArrays).toHaveBeenCalledTimes(4);
    expect(gl.uniform1i).toHaveBeenCalledWith("uSoft", 1);
    expect(gl.texImage2D).toHaveBeenCalledTimes(4);
    expect(gl.texElementSubImage2D).toHaveBeenCalledOnce();
    expect(shells[0].style.setProperty).not.toHaveBeenCalled();
    runtime.update({ blurRadius: 1, shellBlur: 0 });
    paint();
    expect(gl.drawArrays).toHaveBeenCalledTimes(5);
    expect(gl.deleteTexture).toHaveBeenCalledTimes(3);
    expect(gl.deleteFramebuffer).toHaveBeenCalledTimes(2);
    runtime.dispose();
  });

  it.each(["context loss", "failed upload"])("restores the original node after %s", reason => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { gl, canvas, source, container, shells, runtime, report, onFallback, paint } = setup();
    const switched = vi.fn();
    const stop = watchGlassPaint(shells[0] as unknown as HTMLElement, switched);
    expect(source.parentNode).toBe(canvas);
    if (reason === "failed upload") gl.getError.mockReturnValueOnce(1);
    paint([source]);
    if (reason === "context loss") canvas.dispatchEvent(new Event("webglcontextlost"));
    expect(report).toHaveBeenLastCalledWith("css");
    expect(onFallback).toHaveBeenCalledOnce();
    expect(source.parentNode).toBe(container);
    expect(shells.every(shell => !shell.dataset.glassOptics)).toBe(true);
    expect(switched).toHaveBeenCalledTimes(reason === "failed upload" ? 0 : 2);
    stop();
    expect(canvas.remove).toHaveBeenCalledOnce();
    runtime.dispose();
    paint([source]);
    expect(gl.deleteTexture).toHaveBeenCalledOnce();
    expect(gl.deleteProgram).toHaveBeenCalledOnce();
    expect(gl.drawArrays).toHaveBeenCalledTimes(reason === "failed upload" ? 0 : 1);
  });
});
