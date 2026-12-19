import { expect, it, vi } from "vitest";
import { bindStudioUniforms, resolveSettings, siteDefaults, studioDefaults, studioFloats } from "./studio-settings";

it("uses the tuned portfolio material and keeps the Studio comparison independent", () => {
  expect(studioFloats(siteDefaults)).toMatchObject({
    refSplay: 0.36, refThickness: 20.3, refFactor: 1.76, refDispersion: 7.92, extraBrightness: 4,
    reflectionStrength: 1, reflectionWidth: 2, reflectionReach: 160, saturation: 1.1,
  });
  expect(siteDefaults.shellBlur).toBe(0);
  expect(studioFloats(studioDefaults)).toMatchObject({
    refSplay: 0.36, themeFill: 0, reflectionStrength: 0, extraBrightness: 0, refDispersion: 7,
  });
});

it("keeps the shared splay for partial settings and accepts an explicit zero", () => {
  expect(resolveSettings({ blurRadius: 1 }).refSplay).toBe(36);
  expect(studioFloats(resolveSettings({ refSplay: 0 })).refSplay).toBe(0);
});

it("limits splay to the outward visual direction and a maximum of 100%", () => {
  expect(studioFloats({ ...siteDefaults, refSplay: -50 }).refSplay).toBe(0);
  expect(studioFloats({ ...siteDefaults, refSplay: 150 }).refSplay).toBe(1);
});

it("binds Studio units and the y-up shadow offset without looking up uniforms per edit", () => {
  const gl = {
    getUniformLocation: vi.fn((_, name: string) => name),
    uniform1f: vi.fn(), uniform1i: vi.fn(), uniform2f: vi.fn(), uniform4f: vi.fn(),
  };
  const apply = bindStudioUniforms(gl as unknown as WebGL2RenderingContext, {} as WebGLProgram);
  gl.getUniformLocation.mockClear();
  apply(siteDefaults);
  expect(gl.uniform1f).toHaveBeenCalledWith("u_refSplay", 0.36);
  expect(gl.uniform1i).toHaveBeenCalledWith("u_blurRadius", 12);
  expect(gl.uniform1f).toHaveBeenCalledWith("u_refFactor", 1.76);
  expect(gl.uniform1f).toHaveBeenCalledWith("u_glareFactor", expect.closeTo(0.8599, 6));
  apply({ ...studioDefaults, refSplay: 35, tintColor: "#ff8800", tintOpacity: 40, glareAngle: 90, blurEdge: false });
  expect(gl.uniform1f).toHaveBeenCalledWith("u_refSplay", 0.35);
  expect(gl.getUniformLocation).not.toHaveBeenCalled();
  expect(gl.uniform1f).toHaveBeenCalledWith("u_glareAngle", Math.PI / 2);
  expect(gl.uniform1f).toHaveBeenCalledWith("u_glareRange", 30);
  expect(gl.uniform1f).toHaveBeenCalledWith("u_glareFactor", 0.9);
  expect(gl.uniform1i).toHaveBeenCalledWith("u_blurEdge", 0);
  expect(gl.uniform2f).toHaveBeenCalledWith("u_shadowPosition", 0, 10);
  expect(gl.uniform4f).toHaveBeenCalledWith("u_tint", 1, 136 / 255, 0, 0.4);
});
