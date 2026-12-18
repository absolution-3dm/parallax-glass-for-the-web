// Run in a dedicated Playwright CLI tab opened on the local /customize page.
async page => {
  const url = new URL(page.url());
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("Use the local playground");
  await page.goto(new URL("/customize", url).href);
  const panel = page.locator(".dialkit-panel-inner");
  await page.waitForSelector('.dialkit-panel-inner[data-glass-optics="lit"]');
  const title = panel.locator(".dialkit-folder-title-root");
  if (await panel.locator(".dialkit-panel-icon").isVisible()) throw new Error("Unexpected close control");
  await title.click();
  await title.click({ delay: 120 });
  if (await panel.getAttribute("data-collapsed") === "true") throw new Error("Panel collapsed");
  const settle = () => panel.evaluate(async node => {
    await Promise.allSettled(node.getAnimations().map(animation => animation.finished));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await settle();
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
  const trigger = panel.locator(".dialkit-image-control");
  await trigger.evaluate(node => node.scrollIntoView({ block: "nearest" }));
  await settle();
  const positions = await trigger.evaluate(async node => {
    node.click();
    const positions = [];
    for (let i = 0; i < 18; i++) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      const popup = document.querySelector(".dialkit-image-popover:popover-open");
      if (!popup || Number(getComputedStyle(popup).opacity) === 0) continue;
      const rect = popup.getBoundingClientRect(), anchor = node.getBoundingClientRect();
      const gap = Math.max(rect.top - anchor.bottom, anchor.top - rect.bottom);
      if (Math.abs(gap - 8) > 1 || rect.right <= anchor.left || rect.left >= anchor.right)
        throw new Error("Wallpaper appeared off anchor");
      positions.push([rect.left, rect.top].join(","));
    }
    return positions;
  });
  if (new Set(positions).size !== 1) throw new Error("Wallpaper drifted or failed to open");
  await page.keyboard.press("Escape");
  return { wallpaperFrames: positions.length, position: positions[0] };
}
