import { describe, expect, it } from "vitest";
import { buildEdgeHighlightPaths, edgeLightStrength, buildInnerShadePaths, innerLightStrength, innerBandOpacities, glassLightDirection } from "./edge-highlight";

describe("directional glass edge lighting", () => {
  it("limits shade steps while retaining the overall optical density", () => {
    expect(Math.max(...innerBandOpacities)).toBeLessThan(0.035);
    const coverage = 1 - innerBandOpacities.reduce((remaining, alpha) => remaining * (1 - alpha), 1);
    expect(coverage).toBeCloseTo(0.423, 3);
    expect(16 / innerBandOpacities.length).toBeLessThanOrEqual(0.5);
  });

  it("keeps continuous light on straight top and bottom sides", () => {
    expect(innerLightStrength(0, -1, "near", 37)).toBeGreaterThan(0.6);
    expect(innerLightStrength(0, 1, "far", 37)).toBeGreaterThan(0.5);
    expect(innerLightStrength(1, 0, "near")).toBeGreaterThan(0);
  });

  it("keeps a long capsule's inner shade continuous along its straight bottom", () => {
    const shade = buildInnerShadePaths(160, 48, 24, 37);
    expect(shade).toHaveLength(innerBandOpacities.length);
    // Both ends of the 112px straight segment have identical inward reach.
    expect(shade[0]).toContain("24.000,34.427");
    expect(shade[0]).toContain("136.000,34.427");
  });

  it("concentrates light on two opposing arcs instead of every upward-facing pixel", () => {
    const diagonal = Math.SQRT1_2;
    expect(edgeLightStrength(-diagonal, -diagonal, 37)).toBeGreaterThan(0.9);
    expect(edgeLightStrength(diagonal, -diagonal, 37)).toBeLessThan(0.01);
    expect(edgeLightStrength(diagonal, diagonal, 37)).toBeGreaterThan(0.75);
  });

  it("rotates the edge arcs and inner shade together through the full circle", () => {
    expect(edgeLightStrength(0, -1, 0)).toBeCloseTo(1);
    expect(edgeLightStrength(0, -1, 90)).toBeCloseTo(0);
    expect(innerLightStrength(0, -1, "near", 0)).toBeCloseTo(1);
    expect(innerLightStrength(-1, 0, "near", 90)).toBeCloseTo(1);
    expect(buildEdgeHighlightPaths(160, 48, 24, 90)).not.toEqual(buildEdgeHighlightPaths(160, 48, 24, 0));
    expect(buildInnerShadePaths(160, 48, 24, 90)).not.toEqual(buildInnerShadePaths(160, 48, 24, 0));
    expect(buildEdgeHighlightPaths(160, 48, 24, 360)).toEqual(buildEdgeHighlightPaths(160, 48, 24, 0));
    expect(buildInnerShadePaths(160, 48, 24, 360)).toEqual(buildInnerShadePaths(160, 48, 24, 0));
  });

  it.each([0, 37, 90, 180, 270, 360, -90])(
    "aligns rim maxima, inner light and CSS glow at %s degrees",
    degrees => {
      const light = glassLightDirection(degrees);
      const near = [-light.x, -light.y] as const;
      const far = [light.x, light.y] as const;
      const tangent = [-light.y, light.x] as const;
      expect(edgeLightStrength(...near, degrees)).toBeCloseTo(1);
      expect(edgeLightStrength(...far, degrees)).toBeCloseTo(0.84);
      expect(edgeLightStrength(...tangent, degrees)).toBeCloseTo(0);
      expect(innerLightStrength(...near, "near", degrees)).toBeCloseTo(1);
      expect(innerLightStrength(...far, "far", degrees)).toBeCloseTo(0.84);
      const gradient = light.cssAngle * Math.PI / 180;
      expect(Math.sin(gradient)).toBeCloseTo(light.x);
      expect(-Math.cos(gradient)).toBeCloseTo(light.y);
    },
  );

  it("retains the old far-side dimming", () => {
    expect(edgeLightStrength(0, 1, 37) / edgeLightStrength(0, -1, 37)).toBeCloseTo(0.84);
    expect(edgeLightStrength(1, 0, 37) / edgeLightStrength(-1, 0, 37)).toBeCloseTo(0.84);
  });

  it.each([[48, 48, 24], [160, 48, 24], [117.6, 55.2, 28], [240, 400, 24]])(
    "keeps finite, closed bands inside a %sx%s shell",
    (width, height, radius) => {
      const { top, bottom } = buildEdgeHighlightPaths(width, height, radius);
      expect(top).toHaveLength(3);
      expect(bottom).toHaveLength(3);
      for (const path of [...top, ...bottom]) {
        expect(path.endsWith(" Z")).toBe(true);
        expect(path).not.toMatch(/NaN|Infinity/);
        for (const pair of path.matchAll(/(-?\d+\.\d+),(-?\d+\.\d+)/g)) {
          expect(Number(pair[1])).toBeGreaterThanOrEqual(0);
          expect(Number(pair[1])).toBeLessThanOrEqual(width);
          expect(Number(pair[2])).toBeGreaterThanOrEqual(0);
          expect(Number(pair[2])).toBeLessThanOrEqual(height);
        }
      }
    },
  );

  it("does not construct paths for hidden or empty surfaces", () => {
    expect(buildEdgeHighlightPaths(0, 48, 24)).toEqual({ top: [], bottom: [] });
  });
});
