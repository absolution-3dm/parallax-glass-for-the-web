// Per viewport, in auto quality only. Use the planned passes even when a
// particular frame reuses some of them. A resolution change evicts the cache.
export function createViewportBudget() {
  let width = 0, height = 0, target = 2, density = 2;
  let last = -Infinity, count = 0, elapsed = 0, smooth = 0;

  function reset() {
    density = target;
    last = -Infinity;
    count = elapsed = smooth = 0;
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

  // Sample active paint cadence only. Coalesce duplicate notifications,
  // ignore idle gaps and limit the influence of an isolated long frame.
  function sample(time: number) {
    const interval = time - last;
    if (interval < 4) return;
    last = time;
    if (interval > 100) {
      count = elapsed = smooth = 0;
      return;
    }
    elapsed += Math.min(50, interval);
    if (++count < 12) return;
    const mean = elapsed / count;
    count = elapsed = 0;

    // Reduce after one slow window. Require six smooth windows for
    // each step back up. Skip the cost of reallocating on the next paint.
    smooth = mean <= 18.5 ? smooth + 1 : 0;
    if (mean >= 24 && density > 0.8) density = Math.max(0.8, density * 0.875);
    else if (smooth >= 6 && density < target) density = Math.min(target, density + 0.125);
    else return;
    smooth = 0;
    last = -Infinity;
  }

  return { ratio, sample, reset, get reduced() { return density < target; } };
}
