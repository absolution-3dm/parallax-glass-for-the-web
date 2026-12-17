import { bindGlassOffset, setGlassOptics } from "../surface";
import { createGlassBounds } from "./glass-bounds";
import { vertexShader, fragmentShader } from "./refraction-shaders";
import { bindStudioUniforms, siteDefaults, type StudioSettings } from "./studio-settings";
import { configureTexture, createStudioBlur } from "./studio-blur";
import { createShellBlur, shellComposite } from "./shell-blur";
import { watchPointerLight } from "./pointer-light";
import { blurWindow, textureBands, textureCapacity, textureWindow, type TextureWindow } from "./texture-window";

// A decorative first section can draw straight into the scrolling stage's
// context. Its foreground remains in the native page texture.
type Region = { left: number; top: number; right: number; bottom: number };
type Underlay = {
  gl: DrawableGL;
  signal: AbortSignal;
  repaint: () => void;
  publish: (frame: WebGLTexture | null, region?: Region) => void;
};
const underlays = new WeakMap<Element, Underlay>();

// The underlay retains its last frame. A ray can only reach a changed
// pane from that pane or one in front of it. Include both poses, their
// shadow tails and two backing pixels for edge coverage and rounding.
function lensDamage(bounds: ReturnType<typeof createGlassBounds>, previous: Float32Array,
  settings: StudioSettings, first: number, stage: DOMRectReadOnly, w: number, h: number) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const rects of [previous, bounds.rects]) {
    for (let i = first * 4; i < bounds.count * 4; i += 4) {
      left = Math.min(left, rects[i]);
      top = Math.min(top, rects[i + 1]);
      right = Math.max(right, rects[i] + rects[i + 2]);
      bottom = Math.max(bottom, rects[i + 1] + rects[i + 3]);
    }
  }
  const tail = settings.shadowFactor > 0 ? 5 * settings.shadowExpand : 0;
  const dx = settings.shadowX, dy = -settings.shadowY;
  const sx = w / stage.width, sy = h / stage.height;
  const x = Math.max(0, Math.floor((left + Math.min(0, dx - tail)) * sx) - 2);
  const y = Math.max(0, Math.floor((top + Math.min(0, dy - tail)) * sy) - 2);
  const endX = Math.min(w, Math.ceil((right + Math.max(0, dx + tail)) * sx) + 2);
  const endY = Math.min(h, Math.ceil((bottom + Math.max(0, dy + tail)) * sy) + 2);
  // Map through texture coordinates, including one more texel for linear
  // sampling when the parent and child use different pixel ratios.
  const region = { left: (x - 1) / w, top: (y - 1) / h, right: (endX + 1) / w, bottom: (endY + 1) / h };
  return { x, y: h - endY, width: endX - x, height: endY - y, region };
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

const contextOptions = { alpha: true, depth: false, stencil: false, antialias: false };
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
  try {
    gl.flush();
    const deadline = performance.now() + 2000;
    for (;;) {
      await new Promise(requestAnimationFrame);
      if (signal.aborted || gl.isContextLost()) break;
      if (!parallel || gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) {
        checkProgram(gl, program);
        return { canvas, gl, program, discard() { gl.deleteProgram(program); } };
      }
      if (performance.now() >= deadline) break;
    }
    gl.deleteProgram(program);
  } catch (error) {
    gl.deleteProgram(program);
    throw error;
  }
}

export type GlassRenderer = {
  update: (settings?: Partial<StudioSettings>) => void;
  dispose: () => void;
};

function resolveSettings(overrides?: Partial<StudioSettings>) {
  const settings = { ...siteDefaults, ...overrides };
  // Bound the Gaussian grid even when settings come from a text input.
  settings.blurRadius = Math.round(Math.min(200, Math.max(0, settings.blurRadius)));
  settings.shellBlur = Math.max(0, settings.shellBlur);
  return settings;
}

