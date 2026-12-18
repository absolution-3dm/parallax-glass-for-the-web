import { resolveSettings, studioFloats, type StudioSettings } from "../studio/studio-settings";

// Studio's kernel extends three standard deviations in backing pixels.
// CSS blur takes one standard deviation in layout pixels.
export function lensBlur(radius: number, pixelRatio: number) {
  return Math.min(200, Math.max(0, Math.round(radius))) / (3 * Math.min(2, pixelRatio));
}

// A scrolling shell isolates its paint from the sampled wallpaper. For dark
// neutral fills, split the dimming between the sampler and the masked fill.
// Their combined transmittance is 1-alpha. Restore chroma before compositing.
export function shellFill(fill: string, tint: number, strength: number) {
  const alpha = Math.max(0, Math.min(1, tint * strength));
  const gray = parseInt(fill.slice(1, 3), 16);
  if (!/^#([\da-f]{2})\1\1$/i.test(fill) || gray > 127 || !alpha) return;
  const pass = Math.sqrt(1 - alpha);
  const channel = gray * (1 + pass);
  return {
    filter: `brightness(${pass}) saturate(${1 / Math.max(pass, 0.25)})`,
    color: `rgb(${channel} ${channel} ${channel} / ${1 - pass})`,
  };
}

// Sample exp(-abs(distance) / spread) with finer steps in the tail.
// Each narrower stroke adds only the opacity missing from the wider ones.
export function shadowBands(spread: number, strength: number) {
  if (spread <= 0 || strength <= 0) return [];
  const peak = Math.min(1, strength / 100) * 0.6;
  const count = Math.max(16, Math.ceil(peak * 110));
  const level = (i: number) => (i / count) ** 1.5;
  return Array.from({ length: count }, (_, i) => {
    const previous = peak * level(i);
    return {
      width: 2 * spread * Math.min(5, -Math.log(level(i + 0.5))),
      opacity: (peak * level(i + 1) - previous) / (1 - previous),
    };
  });
}

// Solve Studio's fifth-power light falloff for half intensity.
// Liquid Glass Studio © 2024 Charles Yin, MIT. See ../studio/LIQUID-GLASS-STUDIO-LICENSE.txt.
function lightWidth(range: number, hardness: number, thickness: number) {
  return Math.min(thickness, 1500 * (range / 500) ** 2 * (1 + hardness - 0.5 ** 0.2));
}

export function studioFallback(overrides: Partial<StudioSettings>, light: boolean, blur?: number) {
  const s = resolveSettings(overrides);
  const f = studioFloats(s);
  const thickness = f.refFactor > 1 ? Math.max(0, f.refThickness) : 0;
  const width = lightWidth(f.glareRange, f.glareHardness, thickness);
  const fresnel = lightWidth(f.refFresnelRange, f.refFresnelHardness, thickness);
  const power = 0.1 + 2 * f.glareConvergence;
  const glare = width ? Math.min(1, (1.2 * f.glareFactor) ** power) : 0;
  const opposite = f.glareOppositeFactor ** power;
  const shade = f.darkEdgeWidth && f.darkEdgeRange ? f.darkEdgeFactor : 0;
  const white = (alpha: number) => `rgb(255 255 255 / ${alpha})`;
  return {
    "--glass-studio-blur": blur === undefined
      ? `calc(${lensBlur(s.blurRadius, 1)}px / min(var(--glass-max-pixel-ratio, 2), var(--glass-pixel-ratio, 1)))` : `${blur}px`,
    "--glass-shell-softness": `${s.shellBlur}px`,
    "--glass-studio-saturation": f.saturation,
    "--glass-theme-strength": f.themeFill,
    "--glass-studio-tint": s.tintColor,
    "--glass-studio-tint-opacity": s.tintOpacity * 0.008,
    "--glass-kit-light-degrees": s.glareAngle,
    "--glass-rim-width": 2 * width,
    "--glass-rim-convergence": power,
    "--glass-rim-opposite": opposite,
    "--glass-kit-top-edge": white(glare * (light ? 0.46 : 0.7)),
    "--glass-kit-bottom-edge": white(glare * (light ? 0.46 : 0.7)),
    "--glass-kit-glow": white(glare * (light ? 0.32 : 0.18)),
    "--glass-kit-glow-opposite-strength": opposite,
    "--glass-kit-glow-offset": `${2 * width}px`,
    "--glass-kit-glow-blur": `${8 * width}px`,
    "--glass-kit-glow-spread": `${-2 * width}px`,
    "--glass-fresnel-width": `${fresnel}px`,
    "--glass-fresnel-strength": fresnel ? f.refFresnelFactor * 0.7 : 0,
    "--glass-shade-depth": f.darkEdgeWidth + f.darkEdgeSoftness,
    "--glass-kit-shade-softness": `${f.darkEdgeSoftness}px`,
    "--glass-kit-shade": `rgb(0 0 0 / ${shade})`,
    "--glass-dark-range": f.darkEdgeRange,
    "--glass-dark-fade": f.darkEdgeFade,
    "--glass-dark-lighting": f.darkEdgeLighting,
  };
}

// Transformed controls and scrolling panels have their own stacking context.
// Sample the backdrop on the shell and keep the edge lights inside its clip.
export function studioShell(settings: StudioSettings, light: boolean, fill: string, tint: number, blur?: number, progress?: string) {
  const profile = studioFallback(settings, light, blur);
  const neutral = shellFill(fill, tint, profile["--glass-theme-strength"]);
  const { shadowX, shadowY, shadowExpand, shadowFactor } = settings;
  const radius = `var(--glass-tuning-blur, ${blur === undefined ? "var(--glass-studio-blur)" : blur + "px"})`;
  const strength = `clamp(0, ${progress}, 1)`;
  const sample = progress
    ? `blur(calc(${radius} * ${strength})) saturate(calc(1 + (var(--glass-studio-saturation) - 1) * ${strength}))`
    : `blur(${radius}) saturate(var(--glass-studio-saturation))`;
  return {
    filter: `${sample} blur(var(--glass-shell-softness)) ${neutral?.filter ?? ""}`,
    vars: {
      ...profile,
      ...(neutral && { "--glass-shell-fill": neutral.color, "--glass-shell-opacity": 1 }),
      "--glass-kit-shadow": `${shadowX}px ${-shadowY}px ${2 * shadowExpand}px rgb(0 0 0 / ${shadowFactor / 100})`,
    },
  };
}
