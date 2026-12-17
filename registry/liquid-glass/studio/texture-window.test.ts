import { expect, it } from "vitest";
import { blurWindow, textureCapacity, textureWindow, type TextureWindow } from "./texture-window";

it("reuses the padded blur until scrolling exposes new rows and maps wraps back to the source", () => {
  const source = { top: 100, head: 70, rows: 100 };
  const start = blurWindow(source, undefined, 100, 30, 8);
  expect(start).toEqual({ top: 100, head: 70, rows: 46 });
  expect(blurWindow(source, start, 116, 30, 8)).toBe(start);
  const next = blurWindow(source, start, 132, 30, 8);
  expect(next).toEqual({ top: 130, head: 0, rows: 46 });
  const end = blurWindow(source, next, 170, 30, 8);
  expect(end).toEqual({ top: 154, head: 24, rows: 46 });
  expect(blurWindow(source, end, 100, 30, 8)).toEqual(start);
  expect(blurWindow({ ...source, head: 10 }, start, 100, 30, 8).head).toBe(10);
  expect(blurWindow(source, start, 100, 90, 8)).toBe(source);
});

it("bounds section caching by page length, device limits and the extra texture budget", () => {
  expect(textureCapacity(2880, 1800, 384, true, 9000, 16384)).toBe(6300);
  expect(textureCapacity(3840, 1920, 384, true, 9000, 16384) * 3840 * 4).toBeLessThanOrEqual(80 * 1024 ** 2);
  expect(textureCapacity(2880, 1800, 384, true, 9000, 4096)).toBe(4096);
  expect(textureCapacity(2880, 1800, 384, true, 2000, 16384)).toBe(2000);
  expect(textureCapacity(2880, 1800, 384, false, 9000, 16384)).toBe(2568);
});

it.each([false, true])("reuses exactly the overlapping rows across wraps and reversals (full window %s)", full => {
  const visible = 11, capacity = 17, page = 126;
  const texture = new Int32Array(capacity).fill(-1);
  let previous: TextureWindow | undefined;
  for (const y of [0, 1, 5, 10, 16, 23, 12, 7, 0, 74, 115, 111, 103, 42, 41, 46, 53, 61]) {
    const { window, bands } = textureWindow(previous, y, visible, capacity, page, full);
    expect(window.top).toBeLessThanOrEqual(y);
    expect(window.top + window.rows).toBeGreaterThanOrEqual(y + visible);
    expect(window.top + window.rows).toBeLessThanOrEqual(page);
    const common = previous ? Math.max(0, Math.min(previous.top + previous.rows, window.top + window.rows)
      - Math.max(previous.top, window.top)) : 0;
    expect(bands.reduce((n, b) => n + b.rows, 0)).toBe(window.rows - common);
    for (const band of bands) {
      expect(band.y + band.rows).toBeLessThanOrEqual(capacity);
      for (let i = 0; i < band.rows; i++) texture[band.y + i] = window.top + band.start + i;
    }
    for (let i = 0; i < window.rows; i++) {
      expect(texture[(window.head + i) % capacity]).toBe(window.top + i);
    }
    previous = window;
  }
});

it("extends an animated viewport for a wider blur without rereading the middle", () => {
  const initial = textureWindow(undefined, 520, 480, 720, 1600, false);
  expect(initial.bands).toEqual([{ start: 0, y: 0, rows: 480 }]);
  const next = textureWindow(initial.window, 520, 480, 720, 1600, true);
  expect(next.window.rows).toBe(720);
  expect(next.bands.reduce((sum, band) => sum + band.rows, 0)).toBe(240);
  expect(textureWindow(next.window, 520, 480, 720, 1600, true).bands).toEqual([]);
});

it("can split a return scroll at the hero boundary without rereading the grid", () => {
  const page = 8796, capacity = 6300, visible = 1800;
  const bottom = textureWindow(undefined, page - visible, visible, capacity, page, true);
  const grid = textureWindow(bottom.window, 2440, visible, capacity, page, true, 1800);
  expect(grid.window.top).toBe(1800);
  expect(grid.bands.reduce((rows, band) => rows + band.rows, 0)).toBe(696);
  const hero = textureWindow(grid.window, 1770, visible, capacity, page, true);
  expect(hero.window.top).toBe(0);
  expect(hero.bands.reduce((rows, band) => rows + band.rows, 0)).toBe(1800);
  // Even a stale boundary after a jump must leave every visible row covered.
  const jump = textureWindow(bottom.window, 50, visible, capacity, page, true, 1800);
  expect(jump.window.top).toBeLessThanOrEqual(50);
  expect(jump.window.top + jump.window.rows).toBeGreaterThanOrEqual(50 + visible);
});
