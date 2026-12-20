// Chromium Playwright CLI on the local playground. DOM positions can stay
// fixed even if a compositor frame loses the text or presents it twice.
async page => {
  const { hostname, origin } = new URL(page.url());
  if (!["localhost", "127.0.0.1"].includes(hostname)) throw new Error("Use a local playground");
  const tab = await page.context().newPage();
  const cdp = await tab.context().newCDPSession(tab);
  try {
    await tab.setViewportSize({ width: 1024, height: 810 });
    await tab.goto(origin + "/customize");
    const panel = tab.locator('.dialkit-panel-wrapper[data-glass-optics="lit"]');
    await panel.waitFor({ timeout: 6000 });
    await tab.evaluate(() => document.fonts.ready);
    const title = panel.locator(".dialkit-folder-title-root");
    const depth = panel.getByRole("slider", { name: "Bevel depth (px)", exact: true });
    const frames = [];
    cdp.on("Page.screencastFrame", ({ data, sessionId }) => {
      frames.push(data);
      void cdp.send("Page.screencastFrameAck", { sessionId });
    });
    const results = [];
    for (const kind of ["select", "preset"]) {
      const trigger = panel.locator(".dialkit-" + kind + "-trigger").first();
      const menu = tab.locator(".dialkit-" + kind + "-dropdown:popover-open");
      await trigger.hover();
      await tab.waitForTimeout(350);
      // Both regions are outside the menu shadow and pointer highlight.
      const regions = await Promise.all([title.boundingBox(), depth.boundingBox()]);
      frames.length = 0;
      await cdp.send("Page.startScreencast", { format: "png", maxWidth: 1024, everyNthFrame: 1 });
      try {
        await tab.waitForTimeout(180);
        if (!frames.length) throw new Error("Missing baseline");
        await trigger.click();
        await menu.and(tab.locator('[data-glass-optics="lit"]')).waitFor({ timeout: 3500 });
        await tab.waitForTimeout(400);
        const opened = frames.length;
        await tab.keyboard.press("Escape");
        await menu.waitFor({ state: "hidden" });
        await tab.waitForTimeout(350);
        if (opened < 3 || frames.length <= opened) throw new Error("Missing menu transition frames");
      } finally {
        await cdp.send("Page.stopScreencast");
      }
      const peak = await tab.evaluate(async ({ frames, regions }) => {
        const ctx = new OffscreenCanvas(innerWidth, innerHeight).getContext("2d", { willReadFrequently: true });
        const peak = regions.map(() => 0);
        let baseline;
        for (const png of frames) {
          const blob = await (await fetch("data:image/png;base64," + png)).blob();
          const image = await createImageBitmap(blob);
          ctx.drawImage(image, 0, 0, innerWidth, innerHeight);
          image.close();
          const samples = regions.map(r => ctx.getImageData(r.x, r.y, r.width, r.height).data);
          baseline ??= samples;
          samples.forEach((pixels, index) => {
            let drift = 0, bright = 0;
            for (let i = 0; i < pixels.length; i += 4) {
              drift += Math.abs(pixels[i] - baseline[index][i]);
              if (pixels[i] > 142) bright++;
            }
            if (bright < 20) throw new Error("Missing panel text in region " + index);
            peak[index] = Math.max(peak[index], drift / (pixels.length / 4));
          });
        }
        return peak.map(value => Number(value.toFixed(2)));
      }, { frames, regions });
      if (peak.some(value => value > 2)) throw new Error(kind + " changed the panel text " + peak);
      results.push({ kind, frames: frames.length, peak });
    }
    return results;
  } finally {
    await cdp.detach();
    await tab.close();
  }
}
