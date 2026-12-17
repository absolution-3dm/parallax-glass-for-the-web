// Run in a dedicated Playwright CLI tab opened on the local /customize page.
async page => {
  const url = new URL(page.url());
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("Use the local playground");
  await page.goto(new URL("/customize", url).href);
  const panel = page.locator(".dialkit-panel-inner");
  await page.waitForSelector('.dialkit-panel-inner[data-glass-optics="lit"]');
  const icon = panel.locator(".dialkit-panel-icon").first();
  if (await panel.getAttribute("data-collapsed") === "true") await icon.click();
  const settle = () => panel.evaluate(async node => {
    await Promise.allSettled(node.getAnimations().map(animation => animation.finished));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await settle();
  await page.evaluate(() => {
    const canvas = document.querySelector(".customizer-preview canvas[content]");
    const gl = canvas.getContext("webgl2");
    const panel = document.querySelector(".dialkit-panel-inner");
    const uniform = gl.uniform4fv;
    const samples = [];
    let submitted;
    gl.uniform4fv = function (location, values) {
      // Last nonempty geometry in the closed-menu scene belongs to the
      // panel. The other vec4 arrays hold normalized colours.
      if (values.length === 32 && values[2] > 1) submitted = values.slice(0, 4);
      uniform.call(this, location, values);
    };
    function measure() {
      if (!submitted) return;
      const rect = panel.getBoundingClientRect(), stage = canvas.getBoundingClientRect();
      const actual = [rect.x - stage.x, rect.y - stage.y, rect.width, rect.height];
      samples.push({ width: rect.width, error: Math.max(...actual.map((x, i) => Math.abs(submitted[i] - x))) });
      submitted = null;
    }
    canvas.addEventListener("paint", measure);
    window.takePanelFrames = () => samples.splice(0);
    window.finishPanelCheck = () => {
      canvas.removeEventListener("paint", measure);
      delete gl.uniform4fv;
      delete window.takePanelFrames;
      delete window.finishPanelCheck;
    };
  });

  // A whileTap spring alone passes a long-press check but skips quick clicks.
  const passes = [];
  try {
    for (const hold of [0, 120, 0]) {
      for (const opening of [false, true]) {
        const box = await icon.boundingBox();
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { delay: opening ? hold : 0 });
        await settle();
        const frames = await page.evaluate(() => window.takePanelFrames());
        const end = frames.at(-1)?.width;
        const moving = frames.filter(frame => frame.width > 45 && frame.width < 275);
        if (moving.length < 2 || !(opening ? end >= 279 : end <= 43) || frames.some(frame => frame.error > 0.1)) {
          throw new Error("Panel animation skipped or lens diverged: " + JSON.stringify({ opening, hold, frames }));
        }
        passes.push(frames);
      }
    }
  } finally {
    await page.evaluate(() => window.finishPanelCheck());
  }
  const frames = passes.flat();
  const error = Math.max(...frames.map(frame => frame.error));
  await panel.evaluate(node => { node.scrollTop = 174; });
  await settle();
  const pinned = await panel.evaluate(node => {
    const header = node.querySelector(".dialkit-panel-header");
    const rows = node.querySelector(".dialkit-folder-root > .dialkit-folder-content");
    const sharp = node.querySelector("#customizer-header-blur feOffset");
    return [getComputedStyle(header), getComputedStyle(header, "::before")].every(style =>
      style.backgroundColor === "rgba(0, 0, 0, 0)" && style.filter === "none"
    ) && getComputedStyle(rows).filter.includes("customizer-header-blur") &&
      Math.abs(rows.getBoundingClientRect().top + Number(sharp.getAttribute("y")) - header.getBoundingClientRect().bottom) < 1;
  });
  if (!pinned) throw new Error("The header must blur only the rows behind it");
  await panel.evaluate(node => { node.scrollTop = 0; });
  await settle();
  await panel.locator(".dialkit-select-trigger").first().click();
  const dropdown = page.locator('.dialkit-select-dropdown[data-glass-optics="lit"]');
  await dropdown.waitFor();
  if (await dropdown.evaluate(node => getComputedStyle(node).backdropFilter !== "none")) {
    throw new Error("A CSS filter obscures the GPU lens");
  }
  await page.keyboard.press("Escape");
  return { passes: passes.length, frames: frames.length, maxErrorPx: error };
}
