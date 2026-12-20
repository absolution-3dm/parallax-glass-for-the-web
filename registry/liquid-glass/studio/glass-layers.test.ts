import { expect, it } from "vitest";
import { createGlassBounds } from "./glass-bounds";
import { previewDamage } from "./glass-layers";
import { resolveSettings } from "./studio-settings";

const material = resolveSettings({ shadowFactor: 0, shadowY: 0, blurRadius: 1, reflectionReach: 0 });

function scene(...left: number[]) {
  const bounds = createGlassBounds();
  bounds.count = left.length;
  left.forEach((x, i) => bounds.rects.set([x, 20, 50, 40], i * 4));
  return { bounds, previous: bounds.rects.slice() };
}

it("propagates a displaced ray within the base draw, without extending the shadow of a stationary neighbor", () => {
  const { bounds, previous } = scene(10, 70, 135, 500);
  const passes = [{ slots: [0, 1, 2] }, { slots: [3] }];
  const split = previewDamage(bounds, previous, passes, 1, 1, material, 120, 1);
  expect(split?.resume).toBe(2);
  expect(split?.separate.right).toBeCloseTo(60 + 40 * Math.SQRT1_2 + 2);
  // A projected neighbor can reach the original control from much farther.
  bounds.faceSizes[2] = 25;
  expect(previewDamage(bounds, previous, passes, 1, 1, material, 120, 1)?.separate.right).toBeGreaterThan(135);
});

it("does not forward an old shadow or a pointer handoff across an intervening lens", () => {
  const { bounds, previous } = scene(10, 600, 300);
  const passes = [{ slots: [0, 1] }, { slots: [2] }];
  expect(previewDamage(bounds, previous, passes, 1, 3, material, 40, 1)).toBeUndefined();
  previous[0] = 215;
  const shadow = { ...material, shadowExpand: 4, shadowFactor: 10 };
  expect(previewDamage(bounds, previous, passes, 1, 1, shadow, 40, 1)).toBeUndefined();
});

it("resumes at a surviving input or rebuilds the full chain if that input was overwritten", () => {
  const { bounds, previous } = scene(10, 490, 400, 310, 220);
  const passes = [0, 1, 2, 3, 4].map(slot => ({ slots: [slot] }));
  const damage = (reach: number) => previewDamage(bounds, previous, passes, 4, 1, material, reach, 1);
  expect(damage(110)).toMatchObject({ resume: 5, stack: undefined });
  expect(damage(170)).toMatchObject({ resume: 4, stack: { left: 220, right: 270 } });
  expect(damage(260)).toMatchObject({ resume: 3, stack: { left: 220, right: 360 } });
  expect(damage(350)).toMatchObject({ resume: 1, stack: { left: 220, right: 540 } });
});