// At grazing incidence the maximum slope is cot(asin(1 / n)). Include
// the furthest dispersed colour. This bound assumes zero tangential splay.
function rayReach(settings: StudioSettings) {
  const slope = Math.sqrt(Math.max(0, settings.refFactor ** 2 - 1));
  return Math.abs(settings.refDistance) * 1414.213562 * slope * (1 + 0.02 * Math.abs(settings.refDispersion));
}

/** Only the explicitly supplied background becomes a native drawable.
 * The stage, its foreground controls and the surrounding page stay in place. */
export function renderGlass(
  host: HTMLElement,
  drawable: HTMLElement,
  overrides: Partial<StudioSettings> | undefined,
  report: (mode: "css" | "webgl") => void,
  scrolling = false,
  maxPixelRatio = 2,
  prepared?: Preview,
): GlassRenderer | undefined {
  if (!drawable.parentElement) return prepared?.discard();
  const container = drawable.parentElement as HTMLElement & Pick<DrawableCanvas, "moveBefore">;
  const canvas = prepared?.canvas ?? document.createElement("canvas") as DrawableCanvas;
  // Chromium can crash when a drawable canvas contains a second drawable
  // canvas. Rasterize only explicitly decorative child backgrounds in a
  // sibling source. The foreground always stays in place. With a shared
  // target the source is the only canvas the child needs.
  const outer = host.parentElement?.closest<HTMLElement>("[data-glass-viewport]");
  if (outer && (scrolling || !drawable.inert)) return prepared?.discard();
  const target = outer && host.parentElement ? underlays.get(host.parentElement) : undefined;
  if (prepared && (target || scrolling)) return prepared.discard();
  const surface = target ? container : canvas;
  const source = outer && !target ? document.createElement("canvas") as DrawableCanvas : canvas;
  source.setAttribute("content", "drawable");
  if (source.content !== "drawable") return prepared?.discard();
  const raster = outer ? source.getContext("2d") as (CanvasRenderingContext2D & {
    drawElementImage(node: HTMLElement, x: number, y: number, w: number, h: number): void;
  }) | null : null;
  if (outer && !raster?.drawElementImage) return prepared?.discard();
  // Only an animated underlay needs to retain the presented viewport.
  const stack = scrolling && drawable.querySelector<HTMLElement>(":scope > [data-glass-regions]:only-child");
  const first = stack ? stack.children[0] : null;
  const layer = first?.hasAttribute("data-glass-underlay") ? first : null;
  const context = target?.gl ?? prepared?.gl ?? canvas.getContext("webgl2", {
    ...contextOptions,
    preserveDrawingBuffer: !!layer,
  }) as DrawableGL | null;
  if (!context) return;
  const gl = context;
  const pixelLimit = Number.isFinite(maxPixelRatio) ? Math.min(2, Math.max(1, maxPixelRatio)) : 2;
  const program = prepared?.program ?? makeProgram(gl, fragmentShader(scrolling));
  const texture = gl.createTexture();
  if (!texture) {
    gl.deleteProgram(program);
    return;
  }
  gl.useProgram(program);
  const applyMaterial = bindStudioUniforms(gl, program);
  const blur = createStudioBlur(gl);
  let shellBlur: ReturnType<typeof createShellBlur> | undefined;
  let filtered = texture;
  let output: WebGLTexture | null = null, framebuffer: WebGLFramebuffer | null = null;
  let settings = resolveSettings(overrides);
  let materialChanged = true;
  configureTexture(gl, texture, scrolling);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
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
  const navigation = uniform("uNavigation"), drag = uniform("uDrag");
  const contact = uniform("uContact"), contactMask = uniform("uContactMask");
  const bounds = createGlassBounds();
  const maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  const events = new AbortController();
  const { signal } = events;
  let firstPaintTimer = 0;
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
  const sections = stack ? Array.from(stack.children, element => ({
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
  if (layer) gl.uniform1i(uniform("uUnderlay"), 2);
  let child: WebGLTexture | null = null;
  const previousRects = target ? new Float32Array(bounds.rects.length) : null;
  let previousCount = 0;
  let pendingRegion: Region | undefined;
  function publish(frame: WebGLTexture | null, region?: Region) {
    child = frame;
    // A full repaint or multiple child frames before presentation must
    // cover every change, including removal of the previous texture.
    pendingRegion = !pendingRegion && region ? region : { left: 0, top: 0, right: 1, bottom: 1 };
    repaint();
  }
  let measureSections = true;
  let shells: HTMLElement[] = [];
  let lit: HTMLElement[] = [];
  let idleChip: HTMLElement | null = null;
  let animationFrame = 0;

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
  function sizePage() {
    const height = drawable.offsetHeight;
    if (pageHeight === height) return;
    pageHeight = height;
    container.style.height = pageHeight + "px";
    sourceDirty = true;
  }
  const resize = new ResizeObserver(() => {
    if (scrolling) sizePage();
    if (sections.length) measureSections = true;
    if (outer) sizeSource();
    invalidate();
  });
  function sizeSource() {
    source.style.width = container.clientWidth + "px";
    source.style.height = container.clientHeight + "px";
  }
  function collect() {
    const selector = '[data-glass-backdrop="true"], .glass-shell, .glass-segmented-drag-surface';
    const next = Array.from(host.querySelectorAll<HTMLElement>(selector)).filter(shell =>
      !container.contains(shell) && !shell.hasAttribute("data-glass-css") &&
      shell.closest("[data-glass-renderer]") === host);
    for (const shell of shells) if (!next.includes(shell)) resize.unobserve(shell);
    for (const shell of next) if (!shells.includes(shell)) resize.observe(shell);
    shells = next;
  }
  const changes = new MutationObserver(mutations => {
    const controls = mutations.filter(m => !container.contains(m.target));
    if (!controls.length) return;
    if (controls.some(m => m.type === "childList" || m.attributeName === "class" ||
      m.attributeName === "data-glass-css" || m.attributeName === "data-glass-backdrop")) collect();
    invalidate();
  });

  // Transitioning transforms change position between style mutations.
  // Measure through the final frame and stop as soon as movement settles.
  const moving = new Set<HTMLElement>();
  function followAnimation(event: Event) {
    const target = event.target;
    if (!(target instanceof HTMLElement) || container.contains(target)) return;
    if (!shells.some(shell => target.contains(shell) || shell.contains(target))) return;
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
      bindGlassOffset(shell, repaint);
      setGlassOptics(shell, "lit");
    }
    lit = next.slice();
  }

  function dispose() {
    if (signal.aborted) return;
    events.abort();
    cancelAnimationFrame(animationFrame);
    clearTimeout(firstPaintTimer);
    clearTimeout(warmTimer);
    changes.disconnect();
    resize.disconnect();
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
    if (drawable.parentNode === source) {
      const before = target ? null : canvas;
      if (canvas.isConnected) container.moveBefore(drawable, before);
      else container.insertBefore(drawable, before);
    }
    drawable.removeAttribute("drawable");
    canvas.remove();
    if (source !== canvas) source.remove();
    if (scrolling) container.style.removeProperty("height");
    blur.dispose();
    shellBlur?.dispose();
    gl.deleteTexture(texture);
    gl.deleteProgram(program);
  }

  function fallback(error: unknown) {
    dispose();
    report("css");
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

  function paint(event: Event) {
    pending = false;
    if (signal.aborted) return;
    try {
      recordDamage((event as Event & { changedElements?: Element[] }).changedElements);
      const width = surface.clientWidth, height = surface.clientHeight;
      if (!width || !height) return;
      const dpr = Math.min(window.devicePixelRatio, pixelLimit);
      const w = Math.round(width * dpr), h = Math.round(height * dpr);
      const scale = h / height;
      const pageRows = Math.max(h, Math.ceil(pageHeight * scale));
      const padding = scrolling ? Math.round(Math.min(192, height / 4) * scale) : 0;
      const wideBlur = settings.blurRadius > 1;
      const rows = textureCapacity(w, h, padding, !!sections.length, pageRows, maxSize);
      const resized = canvas.width !== w || canvas.height !== h || capacity !== rows ||
        width !== cssWidth || height !== cssHeight;
      const stage = surface.getBoundingClientRect();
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
        if (!scrolling) source.updateElementGeometry(drawable, { canvasTransform: new DOMMatrix() });
        sourceDirty = true;
      }
      if (scrolling) syncScroll(resized, stage.top);
      const shifted = bounds.measure(shells, stage, geometryDirty || resized);
      const lightChanged = pointer.sample(stage);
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
        const topOnly = bounds.bottomStart === stage.height && settings.refSplay === 0 &&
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
      if (!sourceDirty && !damaged && !layerChanged && offset === drawnOffset && !shifted && !materialChanged && !lightChanged) return;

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
      let firstUpload = Infinity;
      if (sections.length && (damaged || plan.bands.length)) {
        const entire = damaged ? textureBands(cache.head, rows) : [];
        for (const section of sections) {
          if (deferred.has(section)) continue;
          const first = Math.round(section.top * scale) - cache.top;
          const end = Math.round(section.bottom * scale) - cache.top;
          for (const band of section.dirty ? entire : plan.bands) {
            const start = Math.max(first, band.start);
            const count = Math.min(end, band.start + band.rows) - start;
            if (count <= 0) continue;
            gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, band.y + start - band.start, section.node, {
              sx: 0, sy: (start - first) / scale, swidth: width, sheight: count / scale,
              width: w, height: count,
            });
            uploaded = true;
            firstUpload = Math.min(firstUpload, cache.top + start);
          }
          section.dirty = false;
        }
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
        if (scrolling && wideBlur && bounds.bottomStart === stage.height && settings.refSplay === 0) {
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
          if (bounds.count === 1 && !bounds.faceSizes[0] && settings.refDistance >= 0 &&
              Math.abs(settings.refDispersion) < 50) {
            bottom = Math.max(bounds.topEnd, bounds.rects[1] + Math.max(settings.refThickness, reach));
          }
          const slack = layerChanged && offset === drawnOffset ? firstRow - view.top : view.rows - h;
          filterRows = Math.min(view.rows, slack + Math.ceil((bottom + 2) * h / stage.height));
        }
        filtered = blur.prepare(texture, w, view.rows, settings.blurRadius, moved || (uploaded && !sections.length),
          view.head, filterRows, layerRows, view.top);
        gl.useProgram(program);
        gl.viewport(0, 0, w, h);
        if (materialChanged) applyMaterial(settings);
      }
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, filtered);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform2f(viewport, stage.width, stage.height);
      if (layer) {
        gl.uniform2f(underlayRows, view.top, layerRows);
      }
      gl.uniform4f(sourceWindow, (view.top - firstRow) / scale, view.rows / scale, view.head, view.rows);
      if (lightChanged) {
        gl.uniform4f(contact, pointer.x, pointer.y, pointer.power, pointer.spread);
        gl.uniform1i(contactMask, pointer.mask);
      }
      if (shifted || resized) {
        gl.uniform4fv(rects, bounds.rects);
        gl.uniform2f(gap, bounds.topEnd, bounds.bottomStart);
      }
      if ((shifted || resized) && !bounds.offsetOnly) {
        gl.uniform2fv(faceSizes, bounds.faceSizes);
        gl.uniformMatrix3fv(inverses, false, bounds.inverses);
        gl.uniform1fv(radii, bounds.radii);
        gl.uniform1i(count, bounds.count);
        gl.uniform1fv(strengths, bounds.strengths);
        gl.uniform1fv(glow, bounds.glow);
        gl.uniform1fv(reflectionWidths, bounds.reflectionWidths);
        gl.uniform4fv(bases, bounds.bases);
        gl.uniform4fv(fills, bounds.fills);
        gl.uniform1fv(saturations, bounds.saturations);
        gl.uniform4fv(selection, bounds.selection);
        gl.uniform2fv(selectionFill, bounds.selectionFill);
        gl.uniform1i(navigation, bounds.navigationIndex);
        gl.uniform1i(drag, bounds.dragIndex);
      }
      // A final blur needs adjacent pixels from the unfiltered frame. Keep
      // the default path direct, with no extra program, texture or draw.
      if (settings.shellBlur > 0 && bounds.count) {
        shellBlur ??= createShellBlur(gl, makeProgram(gl, shellComposite));
      } else if (shellBlur) {
        shellBlur.dispose();
        shellBlur = undefined;
      }
      const canClip = !shellBlur && !resized && !uploaded && !materialChanged;
      const local = canClip && previousRects && previousCount === bounds.count && bounds.count > 0
        ? lensDamage(bounds, previousRects, settings, lightChanged ? 0 : bounds.firstChanged, stage, w, h)
        : null;
      const damage = canClip && pendingRegion && child && !shifted && !moved && !sourceDirty && offset === drawnOffset
        ? viewportDamage(pendingRegion, bounds, stage, w, h, firstRow, layerRows)
        : local;
      if (shellBlur) shellBlur.begin(w, h, texture);
      else if (framebuffer) gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      if (damage) {
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(damage.x, damage.y, damage.width, damage.height);
      }
      // All visible lenses share this one refraction draw.
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (damage) gl.disable(gl.SCISSOR_TEST);
      if (shellBlur) {
        shellBlur.finish(bounds, stage, settings.shellBlur, framebuffer);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.useProgram(program);
      }
      if (framebuffer) gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      drawnOffset = offset;
      if ((resized || (shellBlur && materialChanged)) && gl.getError() !== gl.NO_ERROR) throw new Error("Glass draw failed");
      if (target && previousRects) {
        previousRects.set(bounds.rects);
        previousCount = bounds.count;
        target.publish(output, local?.region);
      }
      if ((shifted && !bounds.offsetOnly) || materialChanged) activate(bounds.active);
      pendingRegion = undefined;
      materialChanged = sourceDirty = false;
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
      target.signal.addEventListener("abort", () => {
        dispose();
        report("css");
      }, { signal });
    } else canvas.addEventListener("webglcontextlost", fallback, { signal });
    window.addEventListener("resize", invalidate, { signal });
    host.addEventListener("transitionrun", followAnimation, { signal });
    host.addEventListener("animationstart", followAnimation, { signal });
    host.addEventListener("scroll", invalidate, { signal, capture: true, passive: true });
    const previousY = window.scrollY;
    if (scrolling) {
      if (layer) underlays.set(layer, { gl, signal, repaint, publish });
      sizePage();
      window.addEventListener("scroll", scroll, { passive: true, signal });
      window.addEventListener("beforeprint", () => {
        dispose();
        report("css");
      }, { signal });
    }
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
    if (scrolling) {
      for (const section of sections) {
        section.node.setAttribute("drawable", "");
        resize.observe(section.node);
      }
      if (window.scrollY !== previousY) window.scrollTo({ top: previousY, behavior: "instant" });
      syncScroll(true);
      resize.observe(drawable);
    }
    collect();
    resize.observe(surface);
    changes.observe(host, {
      subtree: true, childList: true, attributes: true,
      attributeFilter: ["style", "class", "hidden", "data-glass-mode", "data-glass-pointer",
        "data-glass-backdrop", "data-glass-css", "data-glass-reflection-width"],
    });
    firstPaintTimer = window.setTimeout(() => fallback(new Error("No drawable paint")), 2000);
    repaint();
  } catch (error) {
    dispose();
    throw error;
  }

  return {
    dispose,
    update(next) {
      if (signal.aborted) return;
      settings = resolveSettings(next);
      materialChanged = true;
      repaint();
    },
  };
}
