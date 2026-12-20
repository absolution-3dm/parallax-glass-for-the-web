import { createGlassBounds } from "./glass-bounds";
import { blurScale, configureTexture, createStudioBlur } from "./studio-blur";
import type { StudioSettings } from "./studio-settings";

export type GlassLayer = {
  /** A stable stage name. The list is ordered from the backdrop towards the viewer. */
  id: string;
  settings?: Partial<StudioSettings>;
};

type Bounds = ReturnType<typeof createGlassBounds>;

// Stage-local CSS pixels, including the old footprint when an item moves.
export type Area = { left: number; top: number; right: number; bottom: number };

export function union(a: Area | undefined, b: Area): Area {
  if (!a) return b;
  return { left: Math.min(a.left, b.left), top: Math.min(a.top, b.top),
    right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) };
}

export function pixels(area: Area, stage: DOMRectReadOnly, w: number, h: number) {
  const x = Math.min(w, Math.max(0, Math.floor(area.left * w / stage.width) - 2));
  const y = Math.min(h, Math.max(0, Math.floor(area.top * h / stage.height) - 2));
  const width = Math.max(0, Math.min(w, Math.ceil(area.right * w / stage.width) + 2) - x);
  const height = Math.max(0, Math.min(h, Math.ceil(area.bottom * h / stage.height) + 2) - y);
  return { x, y, width, height };
}

// Optional bound on all visible ink in a transparent drawable. The declared
// padding covers overflowing icons, focus rings and magnetic displacement.
export function inkArea(node: HTMLElement, stage: DOMRectReadOnly): Area | undefined {
  const marker = node.querySelector?.<HTMLElement>("[data-glass-ink]");
  if (!marker) return;
  const pad = Number(marker.dataset.glassInk);
  const rect = marker.getBoundingClientRect();
  if (!Number.isFinite(pad) || pad < 0 || !rect.width || !rect.height) return;
  return { left: rect.left - stage.left - pad, top: rect.top - stage.top - pad,
    right: rect.right - stage.left + pad, bottom: rect.bottom - stage.top + pad };
}

// A retained pass forwards changes below it unchanged except where its
// lenses can sample them. Include the entire group for inter-lens rays.
export function layerDamage(lower: Area | undefined, group: Bounds, slots: number[], previous: Float32Array,
  changed: number, material: StudioSettings, reach: number) {
  if (!slots.length) return lower;
  const moving = slots.some(slot => changed & (1 << slot));
  if (!moving && !lower) return;
  const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  const include = (rects: Float32Array, i: number) => {
    const left = rects[i], top = rects[i + 1];
    box.left = Math.min(box.left, left);
    box.top = Math.min(box.top, top);
    box.right = Math.max(box.right, left + rects[i + 2]);
    box.bottom = Math.max(box.bottom, top + rects[i + 3]);
  };
  for (let j = 0; j < slots.length; j++) {
    include(group.rects, j * 4);
    if (moving) include(previous, slots[j] * 4);
  }
  if (moving) {
    const tail = material.shadowFactor > 0 ? 5 * material.shadowExpand : 0;
    box.left += Math.min(0, material.shadowX - tail);
    box.right += Math.max(0, material.shadowX + tail);
    box.top += Math.min(0, -material.shadowY - tail);
    box.bottom += Math.max(0, -material.shadowY + tail);
  } else if (lower) {
    // Even a multiply refracted ray makes its last bend inside this group.
    // Exterior reflection taps start on the rim, independent of that bend.
    const rim = Math.max(material.reflectionWidth, ...group.reflectionWidths);
    const margin = Math.max(reach + 2 * material.blurRadius, material.reflectionReach + rim) + 16;
    if (lower.right < box.left - margin || lower.left > box.right + margin ||
        lower.bottom < box.top - margin || lower.top > box.bottom + margin) return lower;
  }
  return union(lower, box);
}

