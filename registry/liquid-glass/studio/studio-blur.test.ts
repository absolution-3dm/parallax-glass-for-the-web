import { expect, it, vi } from "vitest";
import { createGlassBounds } from "./glass-bounds";
import { createShellBlur } from "./shell-blur";
import { createStudioBlur } from "./studio-blur";

function harness() {
  const source = {} as WebGLTexture;
  const gl = {
    SCISSOR_TEST: 5, enable: vi.fn(), disable: vi.fn(), scissor: vi.fn(),
    TEXTURE0: 1, TEXTURE_2D: 2, FRAMEBUFFER: 3, FRAMEBUFFER_COMPLETE: 4, NO_ERROR: 0,
    createProgram: vi.fn(() => ({})), createShader: vi.fn(() => ({})),
    shaderSource: vi.fn(), compileShader: vi.fn(), attachShader: vi.fn(), linkProgram: vi.fn(),
    getProgramParameter: vi.fn(() => true), getProgramInfoLog: vi.fn(),
    getUniformLocation: vi.fn((_program, name) => name),
    createFramebuffer: vi.fn(() => ({})), createTexture: vi.fn(() => ({})),
    bindFramebuffer: vi.fn(), framebufferTexture2D: vi.fn(), checkFramebufferStatus: vi.fn(() => 4),
    bindTexture: vi.fn(), activeTexture: vi.fn(), texParameteri: vi.fn(), texImage2D: vi.fn(),
    useProgram: vi.fn(), viewport: vi.fn(), getError: vi.fn(() => 0),
    uniform1i: vi.fn(), uniform2f: vi.fn(), uniform4f: vi.fn(), uniform2fv: vi.fn(), drawArrays: vi.fn(),
    uniform1fv: vi.fn(), uniform4fv: vi.fn(), uniformMatrix3fv: vi.fn(),
    deleteShader: vi.fn(), deleteProgram: vi.fn(), deleteTexture: vi.fn(), deleteFramebuffer: vi.fn(),
  };
  return { gl, source, ...createStudioBlur(gl as unknown as WebGL2RenderingContext) };
}

it("keeps radii zero and one inline without allocating GPU resources", () => {
  const { gl, source, prepare } = harness();
  for (const radius of [0, 1]) expect(prepare(source, 800, 900, radius, true)).toBe(source);
  expect(gl.createProgram).not.toHaveBeenCalled();
  expect(gl.createTexture).not.toHaveBeenCalled();
  expect(gl.drawArrays).not.toHaveBeenCalled();
});

it("filters only a single aligned shell, mapping the bottom-left crop through both Gaussian passes", () => {
  const { gl, source } = harness();
  const shell = createShellBlur(gl as unknown as WebGL2RenderingContext, {} as WebGLProgram);
  const bounds = createGlassBounds();
  bounds.count = 1;
  bounds.rects.set([60, 100, 220, 140]);
  const stage = { width: 780, height: 500 } as DOMRectReadOnly;
  shell.begin(1560, 1000, source);
  shell.finish(bounds, stage, 1, null);
  expect(gl.viewport.mock.calls).toEqual([[0, 0, 440, 280], [0, 0, 1560, 1000]]);
  expect(gl.uniform4f.mock.calls).toEqual([
    ["uCrop", 120, 520, 440, 280],
    ["uCrop", 0, 0, 440, 280],
  ]);
  expect(gl.uniform1i).toHaveBeenCalledWith("uLocal", 1);

  // Drag lighting doesn't introduce a second blur. A wide kernel still
  // decimates only the shell and keeps the original crop for its first read.
  bounds.count = 2;
  bounds.dragIndex = 1;
  gl.uniform4f.mockClear();
  shell.finish(bounds, stage, 2, null);
  expect(gl.uniform4f.mock.calls).toEqual([
    ["uCrop", 120, 520, 440, 280],
    ["uCrop", 0, 0, 220, 140],
    ["uCrop", 0, 0, 220, 140],
  ]);

  // A second lens or tilt returns to a shared screen-space blur.
  bounds.dragIndex = -1;
  shell.finish(bounds, stage, 2, null);
  expect(gl.viewport).toHaveBeenCalledWith(0, 0, 780, 500);
  expect(gl.uniform4f).toHaveBeenLastCalledWith("uCrop", 0, 0, 0, 0);
  expect(gl.uniform1i).toHaveBeenCalledWith("uLocal", 0);
  bounds.count = 1;
  bounds.faceSizes.set([100, 60]);
  shell.finish(bounds, stage, 1, null);
  expect(gl.uniform4f).toHaveBeenLastCalledWith("uCrop", 0, 0, 0, 0);
  shell.dispose();
});

