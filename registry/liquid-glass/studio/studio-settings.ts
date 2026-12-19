// Use Studio's UI units here. Convert percentages, degrees and sRGB once
// when uploading uniforms, never in the scroll loop or the slider widgets.
export const defaultRefSplay = 36;

export const studioDefaults = {
  refThickness: 20,
  refDistance: 0.05,
  refSplay: defaultRefSplay,
  refFactor: 1.4,
  refDispersion: 7,
  tintColor: "#ffffff",
  tintOpacity: 0,
  blurRadius: 1,
  blurEdge: true,
  glareAngle: 0,
  glareFactor: 90,
  glareRange: 30,
  glareHardness: 20,
  glareConvergence: 50,
  glareOppositeFactor: 80,
  refFresnelFactor: 20,
  refFresnelRange: 30,
  refFresnelHardness: 20,
  darkEdgeFactor: 60,
  darkEdgeWidth: 1,
  darkEdgeRange: 75,
  darkEdgeFade: 67,
  darkEdgeSoftness: 0,
  darkEdgeLighting: 25,
  shadowFactor: 15,
  shadowExpand: 25,
  shadowX: 0,
  shadowY: -10,
  // Site-only controls. Studio has no second, exterior reflection source.
  reflectionStrength: 0,
  extraBrightness: 0,
  reflectionWidth: 4.25,
  reflectionReach: 96,
  themeFill: 0,
  saturation: 100,
  shellBlur: 0,
  selectionStrength: 100,
};

export type StudioSettings = typeof studioDefaults;

// Portfolio material. Each mounted stage owns its settings independently.
export const siteDefaults: StudioSettings = {
  extraBrightness: 4,
  reflectionStrength: 100,
  reflectionWidth: 2,
  reflectionReach: 160,
  refThickness: 20.3,
  refDistance: 0.05,
  refSplay: defaultRefSplay,
  refFactor: 1.76,
  refDispersion: 7.92,
  tintColor: "#ffffff",
  tintOpacity: 0,
  blurRadius: 12,
  blurEdge: true,
  glareAngle: 0,
  glareFactor: 85.99,
  glareRange: 24.86,
  glareHardness: 14.79,
  glareConvergence: 38.3,
  glareOppositeFactor: 61.59,
  refFresnelFactor: 7.49,
  refFresnelRange: 32.83,
  refFresnelHardness: 23.27,
  darkEdgeFactor: 74,
  darkEdgeWidth: 0.3,
  darkEdgeRange: 100,
  darkEdgeFade: 100,
  darkEdgeSoftness: 0.3,
  darkEdgeLighting: 32,
  shadowFactor: 12.22,
  shadowExpand: 7.66,
  shadowX: 0,
  shadowY: -3,
  themeFill: 100,
  saturation: 110,
  shellBlur: 0,
  selectionStrength: 100,
};

export function resolveSettings(overrides?: Partial<StudioSettings>) {
  const settings = { ...siteDefaults, ...overrides };
  // Bound the Gaussian grid even when settings come from a text input.
  settings.blurRadius = Math.round(Math.min(200, Math.max(0, settings.blurRadius)));
  settings.shellBlur = Math.max(0, settings.shellBlur);
  return settings;
}

export function pixelRatioLimit(max = 2) {
  return Number.isFinite(max) ? Math.min(2, Math.max(1, max)) : 2;
}

/** Limit automatic supersampling to roughly two million backing pixels.
 * Native CSS resolution is the floor, even on large desktop displays. */
export function stackPixelRatio(width: number, height: number) {
  return pixelRatioLimit(Math.sqrt(2_000_000 / (width * height)));
}

export function splayFraction(percent: number) {
  return Math.min(100, Math.max(0, percent)) / 100;
}

/** The GLSL uses fractions and radians. Range, radius and distance keep
 * their Studio units. In particular, zero extra brightness is neutral. */
export function studioFloats(s: StudioSettings) {
  return {
    refThickness: s.refThickness,
    refDistance: s.refDistance,
    refSplay: splayFraction(s.refSplay),
    refFactor: s.refFactor,
    refDispersion: s.refDispersion,
    refFresnelRange: s.refFresnelRange,
    refFresnelHardness: s.refFresnelHardness / 100,
    refFresnelFactor: s.refFresnelFactor / 100,
    glareAngle: s.glareAngle * Math.PI / 180,
    glareFactor: s.glareFactor / 100,
    glareRange: s.glareRange,
    glareHardness: s.glareHardness / 100,
    glareConvergence: s.glareConvergence / 100,
    glareOppositeFactor: s.glareOppositeFactor / 100,
    darkEdgeFactor: s.darkEdgeFactor / 100,
    darkEdgeWidth: s.darkEdgeWidth,
    darkEdgeRange: s.darkEdgeRange / 100,
    darkEdgeFade: s.darkEdgeFade / 100,
    darkEdgeSoftness: s.darkEdgeSoftness,
    darkEdgeLighting: s.darkEdgeLighting / 100,
    shadowFactor: s.shadowFactor / 100,
    shadowExpand: s.shadowExpand,
    reflectionStrength: s.reflectionStrength / 100,
    extraBrightness: s.extraBrightness,
    reflectionWidth: s.reflectionWidth,
    reflectionReach: s.reflectionReach,
    themeFill: s.themeFill / 100,
    saturation: s.saturation / 100,
    selectionStrength: s.selectionStrength / 100,
  };
}

export function bindStudioUniforms(gl: WebGL2RenderingContext, program: WebGLProgram) {
  const location = (key: string) => gl.getUniformLocation(program, "u_" + key);
  const fields = Object.keys(studioFloats(siteDefaults)) as (keyof ReturnType<typeof studioFloats>)[];
  const uniforms = fields.map(key => [key, location(key)] as const);
  const tint = location("tint"), position = location("shadowPosition");
  const radius = location("blurRadius"), edge = location("blurEdge");
  gl.uniform1i(location("blurredBg"), 1);
  return (s: StudioSettings) => {
    const values = studioFloats(s);
    for (const [key, uniform] of uniforms) gl.uniform1f(uniform, values[key]);
    const hex = Number.parseInt(s.tintColor.slice(1), 16);
    gl.uniform4f(tint, (hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255, s.tintOpacity / 100);
    gl.uniform2f(position, s.shadowX, -s.shadowY);
    gl.uniform1i(radius, s.blurRadius);
    gl.uniform1i(edge, Number(s.blurEdge));
  };
}
