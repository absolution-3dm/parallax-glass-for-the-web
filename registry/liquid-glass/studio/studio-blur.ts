// Liquid Glass Studio's Gaussian kernel, adapted from f7b28c3.
// See LIQUID-GLASS-STUDIO-LICENSE.txt. Radii are in framebuffer pixels.
import { sampleWindow } from "./texture-window";

export type BlurCrop = { x: number; y: number; width: number; height: number };

export function configureTexture(gl: WebGL2RenderingContext, texture: WebGLTexture, scrolling = false) {
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, scrolling ? gl.REPEAT : gl.CLAMP_TO_EDGE);
}

const vertex = `#version 300 es
out vec2 uv;
void main() {
  uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}`;

// A single finished shell is filtered in its own rectangle. Mirror paired
// taps at the box edges, including repeated edge texels. The rounded mask
// is applied later, when the result is composited over the sharp stage.
const sampleShell = `
uniform vec4 uCrop; // bottom-left and extent in source texels
vec4 sampleWindow(sampler2D source, vec2 uv, vec2 unusedRows) {
  if (uCrop.z > 0.0) {
    vec2 mirrored = 1.0 - abs(mod(uv, 2.0) - 1.0);
    vec2 p = clamp(mirrored * uCrop.zw, vec2(0.5), uCrop.zw - 0.5);
    uv = (uCrop.xy + p) / vec2(textureSize(source, 0));
  }
  return textureLod(source, uv, 0.0);
}`;

function fragment(shell: boolean) {
  return `#version 300 es
precision highp float;
in vec2 uv;
out vec4 color;
uniform sampler2D uInput;
uniform vec2 uStep;
uniform vec2 uKernel[5]; // texel offset, normalized weight
uniform int uGrid;
uniform vec2 uWindow;

${shell ? sampleShell : sampleWindow}

void main() {
  // A bilinear read covers a 2x2 source block. Average the entire footprint
  // before decimation to keep narrow lines from flickering during scroll.
  if (uGrid > 0) {
    color = vec4(0.0);
    for (int y = 0; y < uGrid; ++y) {
      for (int x = 0; x < uGrid; ++x) {
        vec2 p = (vec2(x, y) + 0.5) / float(uGrid) - 0.5;
        color += sampleWindow(uInput, uv + p * uStep, uWindow);
      }
    }
    color /= float(uGrid * uGrid);
    return;
  }
  color = sampleWindow(uInput, uv, uWindow) * uKernel[0].y;
  for (int i = 1; i < 5; ++i) {
    if (uKernel[i].y == 0.0) break;
    vec2 delta = uStep * uKernel[i].x;
    color += (sampleWindow(uInput, uv + delta, uWindow) + sampleWindow(uInput, uv - delta, uWindow)) * uKernel[i].y;
  }
}`;
}

// LINEAR sampling at a weighted position combines two adjacent Gaussian
// coefficients in one fetch. Normalize the centre and both symmetric wings.
function kernel(radius: number) {
  const result = new Float32Array(10);
  const sigma = radius / 3;
  const weight = (i: number) => Math.exp(-0.5 * (i / sigma) ** 2);
  let sum = 1;
  result[1] = 1;
  const end = Math.ceil(radius);
  for (let i = 1; i <= end; i += 2) {
    const a = weight(i), b = i < end ? weight(i + 1) : 0;
    if (a + b === 0) break;
    result[i + 1] = i + b / (a + b);
    result[i + 2] = a + b;
    sum += 2 * (a + b);
  }
  for (let i = 1; i < result.length; i += 2) result[i] /= sum;
  return result;
}

export function blurScale(radius: number) {
  return 2 ** Math.max(0, Math.ceil(Math.log2(radius / 8)));
}

function compile(gl: WebGL2RenderingContext, shell: boolean) {
  const program = gl.createProgram();
  if (!program) throw new Error("Blur program unavailable");
  try {
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment(shell)]] as const) {
      const shader = gl.createShader(type);
      if (!shader) throw new Error("Blur shader unavailable");
      try {
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
      } finally {
        gl.deleteShader(shader);
      }
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) || "Blur program failed");
    }
    return {
      program,
      crop: shell ? gl.getUniformLocation(program, "uCrop") : null,
      grid: gl.getUniformLocation(program, "uGrid"),
      windowRows: gl.getUniformLocation(program, "uWindow"),
      underlay: gl.getUniformLocation(program, "uUnderlay"),
      underlayRows: gl.getUniformLocation(program, "uUnderlayRows"),
      step: gl.getUniformLocation(program, "uStep"),
      weights: gl.getUniformLocation(program, "uKernel[0]"),
    };
  } catch (error) {
    gl.deleteProgram(program);
    throw error;
  }
}

/** Blur only the GPU texture. The caller owns the viewport and program.
 * Keep the source UV orientation and filter premultiplied RGBA together. */