it("shares one cached backdrop across changes to lens geometry and lighting", () => {
  const { gl, source, prepare } = harness();
  const blurred = prepare(source, 800, 1000, 12, true);
  gl.drawArrays.mockClear();
  expect(prepare(source, 800, 1000, 12, false)).toBe(blurred);
  expect(gl.drawArrays).not.toHaveBeenCalled();
});

it.each([5, 12])("composites the underlay only when reading the page at radius %i", radius => {
  const { gl, source, prepare } = harness();
  prepare(source, 800, 1000, radius, true, 760, 400, 640, 120);
  expect(gl.uniform1i).toHaveBeenCalledWith("uUnderlay", 2);
  const passes = gl.uniform2f.mock.calls.filter(([name]) => name === "uUnderlayRows");
  expect(passes[0]).toEqual(["uUnderlayRows", 120, 640]);
  expect(passes.slice(1).map(call => call[2])).toEqual(radius > 8 ? [0, 0] : [0]);
});

it("retains only the blur above the earliest underlay change, including kernel support", () => {
  const { gl, source, prepare, invalidateFrom } = harness();
  const filter = (rows: number) => prepare(source, 801, 1001, 12, false, 0, rows, 640);
  const blurred = filter(550);
  gl.drawArrays.mockClear();
  invalidateFrom(350);
  invalidateFrom(520);
  expect(filter(320)).toBe(blurred);
  expect(gl.drawArrays).not.toHaveBeenCalled();
  // Rows just above the changed pixels still sample them in the vertical pass.
  expect(filter(340)).toBe(blurred);
  expect(gl.drawArrays).toHaveBeenCalledTimes(3);
  filter(340);
  expect(gl.drawArrays).toHaveBeenCalledTimes(3);
  invalidateFrom(-10);
  filter(320);
  expect(gl.drawArrays).toHaveBeenCalledTimes(6);
  expect(gl.texImage2D).toHaveBeenCalledTimes(2);
});

it("unwraps only the source pass and invalidates the blur when the row origin changes", () => {
  const { gl, source, prepare } = harness();
  prepare(source, 800, 1000, 12, true, 760);
  expect(gl.uniform2f.mock.calls.filter(([name]) => name === "uWindow").map(call => call.slice(1)))
    .toEqual([[760, 1000], [0, 500], [0, 500]]);
  gl.drawArrays.mockClear();
  prepare(source, 800, 1000, 12, false, 760);
  expect(gl.drawArrays).not.toHaveBeenCalled();
  prepare(source, 800, 1000, 12, false, 0);
  expect(gl.drawArrays).toHaveBeenCalledTimes(3);
});

it("frees both blur targets on preset reset and rebuilds the kernel when needed again", () => {
  const { gl, source, prepare } = harness();
  prepare(source, 800, 900, 8, true);
  expect(prepare(source, 800, 900, 1, false)).toBe(source);
  expect(gl.deleteTexture).toHaveBeenCalledTimes(2);
  expect(gl.deleteFramebuffer).toHaveBeenCalledTimes(1);
  expect(gl.deleteProgram).toHaveBeenCalledTimes(1);
  prepare(source, 800, 900, 8, false);
  expect(gl.uniform2fv).toHaveBeenCalledTimes(2);
  expect(gl.drawArrays).toHaveBeenCalledTimes(4);
});

