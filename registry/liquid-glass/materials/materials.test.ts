import { describe, expect, it } from "vitest";
import {
  normalizeGlassMaterialOverrides,
  normalizeGlassMaterialParams,
  resolveGlassMaterial,
  type GlassMaterialParams,
} from "./materials";

describe("glass material presets", () => {
  it("resolves every physical preset from the versioned registry", () => {
    expect(resolveGlassMaterial("ultraThin")).toMatchObject({
      blur: 6,
      tint: 0.06,
    });
    expect(resolveGlassMaterial("thin")).toMatchObject({
      blur: 6,
      tint: 0.1,
    });
    expect(resolveGlassMaterial("regular")).toMatchObject({
      blur: 6,
      tint: 0.14,
    });
    expect(resolveGlassMaterial("thick")).toMatchObject({
      blur: 6,
      tint: 0.24,
    });
    expect(resolveGlassMaterial("ultraThick")).toMatchObject({
      blur: 6,
      tint: 0.38,
    });
  });

  it("inherits semantic recipes from their physical base", () => {
    const navigation = resolveGlassMaterial("navigation");
    const control = resolveGlassMaterial("control");
    const panel = resolveGlassMaterial("panel");

    for (const material of [navigation, control, panel]) {
      expect(material).toEqual({ blur: 3, tint: 0.67, fill: "#262626" });
    }
    expect(resolveGlassMaterial("selectionPressed")).toMatchObject({
      blur: 0,
      tint: 0.06,
      fill: "#f4f7ff",
    });
  });
});

describe("glass material modes and overrides", () => {
  it("uses the light kit paint and the selected preset's blur", () => {
    expect(resolveGlassMaterial("regular", "light")).toEqual({ blur: 6, fill: "#f8f8f8", tint: 0.2 });
    expect(resolveGlassMaterial("navigation", "light")).toEqual({ blur: 3, fill: "#f8f8f8", tint: 0.2 });
  });

  it("applies call-site overrides after the light transform", () => {
    const material = resolveGlassMaterial(
      { preset: "thin", tint: 0.18, fill: "#dce8ff" },
      "light",
    );

    expect(material.tint).toBe(0.18);
    expect(material.fill).toBe("#dce8ff");
    expect(material.blur).toBeCloseTo(6);
  });

  it("uses regular as the base for an override-only object", () => {
    expect(resolveGlassMaterial({ tint: 0.25 })).toEqual({
      ...resolveGlassMaterial("regular"),
      tint: 0.25,
    });
  });
});

describe("glass material validation", () => {
  it("normalizes tint bounds and color casing", () => {
    const regular = resolveGlassMaterial("regular");
    const normalized = normalizeGlassMaterialParams({
      ...regular,
      tint: -1,
      fill: "#AAbbCC",
    });

    expect(normalized.tint).toBe(0);
    expect(normalized.fill).toBe("#aabbcc");
  });

  it("rejects unknown names, keys, non-finite values and malformed colors", () => {
    expect(() => resolveGlassMaterial({ scale: 2 } as never)).toThrow('Unknown glass material parameter "scale"');
    expect(() => resolveGlassMaterial("unknown" as never)).toThrow(
      'Unknown glass material preset "unknown"',
    );
    expect(() =>
      normalizeGlassMaterialOverrides({ mystery: 1 }),
    ).toThrow('Unknown glass material parameter "mystery"');
    expect(() =>
      normalizeGlassMaterialParams({
        ...resolveGlassMaterial("regular"),
        blur: Number.NaN,
      }),
    ).toThrow('Glass material "blur" must be a finite number');
    expect(() =>
      normalizeGlassMaterialParams({
        ...resolveGlassMaterial("regular"),
        fill: "white",
      }),
    ).toThrow('Glass material "fill" must use #RRGGBB');
  });

  it("returns immutable, independent resolved objects", () => {
    const first = resolveGlassMaterial("regular");
    const second = resolveGlassMaterial("regular");

    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(second)).toBe(true);
    expect(first).not.toBe(second);
    expect(() => {
      (first as GlassMaterialParams).tint = 0.9;
    }).toThrow();
    expect(second.tint).toBe(0.14);
  });
});
