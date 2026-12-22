import { scrollRegions } from "../scroll-regions";
import { createPortalInk } from "../portal-ink";
import type { PageOrder } from "../page-order";
import { createViewportBudget } from "./viewport-budget";
import { bindGlassOffset, setGlassOptics } from "../surface";
import { createGlassBounds, MAX_PAGE_SHELLS, MAX_SHELLS } from "./glass-bounds";
import {
  createLayerTargets, createPortalCopy, foregroundFragment, inkArea, layerDamage, partitionLayers, pixels, previewDamage, union, withShadow,
  type Area, type GlassLayer,
} from "./glass-layers";
import { vertexShader, fragmentShader } from "./refraction-shaders";
import { bindStudioUniforms, resolveSettings, pixelRatioLimit, splayFraction, stackPixelRatio, type StudioSettings } from "./studio-settings";
import { configureTexture, createStudioBlur } from "./studio-blur";
import { createShellBlur, shellComposite } from "./shell-blur";
import { CONTACT_REACH, watchPointerLight } from "./pointer-light";
import { blurWindow, textureBands, textureCapacity, textureWindow, type TextureWindow } from "./texture-window";

// A decorative first section can draw straight into the scrolling stage's
// context. Its foreground remains in the native page texture.
type Region = { left: number; top: number; right: number; bottom: number };
type StopReason = "teardown" | "failure";
type Underlay = {
  gl: DrawableGL;
  signal: AbortSignal;
  repaint: () => void;
  refreshForeground: () => void;
  publish: (frame: WebGLTexture | null, region?: Region) => void;
};
const underlays = new WeakMap<Element, Underlay>();

// Include the actual shadow support, even when it falls outside the face.
function lensArea(bounds: ReturnType<typeof createGlassBounds>, settings: StudioSettings,
  first = 0, previous?: Float32Array): Area {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const rects of previous && previous !== bounds.rects ? [previous, bounds.rects] : [bounds.rects]) {
    for (let i = first * 4; i < bounds.count * 4; i += 4) {
      left = Math.min(left, rects[i]);
      top = Math.min(top, rects[i + 1]);
      right = Math.max(right, rects[i] + rects[i + 2]);
      bottom = Math.max(bottom, rects[i + 1] + rects[i + 3]);
    }
  }
  return withShadow({ left, top, right, bottom }, settings);
}

// The underlay retains its last frame. A ray can only reach a changed
// pane from that pane or one in front of it. Include both poses and two
// backing pixels for edge coverage and rounding.
function lensDamage(bounds: ReturnType<typeof createGlassBounds>, previous: Float32Array,
  settings: StudioSettings, first: number, stage: DOMRectReadOnly, w: number, h: number) {
  return areaDamage(lensArea(bounds, settings, first, previous), stage, w, h);
}

function areaDamage(area: Area, stage: DOMRectReadOnly, w: number, h: number) {
  const { x, y, width, height } = pixels(area, stage, w, h);
  const endX = x + width, endY = y + height;
  // Map through texture coordinates, including one more texel for linear
  // sampling when the parent and child use different pixel ratios.
  const region = { left: (x - 1) / w, top: (y - 1) / h, right: (endX + 1) / w, bottom: (endY + 1) / h };
  return { x, y: h - endY, width, height, region };
}

// Away from viewport lenses only the changed underlay texels can affect
// the result. Include every lens, even if only a reflection can reach them.
function viewportDamage(region: Region, bounds: ReturnType<typeof createGlassBounds>,
  stage: DOMRectReadOnly, w: number, h: number, firstRow: number, layerRows: number) {
  let left = region.left * w, right = region.right * w;
  let top = region.top * layerRows - firstRow, bottom = region.bottom * layerRows - firstRow;
  const rects = bounds.rects;
  for (let i = 0; i < bounds.count * 4; i += 4) {
    left = Math.min(left, rects[i] * w / stage.width);
    right = Math.max(right, (rects[i] + rects[i + 2]) * w / stage.width);
    top = Math.min(top, rects[i + 1] * h / stage.height);
    bottom = Math.max(bottom, (rects[i + 1] + rects[i + 3]) * h / stage.height);
  }
  const x = Math.max(0, Math.floor(left) - 2);
  const y = Math.max(0, h - Math.ceil(bottom) - 2);
  return { x, y, width: Math.min(w, Math.ceil(right) + 2) - x,
    height: Math.max(0, Math.min(h, h - Math.floor(top) + 2) - y) };
}

// The installed lib.dom predates the stable HTML-in-Canvas API.
type DrawableCanvas = HTMLCanvasElement & {
  content: string;
  moveBefore(node: Node, child: Node | null): void;
  requestPaint(): void;
  updateElementGeometry(element: Element, options: { canvasTransform: DOMMatrix }): void;
};
type DrawableGL = WebGL2RenderingContext & {
  texElementSubImage2D(target: number, level: number, x: number, y: number, source: HTMLElement,
    config: { sx: number; sy: number; swidth: number; sheight: number; width: number; height: number },
  ): void;
};