it("reconstructs Studio's normalized Gaussian from the paired LINEAR fetches", () => {
  const { gl, source, prepare } = harness();
  for (let radius = 2; radius <= 8; ++radius) {
    prepare(source, 800, 900, radius, true);
    const pairs = gl.uniform2fv.mock.lastCall![1] as Float32Array;
    const weights = Array.from({ length: 9 }, (_, i) =>
      i > radius ? 0 : Math.exp(-0.5 * (i / (radius / 3)) ** 2));
    const sum = 2 * weights.reduce((a, b) => a + b) - 1;
    expect(pairs[1]).toBeCloseTo(1 / sum, 6);
    for (let i = 1; i < 8; i += 2) {
      const fraction = pairs[i + 1] - i, pair = pairs[i + 2];
      expect(pair * (1 - fraction)).toBeCloseTo(weights[i] / sum, 6);
      expect(pair * fraction).toBeCloseTo(weights[i + 1] / sum, 6);
    }
  }
  expect(gl.drawArrays).toHaveBeenCalledTimes(14);
  expect(gl.texImage2D).toHaveBeenCalledTimes(2);
  expect(gl.uniform2f.mock.calls.filter(([name]) => name === "uStep").slice(0, 2).map(call => call.slice(1)))
    .toEqual([[0, 1 / 900], [1 / 800, 0]]);
});

it("reuses the blurred texture until pixels, source, dimensions or radius change", () => {
  const { gl, source, prepare, dispose } = harness();
  const out = prepare(source, 801, 901, 200, false);
  expect(out).not.toBe(source);
  expect(gl.viewport).toHaveBeenCalledWith(0, 0, 26, 29);
  expect(gl.uniform1i.mock.calls.map(call => call[1])).toEqual([16, 0]);
  expect(prepare(source, 801, 901, 200, false)).toBe(out);
  expect(gl.drawArrays).toHaveBeenCalledTimes(3);
  prepare(source, 801, 901, 200, true);
  prepare(source, 801, 901, 199, false);
  prepare(source, 802, 901, 199, false);
  prepare({} as WebGLTexture, 802, 901, 199, false);
  expect(gl.drawArrays).toHaveBeenCalledTimes(15);
  expect(gl.texImage2D).toHaveBeenCalledTimes(2);
  prepare(source, 802, 901, 2, false);
  expect(gl.viewport).toHaveBeenLastCalledWith(0, 0, 802, 901);
  expect(gl.texImage2D).toHaveBeenCalledTimes(4);
  expect(gl.activeTexture).toHaveBeenLastCalledWith(gl.TEXTURE0);
  expect(gl.bindTexture).toHaveBeenLastCalledWith(gl.TEXTURE_2D, source);
  expect(gl.bindFramebuffer).toHaveBeenLastCalledWith(gl.FRAMEBUFFER, null);
  dispose();
  dispose();
  expect(gl.deleteTexture).toHaveBeenCalledTimes(2);
  expect(gl.deleteProgram).toHaveBeenCalledTimes(1);
  expect(gl.deleteFramebuffer).toHaveBeenCalledTimes(1);
});

it("restores the page texture and releases partial allocations on failure", () => {
  const { gl, source, prepare } = harness();
  gl.getProgramParameter.mockReturnValueOnce(false);
  expect(() => prepare(source, 800, 900, 5, true)).toThrow("Blur program failed");
  expect(gl.deleteShader).toHaveBeenCalledTimes(2);
  expect(gl.deleteProgram).toHaveBeenCalledTimes(1);
  gl.checkFramebufferStatus.mockReturnValueOnce(0);
  expect(() => prepare(source, 800, 900, 5, true)).toThrow("Blur target allocation failed");
  expect(gl.deleteTexture).toHaveBeenCalledTimes(1);
  expect(gl.deleteFramebuffer).toHaveBeenCalledTimes(1);
  expect(gl.deleteProgram).toHaveBeenCalledTimes(2);
  expect(gl.bindTexture).toHaveBeenLastCalledWith(gl.TEXTURE_2D, source);
  expect(gl.bindFramebuffer).toHaveBeenLastCalledWith(gl.FRAMEBUFFER, null);
});

it("clips every blur pass with kernel padding and extends coverage when needed", () => {
  const { gl, source, prepare } = harness();
  const out = prepare(source, 800, 1000, 12, true, 0, 300);
  expect(gl.scissor).toHaveBeenCalledWith(0, 0, 400, 158);
  expect(gl.disable).toHaveBeenCalledWith(gl.SCISSOR_TEST);
  expect(prepare(source, 800, 1000, 12, false, 0, 240)).toBe(out);
  expect(gl.drawArrays).toHaveBeenCalledTimes(3);
  prepare(source, 800, 1000, 12, false);
  expect(gl.drawArrays).toHaveBeenCalledTimes(6);
  expect(gl.scissor).toHaveBeenCalledTimes(1);
  expect(gl.texImage2D).toHaveBeenCalledTimes(2);
});
