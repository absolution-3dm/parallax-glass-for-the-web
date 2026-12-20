import { describe, expect, it } from "vitest";
import { createViewportBudget } from "../registry/liquid-glass/studio/viewport-budget";

function viewport() {
  const budget = createViewportBudget();
  let now = 0;
  const read = () => budget.ratio(1280, 800, 1, 3);
  read();
  budget.sample(now, 16);
  return {
    ...budget,
    paint(ms: number, count = 1, frameMs = ms) {
      for (let i = 0; i < count; i++) budget.sample(now += ms, frameMs);
      return read();
    },
  };
}

describe("viewport auto quality", () => {
  it("budgets backing pixels by viewport size, device density and planned pass count", () => {
    const { ratio } = createViewportBudget();
    expect(ratio(390, 844, 3, 2)).toBe(2);
    expect(ratio(390, 844, 1.25, 2)).toBe(1.25);
    expect(ratio(1000, 1000, 2, 1)).toBeCloseTo(Math.SQRT2);
    expect(ratio(1000, 1000, 2, 2)).toBeCloseTo(Math.SQRT2);
    expect(ratio(1000, 1000, 2, 4)).toBe(1);
    expect(ratio(3840, 2160, 2, 3)).toBe(1);
    expect(ratio(3840, 2160, 2, 8)).toBe(1);
  });

  it("does not charge sparse updates for frames when nothing was requested", () => {
    const { paint } = viewport();
    expect(paint(33, 48, 16)).toBe(1);
    expect(paint(66, 48, 16)).toBe(1);
    expect(paint(90, 24, 12)).toBe(1);
    // Slow input must still be able to trigger backoff if each draw is expensive.
    expect(paint(66, 12, 32)).toBe(0.875);
  });

  it("ignores a few delayed callbacks mixed with otherwise smooth frames", () => {
    const { paint } = viewport();
    for (let i = 0; i < 5; i++) {
      paint(50, 3);
      expect(paint(16, 9)).toBe(1);
    }
  });

  it("ignores duplicate notifications, single stalls and idle periods between gestures", () => {
    const { paint } = viewport();
    paint(16, 11);
    expect(paint(95)).toBe(1);
    paint(30, 10);
    paint(0, 3);
    paint(2000);
    expect(paint(30, 11)).toBe(1);
    expect(paint(30)).toBe(0.875);
    expect(paint(2000, 10)).toBe(0.875);
  });

  it("backs off under sustained pressure, holds in the neutral band and recovers slowly", () => {
    const { paint } = viewport();
    expect(paint(33, 12)).toBe(0.875);
    expect(paint(33, 52)).toBe(0.8);
    expect(paint(200)).toBe(0.8);
    expect(paint(20, 72)).toBe(0.8);
    expect(paint(16, 71)).toBe(0.8);
    expect(paint(16)).toBe(0.925);
    expect(paint(16, 73)).toBe(1);
    expect(paint(16, 144)).toBe(1);
  });

  it("resets cadence on resize and discards pressure when leaving auto mode", () => {
    const { paint, ratio, reset } = viewport();
    expect(paint(34, 11)).toBe(1);
    expect(ratio(1300, 800, 1, 3)).toBe(1);
    expect(paint(34)).toBe(1);
    expect(paint(34, 13)).toBe(0.875);
    reset();
    expect(paint(34)).toBe(1);
  });
});
