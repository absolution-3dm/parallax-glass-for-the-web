// Playwright CLI probe for a dedicated local tab. Counts submitted work
// across all WebGL passes, including offscreen filters and foreground blends.
async page => {
  const url = new URL(page.url());
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("Use the local playground");
  const results = {};
  try {
    for (const [path, selectors] of [
      ["/customize", [".customizer-action", ".dialkit-select-trigger", ".customizer-preview__glass"]],
      ["/", [".hero-cta", ".site-nav-link"]],
    ]) {
      await page.mouse.move(6, 190);
      await page.goto(new URL(path, url).href);
      await page.waitForSelector('[data-glass-optics="lit"]');
      await page.waitForTimeout(1950);
      await page.evaluate(() => {
        const canvas = document.querySelector('[data-glass-layout="viewport"]')?.shadowRoot?.querySelector("canvas[content]:not([inert])") ??
          document.querySelector(".customizer-preview canvas[content], [data-glass-viewport] canvas[content]:not([inert])");
        const hero = document.querySelector(".hero .scene-art > canvas");
        let start = performance.now(), draws = 0, pixels = 0, uploads = 0, uploaded = 0;
        for (const layer of hero ? [canvas, hero] : [canvas]) {
          const gl = layer?.getContext("webgl2");
          if (!gl || document.hidden) throw new Error("Expected a visible WebGL stage");
          let viewport = gl.getParameter(gl.VIEWPORT), box = gl.getParameter(gl.SCISSOR_BOX);
          let clipped = gl.isEnabled(gl.SCISSOR_TEST);
          const observe = (method, record) => {
            const original = gl[method];
            gl[method] = function (...args) {
              record(...args);
              return original.apply(this, args);
            };
          };
          observe("viewport", (...args) => { viewport = args; });
          observe("scissor", (...args) => { box = args; });
          observe("enable", cap => { if (cap === gl.SCISSOR_TEST) clipped = true; });
          observe("disable", cap => { if (cap === gl.SCISSOR_TEST) clipped = false; });
          observe("drawArrays", () => {
            const rect = clipped ? box : viewport;
            pixels += rect[2] * rect[3];
            draws++;
          });
          observe("texElementSubImage2D", (...args) => {
            uploaded += args[5].width * args[5].height;
            uploads++;
          });
          observe("texSubImage2D", (...args) => {
            if (args.length === 7) uploaded += args[6].width * args[6].height;
            else uploaded += args[4] * args[5];
            uploads++;
          });
        }
        window.takePointerSample = () => {
          const now = performance.now();
          const sample = { ms: Math.round(now - start), draws, drawMP: Math.round(pixels / 1e6),
            uploads, uploadMP: Math.round(uploaded / 1e6) };
          start = now;
          draws = pixels = uploads = uploaded = 0;
          return sample;
        };
      });
      const sample = async ms => {
        if (ms) await page.waitForTimeout(ms);
        return page.evaluate(() => window.takePointerSample());
      };
      results[path] = { idle: await sample(500) };
      for (const selector of selectors) {
        const b = await page.locator(selector).first().boundingBox();
        if (!b) throw new Error("Missing control " + selector);
        const x = b.x + b.width / 2, y = b.y + b.height / 2;
        await sample();
        await page.mouse.move(x - 25, y);
        const hover = await sample(520);
        const still = await sample(400);
        await page.mouse.move(x + 25, y, { steps: 24 });
        const move = await sample(260);
        await page.mouse.down();
        const press = await sample(550);
        results[path][selector] = { hover, still, move, press };
        await page.mouse.move(6, 190);
        await page.mouse.up();
        await page.waitForTimeout(680);
      }
    }
    return results;
  } finally {
    await page.mouse.up();
    await page.goto(url.href);
  }
}
