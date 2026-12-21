// Playwright CLI on the local landing page. The strip belongs to the same
// live content as the text, so a blank backing shows up as a visible gap.
// Keep this check separate from the compositor timing probe.
async page => {
  const { hostname, origin } = new URL(page.url());
  if (!["localhost", "127.0.0.1"].includes(hostname)) throw new Error("Use a local playground");
  const tab = await page.context().newPage();
  const cdp = await tab.context().newCDPSession(tab);
  try {
    await tab.route(origin + "/_vercel/image?*", route => {
      const src = new URL(route.request().url()).searchParams.get("url");
      const image = new URL(src || "/", origin);
      if (image.origin !== origin || !image.pathname.startsWith("/images/")) return route.abort();
      return route.continue({ url: image.href });
    });
    const results = [];
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      await tab.setViewportSize({ width, height });
      await tab.goto(origin + "/");
      await tab.waitForSelector('.opening [data-glass-optics="lit"]', { timeout: 6500 });
      const bar = width === 1440
        ? await tab.locator('.site-nav-glass[data-glass-optics="lit"]').boundingBox({ timeout: 6500 }) : null;
      if (width === 1440 && !bar) throw new Error("Missing desktop navigation");
      const center = bar && bar.y + bar.height / 2;
      await tab.addStyleTag({ content: `
        main > :not(.opening) { position: relative; }
        main > :not(.opening)::after, .opening-grid::after {
          content: ""; position: absolute; top: 0; bottom: 0; left: 2px; width: 8px;
          background: #0f0; z-index: 10; pointer-events: none;
        }
        @media (min-width: 1000px) {
          .site-nav-links { opacity: 0; }
          main > :not(.opening)::before, .opening-grid::before {
            content: ""; position: absolute; inset: 0 15%; z-index: 10; pointer-events: none;
            background: linear-gradient(135deg, red 25%, blue 25% 50%, red 50% 75%, blue 75%)
              0 0 / 300px 300px;
          }
        }
      ` });
      await tab.waitForTimeout(600);
      const distance = await tab.evaluate(() => {
        const main = document.querySelector("main");
        const roots = [main, ...main.children].map(node => node.shadowRoot).filter(Boolean);
        const layers = roots.flatMap(root => [...root.querySelectorAll("canvas")]);
        if (!layers.length) throw new Error("Missing foreground layers");
        let switches = 0, resets = 0;
        const observer = new MutationObserver(records => {
          for (const record of records) {
            if (record.type === "attributes") resets++;
            else if ([...record.addedNodes, ...record.removedNodes].some(n =>
              n instanceof HTMLCanvasElement || n instanceof HTMLSlotElement)) switches++;
          }
        });
        for (const root of roots) observer.observe(root, {
          subtree: true, childList: true, attributes: true, attributeFilter: ["width", "height"],
        });
        window.checkSurfaces = () => ({
          switches, resets,
          stable: layers.every(layer => layer.isConnected && layer.width && layer.height) &&
            document.querySelector(".landing").dataset.glassRenderer === "webgl",
        });
        return document.documentElement.scrollHeight - innerHeight;
      });
      const samples = [];
      const capture = ({ data, sessionId }) => {
        samples.push(data);
        void cdp.send("Page.screencastFrameAck", { sessionId });
      };
      cdp.on("Page.screencastFrame", capture);
      await cdp.send("Page.startScreencast", {
        format: "png", maxWidth: 720, maxHeight: 700, everyNthFrame: 2,
      });
      try {
        for (const speed of [1200, 7200]) {
          for (const direction of [-1, 1]) {
            await cdp.send("Input.synthesizeScrollGesture", {
              x: width / 4, y: 460, yDistance: direction * distance, speed,
              gestureSourceType: "mouse", preventFling: true,
            });
            await tab.waitForTimeout(160);
            const [top, first] = await tab.evaluate(() => [scrollY, document.querySelector(".opening").getBoundingClientRect().top]);
            if (Math.abs(top - (direction < 0 ? distance : 0)) > 2 || Math.abs(first + top) > 1) {
              throw new Error("Incomplete scroll");
            }
          }
        }
      } finally {
        await cdp.send("Page.stopScreencast");
        cdp.off("Page.screencastFrame", capture);
      }
      // Decode in batches so the DevTools transport stays bounded.
      let maxGap = 0, maxError = 0;
      const positions = new Set();
      for (let i = 0; i < samples.length; i += 12) {
        const batch = await tab.evaluate(async ({ frames, center }) => {
          let max = 0;
          const offsets = [];
          // A 45-degree stripe shifts horizontally one pixel per pixel of
          // scroll. Compare one period through the flat face with the same
          // pattern outside the bar. Phase survives the glass blur and tint.
          function phase(row, outside) {
            const scale = row.width / innerWidth;
            const period = Math.round(300 * scale);
            let cos = 0, sin = 0;
            for (let i = 0; i < period; i++) {
              const shift = outside ? (i < period / 2 ? -period : period) : 0;
              const x = Math.round((row.width - period) / 2) + i + shift;
              const color = row.data[x * 4] - row.data[x * 4 + 2];
              const angle = 2 * Math.PI * i / period;
              cos += color * Math.cos(angle);
              sin += color * Math.sin(angle);
            }
            if (Math.hypot(cos, sin) < 20 * period) throw new Error("Missing navigation stripes");
            return Math.atan2(sin, cos) * 300 / (2 * Math.PI);
          }
          for (const frame of frames) {
            const bytes = Uint8Array.from(atob(frame), c => c.charCodeAt(0));
            const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
            const ctx = new OffscreenCanvas(1, bitmap.height).getContext("2d");
            ctx.drawImage(bitmap, -Math.round(6 * bitmap.width / innerWidth), 0);
            const { data } = ctx.getImageData(0, 0, 1, bitmap.height);
            const start = Math.round(bitmap.height * 108 / innerHeight);
            if (center) {
              const line = new OffscreenCanvas(bitmap.width, 1).getContext("2d");
              line.drawImage(bitmap, 0, -Math.floor(center * bitmap.height / innerHeight));
              const row = line.getImageData(0, 0, bitmap.width, 1);
              const page = phase(row, true);
              const delta = Math.abs(phase(row, false) - page);
              offsets.push([Math.round(page), Math.min(delta, 300 - delta)]);
            }
            bitmap.close();
            let gap = 0;
            for (let row = start * 4; row < data.length; row += 4) {
              gap = data[row + 1] > 180 && data[row] < 60 && data[row + 2] < 60 ? 0 : gap + 1;
              max = Math.max(max, gap);
            }
          }
          return { max, offsets };
        }, { frames: samples.slice(i, i + 12), center });
        maxGap = Math.max(maxGap, batch.max);
        for (const [position, error] of batch.offsets) {
          positions.add(position);
          maxError = Math.max(maxError, error);
        }
      }
      const result = { width, ...await tab.evaluate(() => window.checkSurfaces()), frames: samples.length, maxGap };
      if (center) {
        result.positions = positions.size;
        result.maxError = +maxError.toFixed(2);
        if (positions.size < 8 || maxError > 1) throw new Error("Navigation scroll alignment " + JSON.stringify(result));
      }
      // Allow a few antialiased rows at fractional section boundaries.
      if (!result.stable || result.resets || result.switches || result.frames < 20 || maxGap > 3) {
        throw new Error("Scroll continuity " + JSON.stringify(result));
      }
      results.push(result);
    }
    return results;
  } finally {
    await cdp.detach();
    await tab.close();
  }
}