// Partition the measured arrays rather than measuring a moving surface once
// per pass. Selection, pointer bits and the pressed chip use stage-local slots.
export function partitionLayers(bounds: Bounds, layers: readonly GlassLayer[], popover?: HTMLElement | null,
  plane?: (node: HTMLElement) => number) {
  const passes = Array.from({ length: layers.length + 1 }, () => ({
    bounds: createGlassBounds(), slots: [] as number[],
  }));
  for (let i = 0; i < bounds.count; i++) {
    const node = bounds.active[i];
    const name = plane || node === popover ? undefined : node.closest<HTMLElement>("[data-glass-layer]")?.dataset?.glassLayer;
    const index = plane ? plane(node) : layers.findIndex(layer => layer.id === name);
    const { bounds: group, slots } = passes[index < 0 ? layers.length : index];
    if (group.count >= group.radii.length) throw new Error("Glass pass exceeds the shader capacity");
    const j = group.count++;
    slots.push(i);
    group.active.push(node);
    for (const key of ["strengths", "glow", "radii", "reflectionWidths", "saturations"] as const) {
      group[key][j] = bounds[key][i];
    }
    for (const key of ["rects", "bases", "fills", "inverses", "faceSizes"] as const) {
      const stride = bounds[key].length / bounds.radii.length;
      group[key].set(bounds[key].subarray(i * stride, (i + 1) * stride), j * stride);
    }
    if (i === bounds.navigationIndex) {
      group.navigationIndex = j;
      group.selection.set(bounds.selection);
      group.selectionFill.set(bounds.selectionFill);
    }
    if (i === bounds.dragIndex) group.dragIndex = j;
  }
  return passes;
}

// A lower stage's foreground is a transparent native drawable. Composite it
// *after* its glass, before the next stage reads sharp or Gaussian samples.
export const foregroundFragment = `#version 300 es
precision highp float;
uniform sampler2D uPage;
uniform vec2 uViewport;
in vec2 pagePoint;
out vec4 color;
void main() {
  color = textureLod(uPage, pagePoint / uViewport, 0.0);
}`;

// Restore the input beneath a moving portal with one exact read per pixel.
// A lower pass is already framebuffer-aligned. The native page is a top-down
// circular texture, so count back from its last visible row and wrap once.
export function createPortalCopy(gl: WebGL2RenderingContext, compile: (fragment: string) => WebGLProgram) {
  const program = compile(`#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uPage;
uniform int uBottomRow;
out vec4 color;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  if (uBottomRow >= 0) {
    p.y = uBottomRow - p.y;
    int rows = textureSize(uPage, 0).y;
    if (p.y >= rows) p.y -= rows;
  }
  color = texelFetch(uPage, p, 0);
}`);
  const row = gl.getUniformLocation(program, "uBottomRow");
  return {
    draw(bottomRow: number) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.useProgram(program);
      gl.uniform1i(row, bottomRow);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() { gl.deleteProgram(program); },
  };
}

type Target = { texture: WebGLTexture; framebuffer: WebGLFramebuffer };

/** Alternate two RGBA targets, including for deeper stacks. The texture being
 * sampled is never attached to the active draw framebuffer. */
