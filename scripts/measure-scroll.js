// Playwright CLI run-code entry point for the production preview. Use a
// browser wheel gesture to include compositor scrolling and pointer hits.
async page => {
  const url = new URL(page.url());
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("Open a local preview first");
  const tab = await page.context().newPage();
  const cdp = await tab.context().newCDPSession(tab);
  const events = [];
  let tracing = false;
  cdp.on("Tracing.dataCollected", ({ value }) => {
    for (const e of value) {
      if (e.name === "PipelineReporter" || e.name === "scroll-begin" || e.name === "scroll-end") events.push(e);
    }
  });

  try {
    // The local Vite preview has no Vercel image transform endpoint.
    await tab.route(url.origin + "/_vercel/image?*", route => {
      const path = new URL(route.request().url()).searchParams.get("url");
      const image = new URL(path || "/", url);
      if (image.origin !== url.origin || !image.pathname.startsWith("/images/")) return route.abort();
      return route.continue({ url: image.href });
    });
    await tab.setViewportSize({ width: 1440, height: 900 });
    await tab.emulateMedia({ reducedMotion: "no-preference" });
    await tab.mouse.move(360, 460);
    await tab.goto(url.origin);
    await tab.waitForSelector('.hero-orbit__capsule-glass[data-glass-optics="lit"]');
    await tab.waitForTimeout(1500);
    const distance = await tab.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    if (distance < 1000) throw new Error("Expected a scrollable homepage");
    const results = [];
    for (const direction of ["first", "return", "repeat", "fast-return", "fast"]) {
      const speed = direction.startsWith("fast") ? 7200 : 1200;
      events.length = 0;
      await cdp.send("Tracing.start", {
        categories: "-*,disabled-by-default-devtools.timeline.frame,blink.user_timing",
        transferMode: "ReportEvents",
      });
      tracing = true;
      await tab.waitForTimeout(180);
      const before = await tab.evaluate(() => {
        performance.mark("scroll-begin");
        return scrollY;
      });
      await cdp.send("Input.synthesizeScrollGesture", {
        x: 360, y: 460, yDistance: direction.endsWith("return") ? distance : -distance,
        speed, gestureSourceType: "mouse", preventFling: true,
      });
      const after = await tab.evaluate(() => {
        performance.mark("scroll-end");
        return scrollY;
      });
      await tab.waitForTimeout(250);
      const complete = new Promise(resolve => cdp.once("Tracing.tracingComplete", resolve));
      await cdp.send("Tracing.end");
      await complete;
      tracing = false;
      const start = events.find(e => e.name === "scroll-begin");
      const end = events.find(e => e.name === "scroll-end");
      if (!start || !end) throw new Error("Missing scroll trace markers");
      const frames = new Set();
      const states = {};
      for (const e of events) {
        const r = e.args?.frame_reporter;
        if (!r || e.pid !== start.pid || e.ts < start.ts || e.ts >= end.ts) continue;
        const key = [r.frame_source, r.frame_sequence, r.layer_tree_host_id].join("-");
        if (frames.has(key)) continue;
        frames.add(key);
        states[r.state] = (states[r.state] || 0) + 1;
      }
      if (!frames.size || Math.abs(after - before) < distance * 0.95) throw new Error("Incomplete scroll trace");
      results.push({ direction, speed, before, after, seconds: (end.ts - start.ts) / 1e6, states });
      await tab.waitForTimeout(450);
    }
    const cards = await tab.evaluate(() => ({
      count: document.querySelectorAll(".showcase-card").length,
      webgl: document.querySelectorAll('.showcase-card[data-glass-renderer="webgl"], .showcase-card [data-glass-renderer="webgl"]').length,
      liveMaterials: document.querySelectorAll(".material-grid [data-glass-renderer]").length,
      staticMaterials: [...document.querySelectorAll(".material-preview img")].filter(img =>
        img.complete && img.naturalWidth > 0 && !img.closest("article").querySelector("canvas") &&
        !img.closest("article").shadowRoot?.querySelector("canvas")
      ).length,
      images: [...document.querySelectorAll(".showcase-card__scene")].map(img => img.naturalWidth),
      dpr: devicePixelRatio,
    }));
    if (cards.liveMaterials !== 0 || cards.staticMaterials !== 6 || cards.webgl !== 1 ||
        cards.images.length !== 1 || cards.images.includes(0)) {
      throw new Error("Incomplete card rendering " + JSON.stringify(cards));
    }
    return { cards, results };
  } finally {
    if (tracing) await cdp.send("Tracing.end").catch(() => {});
    await cdp.detach();
    await tab.close();
  }
}
