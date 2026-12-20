// Run with Playwright CLI on the local playground. RAF timings describe
// callback cadence. Draw rectangles include intermediate passes and blur.
// Neither quantity measures presented FPS, GPU time or power consumption.
async page => {
  const url = new URL(page.url());
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("Use the local playground");
  const viewport = { width: 1280, height: 800 };
  const context = await page.context().browser().newContext({ viewport, deviceScaleFactor: 2 });
  try {
    const tab = await context.newPage();
    await tab.goto(url.origin + "/auto#depth");
    await tab.waitForSelector('.ad-document[data-glass-renderer="webgl"]', { timeout: 5500 });
    for (const label of ["Toggle Details", "Stress test"]) {
      await tab.getByRole("button", { name: label, exact: true }).click({ timeout: 2500 });
    }
    await tab.mouse.move(5, 405);
    await tab.waitForSelector('.ad-document[data-glass-total="12"][data-glass-active="12"]', { timeout: 3500 });
    await tab.evaluate(() => document.fonts.ready);
    const results = { viewport, dpr: 2 };
    for (const mode of ["auto", "high", "overlap"]) {
      const quality = mode === "high" ? "high" : "auto";
      await tab.getByLabel("Rendering quality").selectOption(quality, { timeout: 2500 });
      if (mode === "overlap") await tab.getByRole("button", { name: "Overlap samples" }).click();
      results[mode] = await tab.evaluate(async quality => {
        const host = document.querySelector(".ad-document");
        const canvas = host.shadowRoot.querySelector("canvas");
        const gl = canvas.getContext("webgl2");
        const panel = document.querySelector("#ad-details");
        const panels = [...document.querySelectorAll("body > .ad-portal")];
        if (!gl || document.hidden || devicePixelRatio !== 2 || innerWidth !== 1280 || innerHeight !== 800 ||
            panels.length !== 3 || panels.some(node => !node.querySelector('[data-glass-optics="lit"]') ||
              +node.style.zIndex > +panel.style.zIndex)) throw new Error("Expected three lit panels with Details in front");

        const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
        const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
        const round = value => Math.round(value * 100) / 100;
        const position = step => {
          const theta = step * Math.PI / 18;
          panel.style.left = Math.round(670 + 96 * Math.sin(theta)) + "px";
          panel.style.top = Math.round(290 + 60 * Math.cos(theta)) + "px";
        };
        const scroll = step => window.scrollTo({ top: 12 * step, behavior: "instant" });
        position(0);
        scroll(0);
        await wait(500);
        if (quality === "high" && canvas.width !== 2560) throw new Error("High quality did not reach 2x");

        let viewport = gl.getParameter(gl.VIEWPORT), box = gl.getParameter(gl.SCISSOR_BOX);
        let clipped = gl.isEnabled(gl.SCISSOR_TEST);
        let draws = 0, pixels = 0, uploads = 0;
        const restore = [];
        function observe(name, record) {
          const descriptor = Object.getOwnPropertyDescriptor(gl, name);
          const method = gl[name];
          gl[name] = function (...args) {
            record(...args);
            return method.apply(this, args);
          };
          restore.push(() => {
            if (descriptor) Object.defineProperty(gl, name, descriptor);
            else delete gl[name];
          });
        }
        async function measure(update) {
          for (let i = 1; i <= 8; i++) {
            await frame();
            update(i);
          }
          let prior = await frame();
          draws = pixels = uploads = 0;
          const times = [], ratios = [];
          for (let i = 9; i <= 44; i++) {
            update(i);
            const time = await frame();
            times.push(time - prior);
            ratios.push(canvas.width / innerWidth);
            prior = time;
          }
          if (!draws || !canvas.isConnected || gl.isContextLost() || document.hidden ||
              host.dataset.glassActive !== "12") throw new Error("Lost the WebGL workload");
          times.sort((a, b) => a - b);
          const updates = times.length;
          const percentile = p => round(times[Math.ceil(updates * p) - 1]);
          return {
            updates, rafP50Ms: percentile(.5), rafP95Ms: percentile(.95),
            drawsPerUpdate: round(draws / updates), drawMPPerUpdate: round(pixels / (updates * 1e6)),
            uploads, ratioRange: [round(Math.min(...ratios)), round(Math.max(...ratios))],
          };
        }
        try {
          observe("viewport", (...args) => { viewport = args; });
          observe("scissor", (...args) => { box = args; });
          observe("enable", cap => { if (cap === gl.SCISSOR_TEST) clipped = true; });
          observe("disable", cap => { if (cap === gl.SCISSOR_TEST) clipped = false; });
          observe("drawArrays", () => {
            const [x, y, w, h] = viewport;
            if (clipped) {
              const [sx, sy, sw, sh] = box;
              pixels += Math.max(0, Math.min(x + w, sx + sw) - Math.max(x, sx)) *
                Math.max(0, Math.min(y + h, sy + sh) - Math.max(y, sy));
            } else pixels += w * h;
            draws++;
          });
          for (const name of ["texElementSubImage2D", "texSubImage2D"]) observe(name, () => uploads++);
          const move = await measure(position);
          position(0);
          await wait(250);
          const scrolling = await measure(scroll);
          if (scrollY !== 528) throw new Error("Page failed to scroll");
          await wait(250);
          draws = 0;
          await wait(400);
          return { layers: +host.dataset.glassPlanes, move, scrolling, idleDraws400ms: draws };
        } finally {
          for (const undo of restore.reverse()) undo();
        }
      }, quality);
    }
    // Sparse inputs leave many frames free. Compare them to actual
    // submission delays, without changing the renderer or its clock.
    results.slowInput = await tab.evaluate(async () => {
      const host = document.querySelector(".ad-document");
      const panel = document.querySelector("#ad-details");
      const canvas = host.shadowRoot.querySelector("canvas");
      const gl = canvas.getContext("webgl2");
      const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
      const ratio = () => +host.dataset.glassRatio;
      const original = gl.drawArrays;
      const update = async (steps, spacing) => {
        const scales = new Set([ratio()]);
        for (let i = 0; i < steps; i++) {
          panel.style.left = 220 + i * 4 + "px";
          for (let j = 0; j < spacing; j++) await frame();
          scales.add(ratio());
        }
        return [...scales];
      };
      await wait(650);
      const baseline = ratio();
      const everyOtherRAF = await update(36, 2);
      const everyFourthRAF = await update(24, 4);
      let pressure;
      try {
        // The background copy and refraction can target the same display
        // buffer. Inject just one stall per update, even with both draws.
        let stalled = false;
        gl.drawArrays = function (...args) {
          original.apply(this, args);
          if (!stalled && !gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING)) {
            stalled = true;
            requestAnimationFrame(() => { stalled = false; });
            const end = performance.now() + 28;
            while (performance.now() < end) {}
          }
        };
        pressure = await update(44, 1);
      } finally {
        delete gl.drawArrays;
      }
      await wait(750);
      return { baseline, everyOtherRAF, everyFourthRAF, pressure, settled: ratio() };
    });
    const { baseline, everyOtherRAF, everyFourthRAF, pressure, settled } = results.slowInput;
    if ([...everyOtherRAF, ...everyFourthRAF].some(value => value !== baseline) ||
        Math.min(...pressure) >= baseline || settled !== baseline) {
      throw new Error("Unexpected quality adaptation " + JSON.stringify(results.slowInput));
    }
    return results;
  } finally {
    await context.close();
  }
}
