import { describe, expect, it } from "vitest";
import { buildEdgeHighlightPaths, outlinePath } from "./edge-highlight";
import { lensBlur, shadowBands, shellFill, studioFallback } from "./studio-fallback";

describe("Studio CSS material", () => {
  it("preserves the neutral fill on isolated scrolling panels", () => {
    for (const strength of [0.5, 1]) {
      const profile = shellFill("#171717", 0.8, strength)!;
      const pass = Number(profile.filter.match(/brightness\(([^)]+)\)/)![1]);
      const [channel, , , opacity] = profile.color.match(/[\d.]+/g)!.map(Number);
      for (const value of [0, 128, 255]) {
        expect(value * pass * (1 - opacity) + channel * opacity)
          .toBeCloseTo(value * (1 - 0.8 * strength) + 23 * 0.8 * strength);
      }
    }
    expect(shellFill("#171717", 0.8, 0)).toBeUndefined();
    expect(shellFill("#122334", 0.8, 1)).toBeUndefined();
  });

  it("shares the shader's cubic quadrant and clamps oversize radii", () => {
    const cubic = outlinePath(340, 180, 90, true);
    const corner = (90 - 90 / Math.cbrt(2)).toFixed(3);
    expect(cubic).toContain(`${corner},${corner}`);
    expect(cubic).toBe(outlinePath(340, 180, 500, true));
    expect(cubic).not.toEqual(outlinePath(340, 180, 90, false));
    expect(buildEdgeHighlightPaths(340, 180, 90, 0, { cubic: true }).top)
      .not.toEqual(buildEdgeHighlightPaths(340, 180, 90).top);
  });

  it.each([0, 1, 12.22, 65, 100])("matches exponential shadow density at %s percent", strength => {
    for (const spread of [2, 7.66, 13, 100]) {
      const bands = shadowBands(spread, strength);
      if (!strength) expect(bands).toHaveLength(0);
      for (const distance of [0, 0.1, 0.5, 1, 2, 3, 4, 5.1]) {
        const alpha = 1 - bands.reduce((t, band) =>
          band.width >= 2 * distance * spread ? t * (1 - band.opacity) : t, 1);
        const target = 0.006 * strength * Math.exp(-distance);
        expect(Math.abs(alpha - target)).toBeLessThan(0.009);
      }
    }
  });

  it("converts backing-pixel support to CSS sigma and preserves an explicit CSS override", () => {
    expect(lensBlur(12, 1)).toBe(4);
    expect(lensBlur(12, 2)).toBe(2);
    expect(lensBlur(42, 3)).toBe(7);
    expect(studioFallback({ blurRadius: 30 }, false, 0)["--glass-studio-blur"]).toBe("0px");
  });

  it("can turn off each material contribution without substituting defaults", () => {
    const vars = studioFallback({ themeFill: 0, saturation: 0, glareFactor: 0, darkEdgeWidth: 0,
      refFresnelFactor: 0, tintColor: "#abc123", tintOpacity: 50 }, true);
    expect(vars["--glass-theme-strength"]).toBe(0);
    expect(vars["--glass-studio-saturation"]).toBe(0);
    expect(vars["--glass-kit-glow"]).toBe("rgb(255 255 255 / 0)");
    expect(vars["--glass-kit-shade"]).toBe("rgb(0 0 0 / 0)");
    expect(vars["--glass-fresnel-strength"]).toBe(0);
    expect(vars["--glass-studio-tint"]).toBe("#abc123");
    expect(vars["--glass-studio-tint-opacity"]).toBe(0.4);
  });
});