function checkProgram(gl: WebGL2RenderingContext, program: WebGLProgram) {
  if (gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  const log = gl.getAttachedShaders(program)?.map(shader => gl.getShaderInfoLog(shader)).filter(Boolean).join(" | ");
  throw new Error(log || gl.getProgramInfoLog(program) || "WebGL program failed");
}

function makeProgram(gl: WebGL2RenderingContext, fragment: string, deferCheck = false) {
  const program = gl.createProgram();
  if (!program) throw new Error("WebGL program unavailable");
  try {
    for (const [type, source] of [[gl.VERTEX_SHADER, vertexShader], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type);
      if (!shader) throw new Error("WebGL shader unavailable");
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!deferCheck) checkProgram(gl, program);
    return program;
  } catch (error) {
    gl.deleteProgram(program);
    throw error;
  }
}

// Uniform locations belong to one linked program. Resolve both sets once.
function bindRefraction(gl: WebGL2RenderingContext, program: WebGLProgram) {
  gl.useProgram(program);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const viewport = uniform("uViewport");
  const sourceWindow = uniform("uSource");
  const underlayRows = uniform("uUnderlayRows");
  const rects = uniform("uShells[0]"), radii = uniform("uRadii[0]");
  const faceSizes = uniform("uFaceSizes[0]"), inverses = uniform("uInverses[0]");
  const count = uniform("uCount"), gap = uniform("uGap");
  const strengths = uniform("uStrengths[0]");
  const glow = uniform("uGlow[0]");
  const reflectionWidths = uniform("uReflectionWidths[0]");
  const bases = uniform("uBases[0]"), fills = uniform("uFills[0]");
  const saturations = uniform("uSaturations[0]");
  const selection = uniform("uSelection"), selectionFill = uniform("uSelectionFill");
  const railMask = uniform("uRailMask"), railData = uniform("uRails[0]");
  const rails = new Float32Array(MAX_SHELLS * 16);
  const navigation = uniform("uNavigation"), drag = uniform("uDrag");
  const contact = uniform("uContact"), contactMask = uniform("uContactMask");
  return {
    program, applyMaterial: bindStudioUniforms(gl, program), viewport, sourceWindow, underlayRows,
    compositePage: uniform("uCompositePage"),
    rects, radii, faceSizes, inverses, count, gap, strengths, glow, reflectionWidths, bases, fills,
    saturations, selection, selectionFill, navigation, drag, contact, contactMask,
    applyRails(group: ReturnType<typeof createGlassBounds>) {
      let mask = 0;
      for (const [slot, rail] of group.rails) {
        mask |= 1 << slot;
        rails.set(rail.values, 16 * slot);
      }
      gl.uniform1i(railMask, mask);
      if (mask) gl.uniform4fv(railData, rails);
    },
  };
}

const contextOptions = { alpha: true, depth: false, stencil: false, antialias: false };

// Portal and layout changes can retire several canvases before the next
// garbage collection. Only the owner of a private context can release it.
function releaseContext(gl: WebGL2RenderingContext) {
  if (!gl.isContextLost()) gl.getExtension("WEBGL_lose_context")?.loseContext();
}

type Preview = {
  canvas: DrawableCanvas;
  gl: DrawableGL;
  program: WebGLProgram;
  discard: () => undefined;
};
const waiting: (() => void)[] = [];
function nextPreview() {
  waiting.shift()?.();
  if (waiting.length) requestAnimationFrame(nextPreview);
}

// A row of cards can enter the viewport at once. Start one context per
// frame, before scrolling reaches the row. Leave the original scene alone
// until linking is complete. LINK_STATUS alone is a synchronous GPU wait.
export async function preparePreview(signal: AbortSignal): Promise<Preview | undefined> {
  await new Promise<void>(resolve => {
    if (waiting.push(resolve) === 1) requestAnimationFrame(nextPreview);
  });
  if (signal.aborted) return;
  const canvas = document.createElement("canvas") as DrawableCanvas;
  const gl = canvas.getContext("webgl2", contextOptions) as DrawableGL | null;
  if (!gl) return;
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  const program = makeProgram(gl, fragmentShader(false), true);
  const discard = (): undefined => {
    gl.deleteProgram(program);
    releaseContext(gl);
  };
  try {
    gl.flush();
    const deadline = performance.now() + 2000;
    for (;;) {
      await new Promise(requestAnimationFrame);
      if (signal.aborted || gl.isContextLost()) break;
      if (!parallel || gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) {
        checkProgram(gl, program);
        return { canvas, gl, program, discard };
      }
      if (performance.now() >= deadline) break;
    }
    discard();
  } catch (error) {
    discard();
    throw error;
  }
}

export type GlassRenderer = {
  publish?: ReturnType<typeof scrollRegions>["publish"];
  setPixelRatio: (max: number | "auto") => void;
  update: (settings?: Partial<StudioSettings>, popover?: HTMLElement | null, portalSurface?: HTMLElement | null, layers?: readonly GlassLayer[]) => void;
  dispose: () => void;
};

// At grazing incidence the maximum slope is cot(asin(1 / n)). Include
// the furthest dispersed colour. The tangent projection is at most one
// half-extent, so the orthogonal splay scales the ray by at most hypot(1, s).
function rayReach(settings: StudioSettings) {
  const slope = Math.sqrt(Math.max(0, settings.refFactor ** 2 - 1));
  const dispersion = 1 + 0.02 * Math.abs(settings.refDispersion);
  return Math.abs(settings.refDistance) * 1414.213562 * slope * dispersion * Math.hypot(1, splayFraction(settings.refSplay));
}

/** Only the supplied backdrop and explicit lower foregrounds become native
 * drawables. The final controls and the surrounding page stay in place. */
export function renderGlass(
  host: HTMLElement,
  drawable: HTMLElement,
  overrides: Partial<StudioSettings> | undefined,
  report: (mode: "css" | "webgl") => void,
  scrolling = false,
  maxPixelRatio: number | "auto" = 2,
  prepared?: Preview,
  { onFallback, popover, portalSurface, layers = [], projection, preview }: {
    preview?: { outer: HTMLElement; underlay: boolean; publish?: GlassRenderer["publish"] };
    /** Slotted DOM keeps its light-DOM parent and does not cross closest() boundaries. */
    projection?: {
      scrollHost?: HTMLElement;
      regions?: HTMLElement;
      native?: HTMLElement;
      underlay?: Element;
      page?: PageOrder;
      foregrounds: HTMLElement[];
      plane: (node: HTMLElement) => number;
    };
    layers?: readonly GlassLayer[];
    onFallback?: () => void;
    popover?: HTMLElement | null;
    portalSurface?: HTMLElement | null;
  } = {},
): GlassRenderer | undefined {
  if (!drawable.parentElement) return prepared?.discard();
  const container = drawable.parentElement as HTMLElement & Pick<DrawableCanvas, "moveBefore">;
  const canvas = prepared?.canvas ?? document.createElement("canvas") as DrawableCanvas;
  // Chromium can crash when a drawable canvas contains a second drawable
  // canvas. Rasterize only explicitly decorative child backgrounds in a
  // sibling source. The foreground always stays in place. With a shared
  // target the source is the only canvas the child needs.
  const outer = preview?.outer ?? host.parentElement?.closest<HTMLElement>("[data-glass-viewport]");
  if (outer && (scrolling || !drawable.inert)) return prepared?.discard();
  const nativeForegrounds = layers.length ? Array.from(projection?.foregrounds ?? host.querySelectorAll<HTMLElement>(":scope > [data-glass-slot] > [data-glass-layer]"),
    (node, index) => ({ node, index, dirty: true, area: undefined as Area | undefined,
      slot: node.parentElement as HTMLElement & Pick<DrawableCanvas, "moveBefore"> })) : [];
  let foregrounds = nativeForegrounds;
  const budget = projection?.page ? createViewportBudget() : undefined;
  type Label = {
    shell: HTMLElement; node: HTMLElement; portal?: ReturnType<typeof createPortalInk>;
    index: number; level: number; dirty: boolean;
    x: number; y: number; width: number; height: number;
  };
  let labels: Label[] = [];
  const portalInk = new Map<HTMLElement, ReturnType<typeof createPortalInk>>();
  // A decorative preview has an inert, detached source. Never move
  // interactive foregrounds into one or into a nested drawable.
  if (outer && foregrounds.length) return prepared?.discard();
  if (new Set(layers.map(item => item.id)).size !== layers.length) throw new Error("Glass layer IDs must be unique");
  const target = preview?.underlay ? underlays.get(host) :
    outer && host.parentElement ? underlays.get(host.parentElement) : undefined;
  if (preview?.underlay && !target) return prepared?.discard();
  if (prepared && (target || scrolling)) return prepared.discard();
  const surface = target || projection?.native ? container : canvas;
  const source = outer && !target ? document.createElement("canvas") as DrawableCanvas : canvas;
  source.setAttribute("content", "drawable");
  if (source.content !== "drawable") return prepared?.discard();
  const raster = outer ? source.getContext("2d") as (CanvasRenderingContext2D & {
    drawElementImage(node: HTMLElement, x: number, y: number, w: number, h: number): void;
  }) | null : null;
  if (outer && !raster?.drawElementImage) return prepared?.discard();
  const native = projection?.native;
  const localStack = !!preview?.publish;
  const retain = localStack || (!outer && !scrolling && !native && !prepared && foregrounds.length > 0);
  const regions = projection?.regions ?? (scrolling && drawable.querySelector<HTMLElement>(":scope > [data-glass-regions]:only-child"));
  const first = regions ? regions.children[0] : null;
  const layer = projection?.underlay ?? (first?.hasAttribute("data-glass-underlay") ? first : null);
  const context = target?.gl ?? prepared?.gl ?? canvas.getContext("webgl2", {
    ...contextOptions,
    preserveDrawingBuffer: !!layer || retain,
  }) as DrawableGL | null;
  if (!context) return;
  const gl = context;
  let pixelLimit = maxPixelRatio === "auto" ? undefined : pixelRatioLimit(maxPixelRatio);
  const program = prepared?.program ?? makeProgram(gl, fragmentShader(scrolling, false, !!native));
  const texture = gl.createTexture();
  if (!texture) {
    gl.deleteProgram(program);
    if (!target) releaseContext(gl);
    return;
  }
  const standard = bindRefraction(gl, program);
  let single: ReturnType<typeof bindRefraction> | null | undefined;
  const blur = createStudioBlur(gl);
  let shellBlur: ReturnType<typeof createShellBlur> | undefined;
  let filtered = texture;
  let output: WebGLTexture | null = null, framebuffer: WebGLFramebuffer | null = null;
  const allocateStack = () => createLayerTargets(gl, () => makeProgram(gl, foregroundFragment));
  let stack = layers.length ? allocateStack() : undefined;
  let portalCopy: ReturnType<typeof createPortalCopy> | null | undefined;
  let materials = [...layers.map(item => resolveSettings(item.settings ?? overrides)), resolveSettings(overrides)];
  let settings = materials[0];
  let partitionChanged = false;
  let partition: ReturnType<typeof partitionLayers> | undefined;
  let materialChanged = true;
  configureTexture(gl, texture, scrolling);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const bounds = createGlassBounds(projection?.page ? MAX_PAGE_SHELLS : undefined);
  const maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  const events = new AbortController();
  const { signal } = events;
  let firstPaintTimer = 0, restoreTimer = 0, budgetFrame = 0;
  let strip: ReturnType<typeof scrollRegions> | undefined;
  let ready = false;
  let pending = false;
  let geometryDirty = true;
  let sourceDirty = true;
  let pageHeight = 0;
  let cssWidth = 0, cssHeight = 0, capacity = 0;
  let cache: TextureWindow | undefined;
  let sampled: TextureWindow | undefined;
  // Opt in only for a stable stack of opaque, full-width sections. They
  // remain in normal flow. No child drawable canvas is inserted here.
  const sections = regions ? Array.from(regions.children, element => ({
    node: element as HTMLElement, top: 0, bottom: 0, dirty: true,
  })) : [];
  const sectionByNode = new Map<Element, typeof sections[number]>(sections.map(section => [section.node, section]));
  const deferred = new Set<typeof sections[number]>();
  let warmTimer = 0;
  function deferUpload(section: typeof sections[number]) {
    section.dirty = false;
    deferred.add(section);
    clearTimeout(warmTimer);
    warmTimer = window.setTimeout(warmSection, 100);
  }
  function warmSection() {
    warmTimer = 0;
    const section = deferred.values().next().value;
    if (!section || signal.aborted) return;
    deferred.delete(section);
    section.dirty = true;
    repaint();
    if (deferred.size) warmTimer = window.setTimeout(warmSection, 32);
  }
  if (layer) gl.uniform1i(gl.getUniformLocation(program, "uUnderlay"), 2);
  let child: WebGLTexture | null = null;
  let childInk: Area | undefined;
  // The current native paint can still include CSS lenses outside the ink
  // marker. Refresh the entire foreground after the handoff has painted.
  let foregroundFrame = 0;
  function refreshForeground() {
    if (foregroundFrame || signal.aborted) return;
    foregroundFrame = requestAnimationFrame(() => {
      foregroundFrame = 0;
      if (signal.aborted) return;
      childInk = undefined;
      sections[0].dirty = true;
      repaint();
    });
  }
  const previousRects = target || retain || projection?.page ? new Float32Array(bounds.rects.length) : null;
  let previousCount = 0;
  let pendingRegion: Region | undefined;
  function publish(frame: WebGLTexture | null, region?: Region) {
    if (child !== frame) childInk = undefined;
    child = frame;
    // A full repaint or multiple child frames before presentation must
    // cover every change, including removal of the previous texture.
    pendingRegion = !pendingRegion && region ? region : { left: 0, top: 0, right: 1, bottom: 1 };
    repaint();
  }
  let measureSections = true;
  let shells: HTMLElement[] = [];
  let lit: HTMLElement[] = [];
  let maskedRails = new Set<HTMLElement>();
  let idleChip: HTMLElement | null = null;
  let animationFrame = 0;
  let portalFrame = 0, stripFrame = 0;
  let portalLightTime: number | undefined;

  function repaint() {
    if (pending || signal.aborted) return;
    pending = true;
    source.requestPaint();
    // Schedule both paint events together. Waiting until publish() can
    // make the viewport present only every second animation frame.
    target?.repaint();
  }

  function invalidate() {
    geometryDirty = true;
    repaint();
  }

  const pointer = watchPointerLight(bounds.active, bounds.rects, repaint, signal);
  const scrollHost = projection?.scrollHost;
  function sizePage() {
    if (scrollHost) {
      const css = scrollHost.clientHeight + "px";
      if (canvas.style.height !== css) canvas.style.height = css;
    }
    const height = Math.max(drawable.offsetHeight, scrollHost?.clientHeight ?? 0);
    if (pageHeight === height) return;
    pageHeight = height;
    container.style.height = pageHeight + "px";
    sourceDirty = true;
  }
  function layoutBar() {
    if (!strip || !projection?.page) return;
    const reach = Math.max(settings.reflectionReach, rayReach(settings) + 2 * settings.blurRadius);
    strip.layout(projection.page, Math.ceil(reach + 8));
  }
  const resize = new ResizeObserver(() => {
    layoutBar();
    if (scrolling) sizePage();
    if (sections.length) measureSections = true;
    if (outer) sizeSource();
    invalidate();
  });
  function sizeSource() {
    source.style.width = container.clientWidth + "px";
    source.style.height = container.clientHeight + "px";
  }
  function isForeground(node: Node) {
    if (projection && node instanceof HTMLElement && host.contains(node)) return projection.plane(node) >= 0;
    return !container.contains(node) || foregrounds.some(item => item.node.contains(node));
  }
  function collect() {
    const selector = '[data-glass-backdrop="true"], .glass-shell, .glass-segmented-drag-surface';
    const next = projection?.page ? Array.from(projection.page.levels.keys()) : Array.from(host.querySelectorAll<HTMLElement>(selector)).filter(shell =>
      isForeground(shell) && shell !== popover && !shell.hasAttribute("data-glass-css") &&
      shell.closest("[data-glass-renderer]") === host);
    // A pressed selection shares the navigation pass. Its transparent
    // resting pose does not take a persistent slot in the page budget.
    const page = projection?.page;
    if (page && next.length < MAX_PAGE_SHELLS) {
      const nav = next.find(node => node.classList.contains("glass-segmented-surface"));
      if (nav && next.filter(n => page.levels.get(n) === page.levels.get(nav)).length < MAX_SHELLS) {
        const chip = nav.querySelector<HTMLElement>(":scope > .glass-surface__overlay .glass-segmented-drag-surface:not([data-glass-css])");
        if (chip) next.splice(next.indexOf(nav) + 1, 0, chip);
      }
    }
    if (projection && !projection.page) next.sort((a, b) => projection.plane(a) - projection.plane(b));
    // The external foreground panel is above ordinary controls but under
    // modal dialogs and native popovers in the browser's top layer.
    if (portalSurface?.isConnected && portalSurface.matches(selector) &&
        !portalSurface.hasAttribute("data-glass-css") && !next.includes(portalSurface)) {
      const topLayer = next.findIndex(shell => shell.closest("dialog:modal, :popover-open"));
      next.splice(topLayer < 0 ? next.length : topLayer, 0, portalSurface);
    }
    // Top-layer content paints above the drawable even if a library mounts
    // its portal below it in the DOM. Only measure the explicitly supplied shell.
    if (popover?.matches(":popover-open.glass-shell:not([data-glass-css])") && !next.includes(popover)) {
      next.push(popover);
    }
    for (const shell of shells) if (!next.includes(shell)) resize.unobserve(shell);
    for (const shell of next) if (!shells.includes(shell)) resize.observe(shell);
    shells = next;
  }
  const changes = new MutationObserver(mutations => {
    // Radix positions a slider thumb through its wrapper. A preview assigns
    // planes to lenses only, but moving an ancestor also moves the lens.
    const controls = mutations.filter(m => m.target === popover || m.target === portalSurface ||
      isForeground(m.target) || (preview && shells.some(shell => m.target.contains(shell))));
    if (!controls.length) return;
    // The front portal moves as live DOM. Native drawable paint can reach
    // the compositor one frame later. Draw its new pose before composition,
    // but keep the native request for any newly painted backdrop or labels.
    const front = projection?.page?.portals.at(-1);
    if (front && !portalFrame && controls.some(m => m.attributeName === "style" && m.target.contains(front))) {
      portalFrame = requestAnimationFrame(() => {
        portalFrame = 0;
        if (geometryDirty && ready) draw();
      });
    }
    if (stack && controls.some(m => m.attributeName === "data-glass-layer" || m.type === "childList")) partitionChanged = true;
    if (controls.some(m => m.type === "childList" || m.attributeName === "class" ||
      m.attributeName === "data-glass-css" || m.attributeName === "data-glass-backdrop")) collect();
    invalidate();
  });

  let portalMotion: AbortController | undefined;
  // A portal can change without replacing the canvas that presents the page.
  // Recollect after disconnecting so no queued control changes are lost.
  function observeControls() {
    changes.disconnect();
    changes.observe(host, {
      subtree: true, childList: true, attributes: true,
      attributeFilter: ["style", "class", "hidden", "data-state", "data-glass-mode", "data-glass-pointer",
        "data-glass-backdrop", "data-glass-css", "data-glass-layer", "data-glass-reflection-width", "data-pg-lifted", "data-pg-preview"],
    });
    for (const portal of [portalSurface, popover]) {
      if (portal) changes.observe(portal, { attributes: true, attributeFilter: ["style", "class", "data-glass-css", "data-glass-mode"] });
    }
    const page = projection?.page;
    if (page) {
      // Upper passes read an aligned framebuffer. The base pass still
      // needs the native scrolling texture and its circular row mapping.
      if (page.passes >= 3 && !layer && single === undefined) {
        try { single = bindRefraction(gl, makeProgram(gl, fragmentShader(false, true))); }
        catch { single = null; }
        gl.useProgram(program);
      }
      // Compile on portal discovery, before the first move. If the optional
      // copy program is unavailable the normal full-frame draw still works.
      if (page.portals.length && !layer && portalCopy === undefined) {
        try { portalCopy = createPortalCopy(gl, fragment => makeProgram(gl, fragment)); }
        catch { portalCopy = null; }
      }
      // Keep the same native slot for bars coming and going, but never
      // upload or blend an empty viewport-sized foreground for a portal.
      const regionHost = native || regions;
      if (page.passes === page.portals.length ||
          (page.passes === 1 && regionHost && !regionHost.hasAttribute("data-glass-portals"))) foregrounds = [];
      else if (foregrounds !== nativeForegrounds) {
        foregrounds = nativeForegrounds;
        for (const item of foregrounds) item.dirty = true;
      }
      portalMotion?.abort();
      const motion = portalMotion = new AbortController();
      // Keep a fixed shell's live slot through native menu toggles. Moving
      // the controls into a new drawable on open drops a frame of text.
      const front = page.portals.at(-1);
      const projected = page.portals.filter(shell => shell !== front ||
        (shell.classList.contains("glass-shell") && !shell.hasAttribute("popover")));
      for (const [shell, ink] of portalInk) {
        if (projected.includes(shell)) continue;
        ink.dispose();
        portalInk.delete(shell);
      }
      labels = [];
      const add = (shell: HTMLElement, node: HTMLElement) => {
        const item: Label = { shell, node, level: page.levels.get(shell)!, dirty: true,
          index: nativeForegrounds.length + labels.length, x: 0, y: 0, width: 0, height: 0 };
        labels.push(item);
        return item;
      };
      for (const [shell, label] of page.labels) add(shell, label);
      for (const shell of page.portals) {
        for (let mount: HTMLElement | null = shell; mount && mount !== document.body; mount = mount.parentElement) {
          changes.observe(mount, { attributes: true, attributeFilter: ["style", "class", "hidden", "data-glass-mode"] });
          // Promotion can happen during transitionrun, before this mount
          // has its own listener. Follow the already running transition too.
          if (mount.getAnimations().some(a => a.playState === "running")) trackMotion(mount);
          if (mount.parentElement === document.body) {
            mount.addEventListener("transitionrun", followAnimation, { signal: motion.signal });
            mount.addEventListener("animationstart", followAnimation, { signal: motion.signal });
          }
        }
        if (!projected.includes(shell)) continue;
        let ink = portalInk.get(shell);
        if (!ink) {
          ink = createPortalInk(shell, () => {
            // A front panel paints directly. Only a covering lens needs
            // a new upload and a WebGL frame when its controls change.
            const item = labels.find(label => label.shell === shell);
            if (!item) return;
            item.dirty = true;
            invalidate();
          }, fallback);
          portalInk.set(shell, ink);
        }
        if (shell !== front) add(shell, ink.canvas).portal = ink;
      }
      stack?.prune(new Set([...foregrounds, ...labels].map(item => item.node)));
      partitionChanged = true;
    }
    collect();
    geometryDirty = true;
  }

  // Transitioning transforms change position between style mutations.
  // Measure through the final frame and stop as soon as movement settles.
  const moving = new Set<HTMLElement>();
  function followAnimation(event: Event) {
    const target = event.target;
    // The animated element can be the native control around a lens.
    // Only the lens itself is assigned a plane in a page preview.
    if (!(target instanceof HTMLElement)) return;
    // Rail color and elastic return can outlast their sibling thumb's motion.
    const owner = target.matches(".pg-slider-track, .pg-switch-track") ? target.parentElement : target;
    if (!shells.some(shell => owner?.contains(shell) || shell.contains(target))) return;
    trackMotion(target);
  }
  function trackMotion(target: HTMLElement) {
    moving.add(target);
    if (!animationFrame) animationFrame = requestAnimationFrame(tick);
  }
  function tick() {
    for (const node of moving) {
      if (!node.isConnected || !node.getAnimations().some(a => a.playState === "running")) moving.delete(node);
    }
    invalidate();
    animationFrame = moving.size ? requestAnimationFrame(tick) : 0;
  }

  // Switch off CSS paint only after the matching lens has been drawn.
  function activate(next: HTMLElement[]) {
    // Keep the original rail outside the moving lens. On context loss,
    // budget overflow or teardown the entire DOM track is visible again.
    if (maskedRails.size || bounds.rails.size) {
      const nextRails = new Set<HTMLElement>();
      for (const [slot, { track, gap }] of bounds.rails) {
        if (!next[slot]) continue;
        if (track.style.getPropertyValue("--pg-rail-gap") !== gap) track.style.setProperty("--pg-rail-gap", gap);
        nextRails.add(track);
      }
      for (const track of maskedRails) if (!nextRails.has(track)) track.style.removeProperty("--pg-rail-gap");
      maskedRails = nextRails;
    }
    // The transparent pressed chip has no ray at rest. Keep its CSS paint
    // asleep alongside its parent without taking a slot in the lens array.
    const nav = next[bounds.navigationIndex];
    const idle = nav && bounds.dragIndex < 0 && next.length < bounds.radii.length
      ? nav.querySelector<HTMLElement>(":scope > .glass-surface__overlay .glass-segmented-drag-surface:not([data-glass-css])")
      : null;
    if (idleChip === idle && next.length === lit.length && next.every((shell, i) => shell === lit[i])) return;
    if (idleChip && idleChip !== idle && !next.includes(idleChip)) setGlassOptics(idleChip);
    if (idle) setGlassOptics(idle, "idle");
    idleChip = idle;
    for (const shell of lit) {
      if (shell === idle || next.includes(shell)) continue;
      bindGlassOffset(shell);
      setGlassOptics(shell);
    }
    for (const shell of next) {
      // The initial upload can contain CSS glass outside the marked labels.
      // Clear that paint once when the shader takes over, even if the next
      // foreground upload happens after the shell has moved.
      if (!lit.includes(shell)) {
        for (const item of foregrounds) if (item.node.contains(shell)) item.area = undefined;
      }
      bindGlassOffset(shell, repaint);
      setGlassOptics(shell, "lit");
    }
    lit = next.slice();
    target?.refreshForeground();
  }

  function dispose(reason: StopReason = "teardown") {
    if (signal.aborted) return;
    // A shared underlay also receives this abort during a normal page unmount.
    events.abort(reason);
    cancelAnimationFrame(animationFrame);
    cancelAnimationFrame(portalFrame);
    cancelAnimationFrame(stripFrame);
    cancelAnimationFrame(budgetFrame);
    cancelAnimationFrame(foregroundFrame);
    clearTimeout(firstPaintTimer);
    clearTimeout(warmTimer);
    clearTimeout(restoreTimer);
    portalMotion?.abort();
    changes.disconnect();
    for (const ink of portalInk.values()) ink.dispose();
    portalInk.clear();
    labels = [];
    resize.disconnect();
    strip?.dispose();
    preview?.publish?.();
    if (layer) underlays.delete(layer);
    if (output) {
      target?.publish(null);
      gl.deleteTexture(output);
    }
    if (framebuffer) gl.deleteFramebuffer(framebuffer);
    for (const section of sections) section.node.removeAttribute("drawable");
    activate([]);
    shells = [];
    moving.clear();
    for (const { node, slot } of nativeForegrounds) {
      if (node.parentNode === source) {
        if (slot.isConnected && source.isConnected) slot.moveBefore(node, null);
        else slot.append(node);
      }
      node.removeAttribute("drawable");
    }
    if (drawable.parentNode === source) {
      const before = canvas.parentNode === container ? canvas : null;
      // A preview can be removed independently of its sibling source.
      if (container.isConnected && source.isConnected) container.moveBefore(drawable, before);
      else container.insertBefore(drawable, before);
    }
    drawable.removeAttribute("drawable");
    canvas.remove();
    if (source !== canvas) source.remove();
    if (scrolling) container.style.removeProperty("height");
    blur.dispose();
    if (single) gl.deleteProgram(single.program);
    portalCopy?.dispose();
    stack?.dispose();
    shellBlur?.dispose();
    gl.deleteTexture(texture);
    gl.deleteProgram(program);
    if (!target) releaseContext(gl);
  }

  function restoreCss(reason: StopReason) {
    dispose(reason);
    report("css");
    if (reason === "failure" || projection) onFallback?.();
  }

  function fallback(error: unknown) {
    restoreCss("failure");
    console.warn("Using CSS glass", error);
  }

  // Move the browser's hit-test surface with the texture window. Updating
  // during scroll also gives section links their correct bounds before rAF.
  let offset = 0, drawnOffset = 0;
  function syncScroll(force = false, canvasTop = canvas.getBoundingClientRect().top) {
    const y = canvasTop - container.getBoundingClientRect().top;
    if (!force && offset === y && !measureSections) return;
    offset = y;
    canvas.updateElementGeometry(drawable, { canvasTransform: new DOMMatrix().translate(0, -offset) });
    let top = 0;
    for (const section of sections) {
      if (measureSections) {
        const bottom = top + section.node.getBoundingClientRect().height;
        if (section.top !== top || section.bottom !== bottom) section.dirty = true;
        section.top = top;
        section.bottom = bottom;
        top = bottom;
      }
      canvas.updateElementGeometry(section.node, { canvasTransform: new DOMMatrix().translate(0, section.top - offset) });
    }
    for (const { node } of nativeForegrounds) canvas.updateElementGeometry(node, { canvasTransform: new DOMMatrix() });
    measureSections = false;
  }
  function scroll() {
    try {
      syncScroll();
      repaint();
    } catch (error) {
      fallback(error);
    }
  }

  // Chrome can report both a changed section and its parent. Receiving
  // only the parent, or an unknown element, invalidates the whole cache.
  function recordDamage(changed?: Element[]) {
    if (labels.length) {
      for (const item of labels) item.dirty ||= !changed || changed.includes(item.node);
      changed = changed?.filter(element => !labels.some(({ node }) => node === element));
    }
    if (nativeForegrounds.length) {
      // A slider animation changes the overprint, not the backdrop or its
      // cached Gaussian. Chrome can also report all drawables together.
      for (const item of foregrounds) item.dirty ||= !changed || changed.includes(item.node);
      changed = changed?.filter(element => !nativeForegrounds.some(({ node }) => node === element));
    }
    if (!changed) {
      sourceDirty = true;
      return;
    }
    if (!changed.length) return;
    let partial = false;
    for (const node of changed) {
      if (node === drawable) continue;
      const section = sectionByNode.get(node);
      if (!section) {
        sourceDirty = true;
        return;
      }
      partial = true;
      // Several independent previews can finish in consecutive frames.
      // Coalesce their offscreen changes instead of re-uploading the entire
      // section for every shader, image and caption that becomes ready.
      if (layer && section.top >= offset + cssHeight && !section.dirty) {
        deferUpload(section);
      } else section.dirty = true;
    }
    if (!partial) sourceDirty = true;
  }

  // Probe the next frame once per submitted draw. This callback never
  // draws, samples idle gaps or schedules a continuous animation loop.
  function measureFrame(start: number) {
    if (!budget || budgetFrame) return;
    budgetFrame = requestAnimationFrame(() => {
      budgetFrame = 0;
      if (signal.aborted || pixelLimit !== undefined) return;
      budget.sample(start, performance.now() - start);
      clearTimeout(restoreTimer);
      if (budget.reduced) restoreTimer = window.setTimeout(() => {
        budget.reset();
        invalidate();
      }, 450);
    });
  }

  function paint(event: Event) {
    pending = false;
    draw(event);
  }

  // Only a native paint can supply new drawable pixels. A scroll can read
  // already painted section canvases. Portal motion reuses a complete stack.
  function draw(event?: Event) {
    if (signal.aborted) return;
    try {
      if (event) {
        if (!native || foregrounds.length) recordDamage((event as Event & { changedElements?: Element[] }).changedElements);
      } else if (!cache || !partition || partitionChanged || materialChanged || sourceDirty || sections.length) return;
      const width = surface.clientWidth, height = surface.clientHeight;
      if (!width || !height) return;
      const page = projection?.page;
      const auto = page && budget && pixelLimit === undefined;
      const started = auto ? performance.now() : 0;
      const dpr = auto
        ? budget.ratio(width, height, window.devicePixelRatio, page.passes)
        : Math.min(window.devicePixelRatio, pixelLimit ?? stackPixelRatio(width, height));
      const w = Math.round(width * dpr), h = Math.round(height * dpr);
      const scale = h / height;
      const pageRows = Math.max(h, Math.ceil(pageHeight * scale));
      const padding = scrolling ? Math.round(Math.min(192, height / 4) * scale) : 0;
      const wideBlur = settings.blurRadius > 1;
      const rows = textureCapacity(w, h, padding, !!sections.length, pageRows, maxSize);
      const resized = canvas.width !== w || canvas.height !== h || capacity !== rows ||
        width !== cssWidth || height !== cssHeight;
      if (!event && resized) return;
      // A wrapped layer can paint into a sibling source at the viewport
      // origin. Measure its controls against their visible host instead.
      const stage = (outer && !host.contains(surface) ? host : surface).getBoundingClientRect();
      // A shared context can still have the other stage's bindings.
      if (target || layer) {
        gl.useProgram(program);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.viewport(0, 0, w, h);
      }
      if (resized) {
        if (w > maxSize || h > maxSize) throw new Error("Stage exceeds texture limit");
        cssWidth = width;
        cssHeight = height;
        capacity = rows;
        canvas.width = w;
        canvas.height = h;
        if (target) {
          output ??= gl.createTexture();
          framebuffer ??= gl.createFramebuffer();
          if (!output || !framebuffer) throw new Error("Underlay target unavailable");
          configureTexture(gl, output);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
          gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, output, 0);
          const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          if (!complete) throw new Error("Underlay target incomplete");
          gl.bindTexture(gl.TEXTURE_2D, texture);
        }
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        if (raster && source !== canvas) {
          source.width = w;
          source.height = h;
        }
        if (!scrolling) {
          source.updateElementGeometry(drawable, { canvasTransform: new DOMMatrix() });
          // The browser hit-tests the most recently positioned drawable first.
          for (const { node } of nativeForegrounds) source.updateElementGeometry(node, { canvasTransform: new DOMMatrix() });
        }
        sourceDirty = true;
      }
      if (scrolling) syncScroll(resized, stage.top);
      if (!event && offset !== drawnOffset) return;
      // The child's content is its own native drawable. Only the outer
      // lettering goes through the child lens. Restore hit order on scroll.
      for (const item of labels) {
        const rect = item.shell.getBoundingClientRect();
        const x = rect.left - stage.left, y = rect.top - stage.top;
        if (resized || offset !== drawnOffset || x !== item.x || y !== item.y ||
            rect.width !== item.width || rect.height !== item.height) {
          if (!item.portal) canvas.updateElementGeometry(item.node, { canvasTransform: new DOMMatrix().translate(x, y) });
          item.dirty ||= item.width !== rect.width || item.height !== rect.height;
          item.x = x;
          item.y = y;
          item.width = rect.width;
          item.height = rect.height;
        }
      }
      // A compositor-driven transform can repaint a native foreground
      // without a style mutation or resize. Match that same paint sample.
      const foregroundDirty = foregrounds.some(item => item.dirty) || labels.some(item => item.dirty);
      if (!event && foregroundDirty) return;
      const shifted = bounds.measure(shells, stage, geometryDirty || resized || foregroundDirty, page?.portals);
      const oldX = pointer.x, oldY = pointer.y, oldMask = pointer.mask;
      // Sample the press animation once for the frame. The following
      // native paint can still schedule its next tick or supply new ink.
      if (!event) portalLightTime = performance.now();
      const lightChanged = pointer.sample(stage, portalLightTime);
      if (event) portalLightTime = undefined;
      geometryDirty = false;
      // On first paint the page cache extends several screens below the
      // hero. Fill those rows after the images and previews have settled.
      if (sourceDirty && layer && !offset) {
        for (const section of sections) {
          if (section.top >= height && section.top * scale < rows) deferUpload(section);
        }
      }
      // Release a pending section before its first visible row. Fall back
      // to immediate uploads if a lens can sample beyond the lower edge.
      if (deferred.size) {
        const needed = Math.round(offset * scale) + h;
        const topOnly = bounds.bottomStart === stage.height &&
          bounds.topEnd + rayReach(settings) + (2 * settings.blurRadius + 8) / scale < stage.height;
        for (const section of deferred) {
          if (topOnly && Math.round(section.top * scale) >= needed) continue;
          section.dirty = true;
          deferred.delete(section);
        }
        if (!deferred.size) clearTimeout(warmTimer);
      }
      const damaged = sections.some(section => section.dirty);
      const layerChanged = !!pendingRegion;
      if (!partitionChanged && !foregroundDirty && !sourceDirty && !damaged && !layerChanged &&
          offset === drawnOffset && !shifted && !materialChanged && !lightChanged) return;

      // Scrolling moves the UV origin. Only real content changes discard
      // cached rows. Reversals, overlaps and large jumps share the same path.
      // A fractional scroll stop must not blend two rows of text. Hit
      // testing above still follows the exact CSS scroll position.
      const firstRow = Math.round(offset * scale);
      // On the way back up, stop prefetching at a section boundary when
      // possible. Avoid uploading the entire hero and the grid in one frame
      // while keeping at least a quarter viewport of scroll headroom.
      let sectionStart = 0;
      if (!sourceDirty && cache && firstRow < cache.top && firstRow + h > cache.top) {
        for (const section of sections) {
          const row = Math.round(section.top * scale);
          if (row > firstRow - h / 4) break;
          sectionStart = row;
        }
      }
      const plan = textureWindow(sourceDirty ? undefined : cache, firstRow, h, rows,
        pageRows, wideBlur || !!sections.length, sectionStart);
      cache = plan.window;
      let uploaded = false;
      let stripY: number | undefined;
      let firstUpload = Infinity;
      let inkRegion: Region | undefined;
      if (sections.length && (damaged || plan.bands.length)) {
        const entire = damaged ? textureBands(cache.head, rows) : [];
        for (const section of sections) {
          if (deferred.has(section)) continue;
          const first = Math.round(section.top * scale) - cache.top;
          const end = Math.round(section.bottom * scale) - cache.top;
          // With the first section's artwork in a separate GPU texture, a
          // button spring only changes its transparent foreground. A moved
          // cache window still needs complete rows, including transparent ones.
          let crop;
          if (section.node === layer && child && (section.dirty || plan.bands.length)) {
            const size = section.node.getBoundingClientRect();
            const area = inkArea(section.node as HTMLElement, size);
            if (area && childInk && size.width && size.height && end > first &&
                !resized && !sourceDirty && !plan.bands.length && !offset && !drawnOffset) {
              crop = pixels(union(childInk, area), size, w, end - first);
              inkRegion = { left: crop.x / w, right: (crop.x + crop.width) / w,
                top: crop.y / (end - first), bottom: (crop.y + crop.height) / (end - first) };
            }
            childInk = area;
          }
          for (const band of section.dirty ? entire : plan.bands) {
            const start = Math.max(first + (crop?.y ?? 0), band.start);
            const count = Math.min(crop ? first + crop.y + crop.height : end, band.start + band.rows) - start;
            if (count <= 0 || crop?.width === 0) continue;
            if (!crop) inkRegion = undefined;
            gl.texElementSubImage2D(gl.TEXTURE_2D, 0, crop?.x ?? 0, band.y + start - band.start, section.node, {
              sx: (crop?.x ?? 0) * width / w, sy: (start - first) / scale, swidth: (crop?.width ?? w) * width / w, sheight: count / scale,
              width: crop?.width ?? w, height: count,
            });
            uploaded = true;
            firstUpload = Math.min(firstUpload, cache.top + start);
          }
          section.dirty = false;
        }
      } else if (strip && plan.bands.length) {
        // The sticky layers already follow any pull beyond the document top.
        stripY = Math.max(0, window.scrollY);
        if (!strip.upload(gl, w, h, stripY)) return;
        uploaded = true;
      } else if (raster && plan.bands.length) {
        raster.clearRect(0, 0, w, h);
        raster.drawElementImage(drawable, 0, 0, w, h);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
        uploaded = true;
      } else {
        for (const band of plan.bands) {
          gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, band.y, drawable, {
            sx: 0, sy: (cache.top + band.start) / scale, swidth: width, sheight: band.rows / scale,
            width: w, height: band.rows,
          });
          uploaded = true;
        }
      }
      if (resized && gl.getError() !== gl.NO_ERROR) throw new Error("Drawable upload failed");
      const view = wideBlur ? blurWindow(cache, sampled, firstRow, h, padding) : cache;
      const moved = wideBlur && (sampled?.top !== view.top || sampled.head !== view.head || sampled.rows !== view.rows);
      sampled = view;
      const layerRows = child ? Math.round(sections[0].bottom * scale) : 0;
      if (layer) {
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, child ?? texture);
        gl.activeTexture(gl.TEXTURE0);
      }
      if (materialChanged || uploaded || moved || layerChanged ||
          (scrolling && wideBlur && (shifted || (layer && offset !== drawnOffset)))) {
        // A changed section below the bar's sampling range doesn't affect
        // the cached blur until a later scroll or a longer ray reaches it.
        const invalidRow = Math.min(firstUpload, pendingRegion ? pendingRegion.top * layerRows : Infinity);
        if (invalidRow < Infinity) blur.invalidateFrom(invalidRow - view.top);
        let filterRows = view.rows;
        if (scrolling && wideBlur && bounds.bottomStart === stage.height) {
          // The final bend starts inside a measured shell. At grazing incidence
          // its maximum slope is cot(asin(1 / n)). Include the furthest color
          // ray. At rest only require the rows the navigation samples now.
          // The next scroll extends coverage across the padded window.
          const reach = rayReach(settings);
          // A single screen-aligned lens bends inward. On its top edge
          // a hit at depth d travels at most reach * (1 - d/thickness)
          // (the bend is convex in sin(theta), itself a squared falloff).
          // On an arc, project from the corner centre along the same normal.
          // Include the whole rectangle for flat or horizontal rays.
          let bottom = bounds.topEnd + reach;
          if (bounds.count === 1 && !bounds.faceSizes[0] && settings.refSplay === 0 &&
              settings.refDistance >= 0 && Math.abs(settings.refDispersion) < 50) {
            bottom = Math.max(bounds.topEnd, bounds.rects[1] + Math.max(settings.refThickness, reach));
          }
          const slack = layerChanged && offset === drawnOffset ? firstRow - view.top : view.rows - h;
          filterRows = Math.min(view.rows, slack + Math.ceil((bottom + 2) * h / stage.height));
        }
        filtered = blur.prepare(texture, w, view.rows, settings.blurRadius, moved || (uploaded && !sections.length),
          view.head, filterRows, layerRows, view.top);
        gl.useProgram(program);
        gl.viewport(0, 0, w, h);
        if (materialChanged && !stack) standard.applyMaterial(settings);
      }
      // A single-stage scene retains the original direct path. Additional
      // stages consume the preceding completed frame, including its shadows,
      // rims, pressed state, sharp lettering and optional final blur.
      // Reuse slot assignments and constant material arrays during the
      // idle wave. No DOM lookup or allocation per moving pane is needed.
      if (stack && (!partition || materialChanged || partitionChanged || (shifted && !bounds.offsetOnly))) {
        const next = partitionLayers(bounds, layers, popover, projection?.plane);
        partitionChanged ||= !partition || next.some((pass, i) => {
          const prior = partition?.[i];
          return !prior || prior.slots.length !== pass.slots.length || pass.slots.some((slot, j) =>
            prior.slots[j] !== slot || prior.bounds.active[j] !== pass.bounds.active[j]);
        });
        partition = next;
      } else if (partition && bounds.offsetOnly) {
        for (const pass of partition) {
          for (let j = 0; j < pass.slots.length; j++) {
            pass.bounds.rects[4 * j + 1] = bounds.rects[4 * pass.slots[j] + 1];
          }
        }
      }
      const passes = partition ?? [{ bounds, slots: [] }];
      let input = texture;
      // A vacant top layer is a copy. Present the last real lens and its
      // foreground directly until a popover needs to sample that result.
      let last = passes.length - 1;
      if (last && (page || (retain && last > 1)) && !passes[last].bounds.count) last--;
      // Both alternating targets contain the unchanged base outside the
      // upper lenses. Refresh every upper footprint so a previous pass can
      // never leak into the next frame, even when only the front pane moves.
      const canClip = !resized && (!uploaded || !!inkRegion) && !materialChanged && !settings.shellBlur;
      const clipStack = stack && (target || localStack) && !partitionChanged && layers.every(item => !item.settings);
      let first = lightChanged ? 0 : bounds.firstChanged;
      if (clipStack) {
        for (let i = 1; i < passes.length; i++) first = Math.min(first, ...passes[i].slots);
      }
      const changed = bounds.changedMask | (lightChanged ? oldMask | pointer.mask : 0);
      const clip = canClip && (target || localStack) && (!stack || clipStack) &&
        previousCount === bounds.count && bounds.count > 0;
      const split = clip && clipStack && ready && !uploaded && !foregrounds.length && !labels.length
        ? previewDamage(bounds, previousRects!, passes, last, changed, settings, rayReach(settings),
          Math.max(stage.width / w, stage.height / h))
        : undefined;
      const local = split ? areaDamage(split.total, stage, w, h)
        : clip ? lensDamage(bounds, previousRects!, settings, first, stage, w, h) : null;
      const separate = split && areaDamage(split.separate, stage, w, h);
      const region = inkRegion ? union(pendingRegion, inkRegion) : pendingRegion;
      let sharedDamage: { x: number; y: number; width: number; height: number } | null =
        split && separate && split.resume > 1 ? separate : local;
      const compositePage = !!page?.portals.length;
      if (strip && !compositePage && bounds.count) {
        gl.clear(gl.COLOR_BUFFER_BIT);
        sharedDamage = lensDamage(bounds, bounds.rects, settings, 0, stage, w, h);
      }
      if (canClip && (!stack || (page?.passes === 1 && !foregrounds.length)) && layer && !shifted && !moved && !sourceDirty && offset === drawnOffset) {
        if (region && child) sharedDamage = viewportDamage(region, bounds, stage, w, h, firstRow, layerRows);
        else if (!region && lightChanged && bounds.count) sharedDamage = lensDamage(bounds, bounds.rects, settings, 0, stage, w, h);
      }
      stack?.resize(w, h);
      // Only the last two intermediate images survive ping-pong rendering.
      // Resume there when the change is confined to a foreground panel.
      let start = 0;
      const stablePage = page && !layerChanged && !partitionChanged && !materialChanged && !resized && !uploaded &&
        !moved && !foregrounds.some(item => item.dirty) && offset === drawnOffset;
      if (stablePage && last) {
        while (start < last && !passes[start].slots.some(slot => changed & (1 << slot)) &&
            !labels.some(item => item.level === start && item.dirty)) start++;
        if (start < last - 1) start = 0;
        if (start) input = stack!.target(start - 1).texture;
      }
      // A moving front portal can read the unchanged input of its final
      // pass. Restoring that input erases the old pose, so only the new
      // face and its shadow need refraction. Scrolls skip the copy entirely.
      const front = page?.portals.at(-1);
      const slot = bounds.count - 1;
      let portalDamage = null;
      if (front && portalCopy && stablePage && ready && previousRects && previousCount === bounds.count &&
          (last || stage.height === height) &&
          !foregroundDirty && !sourceDirty && !layerChanged && start === last &&
          !materials[last].shellBlur && passes[last].bounds.count === 1 &&
          bounds.active[slot] === front && bounds.changedMask === (1 << slot)) {
        const i = slot * 4;
        const rects = bounds.rects;
        if ((rects[i] !== previousRects[i] || rects[i + 1] !== previousRects[i + 1]) &&
            rects[i + 2] === previousRects[i + 2] && rects[i + 3] === previousRects[i + 3]) {
          const box = lensDamage(bounds, rects, materials[last], slot, stage, w, h);
          if (box.width < w || box.height < h) portalDamage = box;
        }
      }
      // Only reuse intermediate pixels when each pass has its own target.
      // Deeper stacks overwrite the first target on their third pass.
      let partial = !split && retain && canClip && !partitionChanged && last <= 2 &&
        !materials.some(item => item.shellBlur) && previousCount === bounds.count;
      // On a steady scroll, pass i writes into this frame's i-2 target.
      // Outside the combined footprints of i-1 and i, those pixels already
      // match i. Both initial targets and the display still need full draws.
      const scrollLayers = page && last >= 2 && start === 0 && offset !== drawnOffset &&
        !layer && ready && !resized && !shifted && !partitionChanged && !materialChanged &&
        !sourceDirty && !materials.some(item => item.shellBlur);
      let priorPaint: Area | undefined;
      let area: Area | undefined;
      for (let index = start; index <= last; index++) {
        if (split && index > 0 && index < split.resume) continue;
        if (split && index === split.resume) input = stack!.target(index - 1).texture;
        const { bounds: group, slots } = passes[index];
        const material = materials[index];
        const intermediate = index < last ? stack!.target(index) : null;
        const stableInput = (partial && !area) || (start > 0 && index === start);
        const destination = intermediate?.framebuffer ?? framebuffer;
        const foreground = index < layers.length ? foregrounds.find(({ node }) => node.dataset.glassLayer === layers[index].id) : undefined;
        let ink: Area | undefined;
        if (foreground?.dirty || (foreground && resized)) {
          const current = inkArea(foreground.node, stage);
          if (current && foreground.area) ink = union(foreground.area, current);
          foreground.area = current;
        }
        const reach = index ? rayReach(material) : 0;
        let damage = sharedDamage;
        if (scrollLayers && index && intermediate) {
          // An unbounded foreground can change the entire pass. Keep both
          // this write and the next one full-sized in that case.
          let paint: Area | undefined;
          if (!foreground && group.count) {
            paint = lensArea(group, material);
            for (const item of labels) {
              if (item.level !== index) continue;
              paint = union(paint, { left: item.x, top: item.y,
                right: item.x + item.width, bottom: item.y + item.height });
            }
            if (priorPaint) {
              const rect = pixels(union(priorPaint, paint), stage, w, h);
              damage = { ...rect, y: h - rect.y - rect.height };
            }
          }
          priorPaint = paint;
        }
        if (partial) {
          area = layerDamage(area, group, slots, previousRects!, bounds.changedMask, material, reach);
          if (lightChanged) {
            const addLight = (mask: number, x: number, y: number) => {
              if (slots.some(slot => mask & (1 << slot))) area = union(area, {
                left: x - CONTACT_REACH, top: y - CONTACT_REACH, right: x + CONTACT_REACH, bottom: y + CONTACT_REACH,
              });
            };
            addLight(oldMask, oldX, oldY);
            addLight(pointer.mask, pointer.x, pointer.y);
          }
          if (ink) area = union(area, ink);
          else if (foreground?.dirty) partial = false;
          if (partial && area) {
            const rect = pixels(area, stage, w, h);
            damage = { ...rect, y: h - rect.y - rect.height };
          } else if (partial && intermediate) {
            input = intermediate.texture;
            continue;
          }
        }
        const shader = scrollLayers && index && single && group.count === 1 ? single : standard;
        // A resumed final pass still owns the previous Gaussian targets.
        const patch = index > 1 && index === last && split?.resume === index ? separate : undefined;
        const soft = index ? stack!.filter(input, group, material.blurRadius, reach, stage, stableInput,
          partial ? area : undefined, patch) : filtered;
        if (stack) {
          gl.useProgram(shader.program);
          gl.viewport(0, 0, w, h);
          shader.applyMaterial(material);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, input);
        }
        if (portalDamage && portalCopy) {
          // The sharp input is bound on texture unit zero. Only pass zero
          // reads native cache rows. Later passes already match the viewport.
          portalCopy.draw(index ? -1 : (view.head + firstRow - view.top) % rows + h - 1);
          gl.useProgram(shader.program);
          damage = portalDamage;
        }
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, soft);
        gl.activeTexture(gl.TEXTURE0);
        gl.uniform2f(shader.viewport, stage.width, stage.height);
        if (strip) gl.uniform1i(shader.compositePage, compositePage ? 1 : 0);
        if (layer) gl.uniform2f(shader.underlayRows, view.top, index ? 0 : layerRows);
        // Native uploads start at the top. A framebuffer starts at the
        // bottom. Flip both sharp and filtered reads exactly once per hop.
        if (index) gl.uniform4f(shader.sourceWindow, stage.height, -stage.height, 0, h);
        else gl.uniform4f(shader.sourceWindow, (view.top - firstRow) / scale, view.rows / scale, view.head, view.rows);
        if (lightChanged || stack || partitionChanged) {
          gl.uniform4f(shader.contact, pointer.x, pointer.y, pointer.power, pointer.spread);
          const mask = stack ? slots.reduce((bits, slot, j) => bits | (((pointer.mask >> slot) & 1) << j), 0) : pointer.mask;
          gl.uniform1i(shader.contactMask, mask);
        }
        if (shifted || resized || stack || partitionChanged) {
          gl.uniform4fv(shader.rects, group.rects);
          if (scrollLayers) {
            // Other passes can occupy the empty band between this pass's
            // top and bottom controls. Test only the current group.
            let topEnd = 0, bottomStart = stage.height;
            for (let i = 1; i < group.count * 4; i += 4) {
              const top = group.rects[i];
              if (top < stage.height / 2) topEnd = Math.max(topEnd, top + group.rects[i + 2]);
              else bottomStart = Math.min(bottomStart, top);
            }
            gl.uniform2f(shader.gap, topEnd, bottomStart);
          } else gl.uniform2f(shader.gap, bounds.topEnd, bounds.bottomStart);
        }
        if (((shifted || resized) && !bounds.offsetOnly) || stack || partitionChanged) {
          gl.uniform2fv(shader.faceSizes, group.faceSizes);
          gl.uniformMatrix3fv(shader.inverses, false, group.inverses);
          gl.uniform1fv(shader.radii, group.radii);
          gl.uniform1i(shader.count, group.count);
          gl.uniform1fv(shader.strengths, group.strengths);
          gl.uniform1fv(shader.glow, group.glow);
          gl.uniform1fv(shader.reflectionWidths, group.reflectionWidths);
          gl.uniform4fv(shader.bases, group.bases);
          gl.uniform4fv(shader.fills, group.fills);
          gl.uniform1fv(shader.saturations, group.saturations);
          gl.uniform4fv(shader.selection, group.selection);
          gl.uniform2fv(shader.selectionFill, group.selectionFill);
          shader.applyRails(group);
          gl.uniform1i(shader.navigation, group.navigationIndex);
          gl.uniform1i(shader.drag, group.dragIndex);
        }
        const soften = material.shellBlur > 0 && group.count > 0;
        if (soften) shellBlur ??= createShellBlur(gl, makeProgram(gl, shellComposite));
        else if (shellBlur && !materials.some(m => m.shellBlur > 0)) {
          shellBlur.dispose();
          shellBlur = undefined;
        }
        if (soften) shellBlur!.begin(w, h, input);
        else if (stack || destination) gl.bindFramebuffer(gl.FRAMEBUFFER, destination);
        if (damage) {
          gl.enable(gl.SCISSOR_TEST);
          gl.scissor(damage.x, damage.y, damage.width, damage.height);
        }
        // One refraction draw per stage, regardless of the lens count.
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (soften) {
          shellBlur!.finish(group, stage, material.shellBlur, destination);
          gl.bindTexture(gl.TEXTURE_2D, input);
          gl.useProgram(shader.program);
        }
        if (foreground) {
          if (strip && damage) gl.disable(gl.SCISSOR_TEST);
          stack!.composite(foreground.index, foreground.node, foreground.dirty || resized, reuse => {
            if (ink && reuse && !resized) {
              const r = pixels(ink, stage, w, h);
              if (r.width && r.height) gl.texElementSubImage2D(gl.TEXTURE_2D, 0, r.x, r.y, foreground.node, {
                sx: r.x * width / w, sy: r.y * height / h, swidth: r.width * width / w, sheight: r.height * height / h,
                width: r.width, height: r.height,
              });
            } else {
              gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, foreground.node, {
                sx: 0, sy: 0, swidth: width, sheight: height, width: w, height: h,
              });
            }
          });
          foreground.dirty = false;
        }
        // Composite only the label-sized area, ready for the portal above.
        for (const item of labels) {
          if (item.level !== index || !item.width || !item.height) continue;
          if (item.portal && (!item.portal.ready || !group.active.includes(item.shell))) continue;
          const iw = Math.max(1, Math.round(item.width * w / width));
          const ih = Math.max(1, Math.round(item.height * h / height));
          gl.viewport(Math.round(item.x * w / width), h - Math.round(item.y * h / height) - ih, iw, ih);
          stack!.composite(item.index, item.node, item.dirty || resized, () => {
            if (item.portal) {
              gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, item.portal.canvas);
              return;
            }
            gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, item.node, {
              sx: 0, sy: 0, swidth: item.width, sheight: item.height, width: iw, height: ih,
            });
          }, item.portal?.canvas.width ?? iw, item.portal?.canvas.height ?? ih);
          gl.viewport(0, 0, w, h);
          item.dirty = false;
        }
        if (damage) gl.disable(gl.SCISSOR_TEST);
        if (intermediate) input = intermediate.texture;
        if (split && separate && index === 0) {
          // Preserve the lower result even if the next frame moves an
          // upper lens into range. No additional refraction draw is needed.
          stack!.forward(separate, last, framebuffer);
          sharedDamage = split.stack ? areaDamage(split.stack, stage, w, h) : null;
        }
        if (destination) gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }
      if (stack) gl.bindTexture(gl.TEXTURE_2D, texture);
      drawnOffset = offset;
      // getError can wait for the GPU. Validate setup and new lenses before
      // suppressing CSS, without a synchronous read on every scroll or wave.
      const newRail = bounds.rails.size > 0 && Array.from(bounds.rails.values()).some(r => !maskedRails.has(r.track));
      const check = resized || newRail || (shellBlur && materialChanged) || (stack && (
        (!strip && !localStack) || materialChanged || partitionChanged || bounds.active.some(shell => !lit.includes(shell))
      ));
      if (check && gl.getError() !== gl.NO_ERROR) throw new Error("Glass draw failed");
      if (strip && stripY !== undefined) {
        // A drawable paint is presented on the next composite. Publish its
        // CSS size with the new pixels, never stretch the previous frame.
        if (canvas.style.width !== width + "px") canvas.style.width = width + "px";
        if (canvas.style.height !== height + "px") canvas.style.height = height + "px";
        strip.present(stripY);
      }
      if (previousRects) {
        previousRects.set(bounds.rects);
        previousCount = bounds.count;
        target?.publish(output, local?.region);
        preview?.publish?.(canvas, local?.region);
      }
      if ((shifted && !bounds.offsetOnly) || materialChanged) activate(bounds.active);
      if (page) {
        for (const [shell, ink] of portalInk) {
          ink.present(shell !== front && bounds.active.includes(shell), dpr);
        }
        const data = host.dataset;
        if (data.glassRatio !== dpr.toFixed(2)) data.glassRatio = dpr.toFixed(2);
        if (data.glassActive !== String(bounds.count)) data.glassActive = String(bounds.count);
        if (data.glassTotal !== String(page.total)) data.glassTotal = String(page.total);
      }
      // Exclude setup, stacking changes and backing texture allocations.
      if (auto && ready && !resized && !partitionChanged && !materialChanged) measureFrame(started);
      pendingRegion = undefined;
      partitionChanged = materialChanged = sourceDirty = false;
      if (!ready) {
        ready = true;
        clearTimeout(firstPaintTimer);
        report("webgl");
      }
    } catch (error) {
      fallback(error);
    }
  }

  try {
    canvas.style.cssText = scrolling
      ? "display:block;position:sticky;top:0;width:100%;height:100dvh"
      : "display:block;position:absolute;inset:0;width:100%;height:100%";
    source.addEventListener("paint", paint, { signal });
    if (target) {
      target.signal.addEventListener("abort", () => restoreCss(target.signal.reason), { signal });
    } else canvas.addEventListener("webglcontextlost", fallback, { signal });
    window.addEventListener("resize", () => {
      layoutBar();
      invalidate();
    }, { signal });
    host.addEventListener("transitionrun", followAnimation, { signal });
    host.addEventListener("animationstart", followAnimation, { signal });
    host.addEventListener("scroll", invalidate, { signal, capture: true, passive: true });
    const previousY = window.scrollY;
    if (scrolling) {
      if (layer) underlays.set(layer, { gl, signal, repaint, publish, refreshForeground });
      sizePage();
      if (scrollHost) {
        resize.observe(scrollHost);
        // Refresh hit geometry before ordinary scroll listeners read client rects.
        scrollHost.addEventListener("scroll", scroll, { capture: true, passive: true, signal });
      } else window.addEventListener("scroll", scroll, { passive: true, signal });
    }
    if (scrolling || native) window.addEventListener("beforeprint", () => restoreCss("teardown"), { signal });
    if (!target) container.insertBefore(canvas, drawable);
    if (outer) {
      // Keep nested WebGL layers in their own local coordinate system
      // when Chromium composites the moving viewport.
      if (!target) canvas.style.transform = "translateZ(0)";
      source.style.cssText = "position:fixed;top:0;left:0;opacity:0;pointer-events:none;";
      source.inert = true;
      sizeSource();
      outer.append(source);
    }
    drawable.setAttribute("drawable", "");
    source.moveBefore(drawable, null);
    for (const { node } of nativeForegrounds) {
      node.setAttribute("drawable", "");
      source.moveBefore(node, null);
    }
    if (scrolling) {
      for (const section of sections) {
        section.node.setAttribute("drawable", "");
        resize.observe(section.node);
      }
      if (window.scrollY !== previousY) window.scrollTo({ top: previousY, behavior: "instant" });
      syncScroll(true);
      resize.observe(drawable);
    }
    if (native) {
      strip = scrollRegions(native, container, () => { sourceDirty = true; repaint(); }, fallback);
      // Draw before composition. Waiting for another drawable paint adds a
      // frame of latency, even though the section pixels are already available.
      window.addEventListener("scroll", event => {
        if (stripFrame) return;
        stripFrame = requestAnimationFrame(() => {
          stripFrame = 0;
          sourceDirty = true;
          if (ready) draw(event);
          else repaint();
        });
      }, { passive: true, signal });
    }
    observeControls();
    layoutBar();
    resize.observe(surface);
    firstPaintTimer = window.setTimeout(() => fallback(new Error("No drawable paint")), 2000);
    repaint();
  } catch (error) {
    dispose();
    throw error;
  }

  return {
    dispose,
    publish: strip?.publish,
    setPixelRatio(max) {
      const limit = max === "auto" ? undefined : pixelRatioLimit(max);
      if (pixelLimit === limit || signal.aborted) return;
      pixelLimit = limit;
      cancelAnimationFrame(budgetFrame);
      budgetFrame = 0;
      clearTimeout(restoreTimer);
      budget?.reset();
      invalidate();
    },
    update(next, nextPopover, nextPortalSurface, nextLayers = []) {
      if (signal.aborted) return;
      if (projection || popover !== nextPopover || portalSurface !== nextPortalSurface) {
        popover = nextPopover;
        portalSurface = nextPortalSurface;
        try { observeControls(); } catch (error) { fallback(error); return; }
      }
      if (!nextLayers.length && stack) {
        partitionChanged = true;
        partition = undefined;
        stack.dispose();
        stack = undefined;
      } else if (nextLayers.length && !stack) stack = allocateStack();
      layers = nextLayers;
      materials = [...layers.map(item => resolveSettings(item.settings ?? next)), resolveSettings(next)];
      settings = materials[0];
      layoutBar();
      materialChanged = true;
      repaint();
    },
  };
}
