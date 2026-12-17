import { createGlassBounds } from "./glass-bounds";
import { blurScale, configureTexture, createStudioBlur } from "./studio-blur";
import type { StudioSettings } from "./studio-settings";

export type GlassLayer = {
  /** A stable stage name. The list is ordered from the backdrop towards the viewer. */
  id: string;
  settings?: Partial<StudioSettings>;
};

type Bounds = ReturnType<typeof createGlassBounds>;

// Partition the measured arrays rather than measuring a moving surface once
// per pass. Selection, pointer bits and the pressed chip use stage-local slots.
export function partitionLayers(bounds: Bounds, layers: readonly GlassLayer[], popover?: HTMLElement | null) {
  const passes = Array.from({ length: layers.length + 1 }, () => ({
    bounds: createGlassBounds(), slots: [] as number[],
  }));
  for (let i = 0; i < bounds.count; i++) {
    const node = bounds.active[i];
    const name = node === popover ? undefined : node.closest<HTMLElement>("[data-glass-layer]")?.dataset?.glassLayer;
    const index = layers.findIndex(layer => layer.id === name);
    const { bounds: group, slots } = passes[index < 0 ? layers.length : index];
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

type Target = { texture: WebGLTexture; framebuffer: WebGLFramebuffer };

/** Alternate two RGBA targets, including for deeper stacks. The texture being
 * sampled is never attached to the active draw framebuffer. */
export function createLayerTargets(gl: WebGL2RenderingContext, compileForeground: () => WebGLProgram) {
  const targets: Target[] = [];
  // Reuse intermediate Gaussian buffers at each resolution. Switching
  // from e.g. the toolbar to a panel should never resize them every frame.
  const filters = new Map<number, ReturnType<typeof createStudioBlur>>();
  function filter(input: WebGLTexture, bounds: Bounds, radius: number, reach: number, stage: DOMRectReadOnly) {
    if (radius <= 1 || !bounds.count) return input;
    const scale = blurScale(radius);
    let blur = filters.get(scale);
    if (!blur) {
      blur = createStudioBlur(gl);
      filters.set(scale, blur);
    }
    let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity;
    for (let i = 0; i < bounds.count * 4; i += 4) {
      const x = bounds.rects[i], y = stage.height - bounds.rects[i + 1];
      left = Math.min(left, x - reach);
      right = Math.max(right, x + bounds.rects[i + 2] + reach);
      bottom = Math.min(bottom, y - bounds.rects[i + 3] - reach);
      top = Math.max(top, y + reach);
    }
    const sx = width / stage.width, sy = height / stage.height;
    return blur.prepareLayer(input, width, height, radius, {
      x: left * sx, y: bottom * sy, width: (right - left) * sx, height: (top - bottom) * sy,
    });
  }
  let overlay: WebGLProgram | undefined;
  // Keep unchanged live controls on the GPU. Above the page texture
  // budget share slots and upload the current drawable on demand.
  const ink: { texture: WebGLTexture; node: HTMLElement }[] = [];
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
  }

  function allocate() {
    const texture = gl.createTexture();
    if (!texture) throw new Error("Layer texture unavailable");
    configureTexture(gl, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    return texture;
  }

  function target(index: number, w: number, h: number) {
    if (width !== w || height !== h) {
      release();
      width = w;
      height = h;
    }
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

  function composite(index: number, node: HTMLElement, dirty: boolean, upload: () => void) {
    if (!overlay) {
      overlay = compileForeground();
      gl.useProgram(overlay);
      gl.uniform2f(gl.getUniformLocation(overlay, "uViewport"), 1, 1);
    }
    const slots = Math.max(1, Math.floor(20 * 1024 * 1024 / (width * height)));
    const slot = index % slots;
    const image = ink[slot];
    const texture = image?.texture ?? allocate();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    if (dirty || image?.node !== node) {
      ink[slot] = { texture, node };
      upload();
    }
    gl.useProgram(overlay);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND);
  }

  function dispose() {
    release();
    if (overlay) gl.deleteProgram(overlay);
  }
  return { target, composite, filter, dispose };
}
