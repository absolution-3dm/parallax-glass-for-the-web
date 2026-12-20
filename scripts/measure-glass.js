// Playwright CLI run-code entry point. See docs/glass-refraction.md.
// Run in a dedicated local Chrome tab with a 1440 x 900 viewport at DPR 2.
async page => {
  const url = new URL(page.url());
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("Open a local playground first");
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  const metrics = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics
    .map(({ name, value }) => [name, value]));

  async function measure(mode, milliseconds) {
    const start = await metrics();
    const data = await page.evaluate(async ({ mode, milliseconds }) => {
      const canvas = document.querySelector(".hero .scene-art > canvas") ??
        document.querySelector('[data-glass-layout="viewport"]')?.shadowRoot?.querySelector("canvas[content]:not([inert])") ??
        document.querySelector("[data-glass-viewport] canvas[content]:not([inert])");
      const gl = canvas?.getContext("webgl2");
      if (!gl || document.hidden || devicePixelRatio !== 2) throw new Error("Expected a visible 2x WebGL stage");
      const original = {};
      const frames = [];
      let draws = 0, uploads = 0, vectors = 0, steps = 0, maxStep = 0, previous;
      function observe(method, record) {
        original[method] = gl[method];
        gl[method] = function (...args) {
          record(...args);
          return original[method].apply(this, args);
        };
      }
      // Read the submitted geometry, since both CSS-only changes and rAF
      // callbacks can happen without a frame reaching the renderer.
      let panes;
      observe("uniform4fv", (_, values) => {
        vectors++;
        // The bottom stage contains both CTAs and one pane, followed by
        // four single-pane stages. Colour arrays never have a pixel width.
        if (values.length !== 32 || values[2] <= 1) return;
        if (values[10] > 1) panes = [values[9]];
        else if (panes) panes.push(values[1]);
        if (panes?.length !== 5) return;
        const y = panes;
        panes = undefined;
        if (previous) {
          for (let i = 0; i < y.length; ++i) maxStep = Math.max(maxStep, Math.abs(previous[i] - y[i]));
        }
        previous = y;
        steps++;
      });
      observe("texElementSubImage2D", () => uploads++);
      observe("texSubImage2D", () => uploads++);
      const area = gl.drawingBufferWidth * gl.drawingBufferHeight;
      let offscreen = false, clipped = false, clipArea = area, viewportPixels = 0;
      observe("enable", cap => { if (cap === gl.SCISSOR_TEST) clipped = true; });
      observe("disable", cap => { if (cap === gl.SCISSOR_TEST) clipped = false; });
      observe("scissor", (_x, _y, w, h) => { clipArea = w * h; });
      observe("bindFramebuffer", (_, buffer) => { offscreen = !!buffer; });
      observe("drawArrays", () => {
        draws++;
        if (!offscreen) {
          viewportPixels += clipped ? clipArea : area;
          frames.push(performance.now());
        }
      });
      const orbit = document.querySelector(".hero-orbit__root");
      const rect = orbit.getBoundingClientRect();
      const start = performance.now();
      try {
        if (mode === "hover") {
          await new Promise(resolve => {
            function move(now) {
              const t = now - start;
              orbit.dispatchEvent(new PointerEvent("pointermove", {
                bubbles: true, isPrimary: true, pointerType: "mouse",
                clientX: rect.left + rect.width / 2 + 140 * Math.sin(t * 0.007),
                clientY: rect.top + rect.height / 2,
              }));
              if (t < milliseconds) requestAnimationFrame(move);
              else resolve();
            }
            requestAnimationFrame(move);
          });
        } else {
          await new Promise(resolve => setTimeout(resolve, milliseconds));
        }
      } finally {
        for (const method of Object.keys(original)) delete gl[method];
      }
      const seconds = (performance.now() - start) / 1000;
      const gaps = frames.slice(1).map((t, i) => t - frames[i]).sort((a, b) => a - b);
      return {
        seconds, steps, maxStep, draws, uploads, vectors, viewportDraws: frames.length,
        viewportRedrawPercent: frames.length ? +(100 * viewportPixels / (frames.length * area)).toFixed(2) : 0,
        updatesPerSecond: +(steps / seconds).toFixed(2),
        p95SubmissionGapMs: gaps.length ? +gaps[Math.floor(0.95 * gaps.length)].toFixed(2) : null,
        error: gl.getError(),
      };
    }, { mode, milliseconds });
    const end = await metrics();
    const cpuMsPerSecond = {};
    for (const name of ["ScriptDuration", "RecalcStyleDuration", "LayoutDuration", "TaskDuration"]) {
      cpuMsPerSecond[name] = +((end[name] - start[name]) * 1000 / data.seconds).toFixed(2);
    }
    return { ...data, cpuMsPerSecond };
  }

  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.mouse.move(5, 180);
    await page.goto(url.origin);
    await page.waitForSelector('.hero-orbit__capsule-glass[data-glass-optics="lit"]');
    await page.waitForTimeout(2200);
    const material = await page.evaluate(() => {
      const shells = [...document.querySelectorAll('.hero [data-glass-optics="lit"]')];
      return {
        shells: shells.length,
        cssLayers: shells.filter(shell => shell.querySelector(".glass-kit-paint, .glass-pointer-highlight")).length,
        filters: shells.filter(shell => getComputedStyle(shell).backdropFilter !== "none").length,
      };
    });
    const idle = await measure("idle", 5600);
    const hover = await measure("hover", 2400);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.waitForTimeout(800);
    const reduced = await measure("reduced", 1000);
    return { material, idle, hover, reduced };
  } finally {
    await page.emulateMedia({ reducedMotion: null });
    await cdp.detach();
  }
}
