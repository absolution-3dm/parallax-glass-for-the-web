// Run with Playwright CLI against a local Vite dev server at DPR 2.
// Export the standalone artwork without any card border or HTML label.
async page => {
  const url = new URL(page.url());
  if (!["127.0.0.1", "localhost"].includes(url.hostname)) throw new Error("Open the local dev server first");
  for (const [width, height, suffix] of [[348, 298, ""], [562, 286, "-wide"]]) {
    await page.setViewportSize({ width, height });
    for (const name of ["pointer", "dispersion", "reflections", "refraction", "splay", "blur"]) {
      await page.goto(url.origin + "/scripts/material-previews/?" + name);
      await page.waitForSelector('[data-glass-optics="lit"]', { timeout: 5000 });
      await page.evaluate(async () => {
        if (devicePixelRatio !== 2) throw new Error("Use scripts/glass-chrome.json");
        await Promise.all([...document.images].map(image => image.decode()));
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      await page.screenshot({ path: `output/playwright/${name}${suffix}.png`, scale: "device" });
    }
  }
}