export function createLayerTargets(gl: WebGL2RenderingContext, compileForeground: () => WebGLProgram) {
  const targets: Target[] = [];
  // Reuse intermediate Gaussian buffers at each resolution. Switching
  // from e.g. the toolbar to a panel should never resize them every frame.
  const filters = new Map<number, ReturnType<typeof createStudioBlur>>();
  const cached = new Map<number, { input: WebGLTexture; texture: WebGLTexture; radius: number; box: Area }>();
  function filter(input: WebGLTexture, bounds: Bounds, radius: number, reach: number, stage: DOMRectReadOnly,
    stable: boolean, clip?: Area) {
    if (radius <= 1 || !bounds.count) return input;
    const scale = blurScale(radius);
    let blur = filters.get(scale);
    if (!blur) {
      blur = createStudioBlur(gl);
      filters.set(scale, blur);
    }
    let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity;
    let visible = !clip;
    for (let i = 0; i < bounds.count * 4; i += 4) {
      const x = bounds.rects[i], y = stage.height - bounds.rects[i + 1];
      if (clip && x <= clip.right + 4 && x + bounds.rects[i + 2] >= clip.left - 4 &&
          bounds.rects[i + 1] <= clip.bottom + 4 && bounds.rects[i + 1] + bounds.rects[i + 3] >= clip.top - 4) visible = true;
      left = Math.min(left, x - reach);
      right = Math.max(right, x + bounds.rects[i + 2] + reach);
      bottom = Math.min(bottom, y - bounds.rects[i + 3] - reach);
      top = Math.max(top, y + reach);
    }
    const prior = cached.get(scale);
    if (!stable) cached.delete(scale);
    if (!visible) return input;
    if (stable && prior?.input === input && prior.radius === radius && prior.box.left <= left &&
        prior.box.bottom <= bottom && prior.box.right >= right && prior.box.top >= top) return prior.texture;
    const sx = width / stage.width, sy = height / stage.height;
    const texture = blur.prepareLayer(input, width, height, radius, {
      x: left * sx, y: bottom * sy, width: (right - left) * sx, height: (top - bottom) * sy,
    });
    cached.set(scale, { input, texture, radius, box: { left, bottom, right, top } });
    return texture;
  }
  let overlay: WebGLProgram | undefined;
  // Keep unchanged live controls on the GPU. Above the page texture
  // budget share slots and upload the current drawable on demand.
  const ink: { texture: WebGLTexture; node: HTMLElement; w: number; h: number }[] = [];
  let width = 0, height = 0;

  function release() {
    for (const target of targets) {
      gl.deleteFramebuffer(target.framebuffer);
      gl.deleteTexture(target.texture);
    }
    targets.length = 0;
    for (const image of ink) if (image) gl.deleteTexture(image.texture);
    ink.length = 0;
    for (const blur of filters.values()) blur.dispose();
    filters.clear();
    cached.clear();
  }

  function allocate(w = width, h = height) {
    const texture = gl.createTexture();
    if (!texture) throw new Error("Layer texture unavailable");
    configureTexture(gl, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    return texture;
  }

  function resize(w: number, h: number) {
    if (width !== w || height !== h) {
      release();
      width = w;
      height = h;
    }
  }

  function target(index: number) {
    const slot = index % 2;
    if (!targets[slot]) {
      const texture = allocate();
      const framebuffer = gl.createFramebuffer();
      if (!framebuffer) {
        gl.deleteTexture(texture);
        throw new Error("Layer framebuffer unavailable");
      }
      targets[slot] = { texture, framebuffer };
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("Incomplete glass layer");
    }
    return targets[slot];
  }

  function composite(index: number, node: HTMLElement, dirty: boolean, upload: (reuse: boolean) => void,
    w = width, h = height) {
    if (!overlay) {
      overlay = compileForeground();
      gl.useProgram(overlay);
      gl.uniform2f(gl.getUniformLocation(overlay, "uViewport"), 1, 1);
    }
    const slots = Math.max(1, Math.floor(20 * 1024 * 1024 / (width * height)));
    // A small nested label must not evict the full-viewport foreground
    // and force both textures to be reallocated on every pointer move.
    const slot = w === width && h === height ? index % slots : slots + index;
    const image = ink[slot];
    const fits = image?.w === w && image.h === h;
    if (image && !fits) gl.deleteTexture(image.texture);
    const texture = fits ? image.texture : allocate(w, h);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    if (dirty || !fits || image.node !== node) {
      ink[slot] = { texture, node, w, h };
      upload(fits && image.node === node);
    }
    gl.useProgram(overlay);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND);
  }

  function prune(nodes: Set<HTMLElement>) {
    for (const [slot, image] of ink.entries()) {
      if (image && !nodes.has(image.node)) {
        gl.deleteTexture(image.texture);
        delete ink[slot];
      }
    }
  }

  function dispose() {
    release();
    if (overlay) gl.deleteProgram(overlay);
  }
  return { resize, target, composite, filter, prune, dispose };
}