export function createStudioBlur(gl: WebGL2RenderingContext, mode: "backdrop" | "shell" = "backdrop") {
  let pass: ReturnType<typeof compile> | undefined;
  let framebuffer: WebGLFramebuffer | null = null;
  const targets: WebGLTexture[] = [];
  let lastSource: WebGLTexture | null = null;
  let lastWidth = 0, lastHeight = 0, lastRadius = 0, lastHead = 0, lastRows = 0;
  let w = 0, h = 0;

  function dispose() {
    if (pass) gl.deleteProgram(pass.program);
    if (framebuffer) gl.deleteFramebuffer(framebuffer);
    for (const target of targets) gl.deleteTexture(target);
    targets.length = 0;
    pass = undefined;
    framebuffer = null;
    lastSource = null;
    lastRadius = w = h = 0;
  }

  function prepare(source: WebGLTexture, width: number, height: number, radius: number, dirty: boolean, head = 0, rows = height,
    layerHeight = 0, top = 0, crop?: BlurCrop, area?: BlurCrop) {
    // Release both full-size intermediates when returning to the inline
    // preset. They can otherwise outlive the tuner for the entire page.
    if (radius <= (mode === "backdrop" ? 1 : 0)) {
      if (pass) dispose();
      return source;
    }
    let clipped = false;
    try {
      if (!dirty && source === lastSource && width === lastWidth && height === lastHeight &&
          radius === lastRadius && head === lastHead && rows <= lastRows) {
        return targets[1];
      }

      // Larger radii approximate the original Gaussian on a box-filtered
      // grid. Keep its support within 8 texels (9 reads per axis).
      const scale = blurScale(radius);
      const nextW = Math.ceil(width / scale), nextH = Math.ceil(height / scale);
      pass ??= compile(gl, mode === "shell");
      framebuffer ??= gl.createFramebuffer();
      if (!framebuffer) throw new Error("Blur framebuffer unavailable");
      gl.activeTexture(gl.TEXTURE0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      if (w !== nextW || h !== nextH) {
        w = nextW;
        h = nextH;
        for (let i = 0; i < 2; i++) {
          const target = targets[i] ?? gl.createTexture();
          if (!target) throw new Error("Blur texture unavailable");
          targets[i] = target;
          configureTexture(gl, target);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
          if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE || gl.getError() !== gl.NO_ERROR) {
            throw new Error("Blur target allocation failed");
          }
        }
      }
      const { program, weights, step, grid, windowRows, underlay, underlayRows, crop: cropUniform } = pass;
      gl.useProgram(program);
      if (layerHeight) gl.uniform1i(underlay, 2);
      gl.viewport(0, 0, w, h);
      // Keep the full UV grid. Cover the vertical kernel and bilinear reads
      // below the last visible sample, including on odd-sized targets.
      const end = Math.ceil(rows * h / height) + Math.ceil(radius / scale) + 2;
      if (area) {
        // Input is the full, bottom-up preceding frame. A scissor keeps the
        // same UV grid and leaves room for the kernel on both passes.
        const pad = Math.ceil(radius / scale) + 3;
        const x = Math.max(0, Math.floor(area.x * w / width) - pad);
        const y = Math.max(0, Math.floor(area.y * h / height) - pad);
        const right = Math.min(w, Math.ceil((area.x + area.width) * w / width) + pad);
        const top = Math.min(h, Math.ceil((area.y + area.height) * h / height) + pad);
        gl.enable(gl.SCISSOR_TEST);
        clipped = true;
        gl.scissor(x, y, right - x, top - y);
      } else if (end < h) {
        gl.enable(gl.SCISSOR_TEST);
        clipped = true;
        gl.scissor(0, 0, w, end);
      }
      if (radius !== lastRadius) gl.uniform2fv(weights, kernel(radius / scale));
      const draw = (input: WebGLTexture, output: WebGLTexture, x: number, y: number) => {
        // Extract the page window on the first pass. Intermediates are linear.
        if (cropUniform) {
          if (!crop) gl.uniform4f(cropUniform, 0, 0, 0, 0);
          else if (input === source) gl.uniform4f(cropUniform, crop.x, crop.y, crop.width, crop.height);
          else gl.uniform4f(cropUniform, 0, 0, w, h);
        } else {
          gl.uniform2f(windowRows, input === source ? head : 0, input === source ? height : h);
          gl.uniform2f(underlayRows, top, input === source ? layerHeight : 0);
        }
        gl.bindTexture(gl.TEXTURE_2D, input);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, output, 0);
        gl.uniform2f(step, x, y);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };
      if (scale > 1) {
        gl.uniform1i(grid, scale / 2);
        draw(source, targets[1], 1 / w, 1 / h);
        gl.uniform1i(grid, 0);
      }
      draw(scale > 1 ? targets[1] : source, targets[0], 0, 1 / h);
      draw(targets[0], targets[1], 1 / w, 0);
      lastSource = source;
      lastWidth = width;
      lastHeight = height;
      lastRadius = radius;
      lastHead = head;
      lastRows = area ? 0 : clipped ? rows : height;
      return targets[1];
    } catch (error) {
      dispose();
      throw error;
    } finally {
      if (clipped) gl.disable(gl.SCISSOR_TEST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, source);
    }
  }

  // Keep the rows above a moving underlay. Leave room for the vertical
  // kernel, decimation footprint and bilinear reads on both grids.
  function invalidateFrom(row: number) {
    if (!h) return;
    lastRows = Math.min(lastRows, Math.floor(row - lastRadius - 4 * lastHeight / h - 2));
  }

  function prepareShell(source: WebGLTexture, width: number, height: number, radius: number, crop?: BlurCrop) {
    const w = crop ? Math.round(crop.width) : width;
    const h = crop ? Math.round(crop.height) : height;
    return prepare(source, w, h, radius, true, 0, h, 0, 0, crop);
  }

  function prepareLayer(source: WebGLTexture, width: number, height: number, radius: number, area: BlurCrop) {
    return prepare(source, width, height, radius, true, 0, height, 0, 0, undefined, area);
  }

  return { prepare, prepareShell, prepareLayer, dispose, invalidateFrom };
}
