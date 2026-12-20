// Per viewport, in auto quality only. Use the planned passes even when a
// particular frame reuses some of them. A resolution change evicts the cache.
export function createViewportBudget() {
  let width = 0, height = 0, target = 2, density = 2;
  let last = -Infinity, count = 0, late = 0, elapsed = 0, smooth = 0;

  function reset() {
    density = target;
    last = -Infinity;
    count = late = elapsed = smooth = 0;
  }

  function ratio(w: number, h: number, dpr: number, passes: number) {
    // Two million pixels for up to two passes. Give deeper stacks a
    // smaller backing texture while keeping small labels legible.
    const pixels = 4_000_000 / Math.max(2, passes);
    // Keep native CSS resolution until sustained pressure is observed.
    const limit = Math.min(2, dpr, Math.max(1, Math.sqrt(pixels / (w * h))));
    if (width !== w || height !== h || target !== limit) {
      width = w;
      height = h;
      target = limit;
      reset();
    }
    return density;
  }

  // Input frequency describes demand, not load. Only use draw timestamps
  // to separate gestures. Measure how soon the browser could run another
  // frame after each draw, even if the next input arrives much later.
  function sample(start: number, frameMs: number) {
    const gap = start - last;
    if (gap < 4) return;
    last = start;
    if (gap > 100 || frameMs > 100) {
      count = late = elapsed = smooth = 0;
      return;
    }
    elapsed += Math.min(50, frameMs);
    if (frameMs >= 24) late++;
    if (++count < 12) return;
    const mean = elapsed / count;
    const pressured = late >= 6 && mean >= 24;
    count = late = elapsed = 0;

    // Reduce after one slow window. Require six smooth windows for
    // each step back up. Skip the cost of reallocating on the next paint.
    smooth = mean <= 18.5 ? smooth + 1 : 0;
    if (pressured && density > 0.8) density = Math.max(0.8, density * 0.875);
    else if (smooth >= 6 && density < target) density = Math.min(target, density + 0.125);
    else return;
    smooth = 0;
    last = -Infinity;
  }

  return { ratio, sample, reset, get reduced() { return density < target; } };
}
