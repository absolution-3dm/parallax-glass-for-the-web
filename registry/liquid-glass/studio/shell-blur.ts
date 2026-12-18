import type { createGlassBounds } from "./glass-bounds";
import { lensGeometry } from "./refraction-shaders";
import { configureTexture, createStudioBlur } from "./studio-blur";

// Only the finished material is softened. Read the rest of the stage back
// at exact texel centres, including text and the chip outside its parent.
export const shellComposite = `#version 300 es
precision highp float;
uniform sampler2D uSharp;
uniform sampler2D uSoft;
uniform int uDrag;
uniform bool uLocal;
in vec2 pagePoint;
out vec4 color;
${lensGeometry}

void main() {
  float pixel = max(dFdx(pagePoint.x), -dFdy(pagePoint.y));
  float coverage = 0.0;
  vec2 uv = gl_FragCoord.xy / vec2(textureSize(uSharp, 0));
  for (int i = 0; i < uCount; ++i) {
    if (i == uDrag) continue;
    vec4 shell = uShells[i];
    vec2 box = abs(pagePoint - shell.xy - shell.zw * 0.5) - shell.zw * 0.5;
    if (max(box.x, box.y) >= 0.5 * pixel) continue;
    vec2 size;
    vec2 p = facePoint(i, pagePoint, size);
    float inset = boxDepth(abs(p) - size, uRadii[i]);
    float aa = pixel;
    if (uLocal) {
      uv = vec2(0.5) + p * vec2(0.5, -0.5) / size;
      // Project the square pixel footprint onto the corner normal.
      vec2 arc = max(abs(p) - size + abs(uRadii[i]), 0.0);
      if (uRadii[i] < 0.0) arc *= arc;
      aa *= max(1.0, (arc.x + arc.y) / max(length(arc), 0.00001));
    }
    coverage = max(coverage, clamp(inset / aa + 0.5, 0.0, 1.0));
  }
  color = texelFetch(uSharp, ivec2(gl_FragCoord.xy), 0);
  if (coverage > 0.0) {
    color = mix(color, textureLod(uSoft, uv, 0.0), coverage);
  }
}
`;

/** Optional post-process. Its input changes with every lens draw, while
 * the independent backdrop blur can still be reused across those frames. */
export function createShellBlur(gl: WebGL2RenderingContext, program: WebGLProgram) {
  const gaussian = createStudioBlur(gl, "shell");
  const framebuffer = gl.createFramebuffer();
  const sharp = gl.createTexture();
  let width = 0, height = 0;

  function dispose() {
    gaussian.dispose();
    gl.deleteFramebuffer(framebuffer);
    gl.deleteTexture(sharp);
    gl.deleteProgram(program);
  }
  if (!framebuffer || !sharp) {
    dispose();
    throw new Error("Shell blur target unavailable");
  }

  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const viewport = uniform("uViewport"), soft = uniform("uSoft");
  const local = uniform("uLocal");
  const rects = uniform("uShells[0]"), radii = uniform("uRadii[0]");
  const sizes = uniform("uFaceSizes[0]"), inverses = uniform("uInverses[0]");
  const count = uniform("uCount"), drag = uniform("uDrag");

  function begin(w: number, h: number, page: WebGLTexture) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    if (w === width && h === height) return;
    width = w;
    height = h;
    configureTexture(gl, sharp!);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sharp, 0);
    gl.bindTexture(gl.TEXTURE_2D, page);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE || gl.getError() !== gl.NO_ERROR) {
      throw new Error("Shell blur target incomplete");
    }
  }

  function finish(bounds: ReturnType<typeof createGlassBounds>, stage: DOMRectReadOnly,
    sigma: number, output: WebGLFramebuffer | null) {
    // CSS blur specifies sigma in CSS pixels. Studio uses 3 sigma support.
    const radius = Math.min(200, 3 * sigma * height / stage.height);
    // A pressed chip adds light but has no blur of its own. A tilted or
    // overlapping stack keeps one shared, screen-aligned filtered image.
    const single = bounds.count === 1 || (bounds.count === 2 && bounds.dragIndex === 1);
    let crop;
    if (single && !bounds.faceSizes[0]) {
      const sx = width / stage.width, sy = height / stage.height;
      const [x, y, w, h] = bounds.rects;
      if (x >= 0 && y >= 0 && x + w <= stage.width && y + h <= stage.height && w * sx >= 1 && h * sy >= 1) {
        crop = { x: x * sx, y: height - (y + h) * sy, width: w * sx, height: h * sy };
      }
    }
    const blurred = gaussian.prepareShell(sharp!, width, height, radius, crop);
    gl.bindFramebuffer(gl.FRAMEBUFFER, output);
    gl.viewport(0, 0, width, height);
    gl.useProgram(program);
    gl.uniform2f(viewport, stage.width, stage.height);
    gl.uniform1i(count, bounds.count);
    gl.uniform1i(drag, bounds.dragIndex);
    gl.uniform1i(local, crop ? 1 : 0);
    gl.uniform4fv(rects, bounds.rects);
    gl.uniform2fv(sizes, bounds.faceSizes);
    gl.uniformMatrix3fv(inverses, false, bounds.inverses);
    gl.uniform1fv(radii, bounds.radii);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, blurred);
    gl.uniform1i(soft, 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  return { begin, finish, dispose };
}
