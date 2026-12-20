// Run in a dedicated Playwright CLI tab opened on the local /customize page.
async page => {
  const url = new URL(page.url());
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("Use the local playground");
  await page.goto(new URL("/customize", url).href);
  const panel = page.locator(".dialkit-panel-inner");
  const rows = panel.locator(".dialkit-folder-root > .dialkit-folder-content");
  const glass = page.locator(".customizer-panel .dialkit-panel-wrapper");
  const lit = '[data-glass-optics="lit"]';
  const waitForGlass = () => page.locator(".customizer-panel .dialkit-panel-wrapper" + lit).waitFor({ timeout: 5000 });
  await waitForGlass();
  if (await page.locator("[data-glass-root]").count() !== 1 ||
      !await panel.evaluate(node => node.closest('.dialkit-root[data-mode="inline"]') !== null))
    throw new Error("Expected one automatic root and an inline panel");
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
  await rows.evaluate(node => { node.scrollTop = 174; });
  await settle();
  const pinned = await panel.evaluate(node => {
    const header = node.querySelector(".dialkit-panel-header");
    const rows = node.querySelector(".dialkit-folder-root > .dialkit-folder-content");
    return rows.scrollTop === 174 && node.scrollTop === 0 &&
      Math.abs(header.getBoundingClientRect().top - node.getBoundingClientRect().top) < 1 &&
      rows.getBoundingClientRect().top >= header.getBoundingClientRect().bottom - 1 &&
      getComputedStyle(rows).filter === "none";
  });
  if (!pinned) throw new Error("The settings must scroll independently below the header");
  await rows.evaluate(node => { node.scrollTop = 0; });
  await settle();
  await panel.locator(".dialkit-select-trigger").first().click();
  const dropdown = page.locator('.dialkit-select-dropdown[data-glass-optics="lit"]');
  await dropdown.waitFor();
  if (await dropdown.evaluate(node => getComputedStyle(node).backdropFilter !== "none")) {
    throw new Error("A CSS filter obscures the GPU lens");
  }
  await waitForGlass();
  await page.keyboard.press("Escape");
  await dropdown.waitFor({ state: "hidden" });
  for (const [button, popup] of [["preset-trigger", "preset-dropdown"], ["color-swatch", "color-popover"]]) {
    await panel.locator(".dialkit-" + button).first().click();
    const menu = page.locator(".dialkit-" + popup + ":popover-open" + lit);
    await menu.waitFor({ timeout: 3500 });
    await waitForGlass();
    if (await menu.evaluate(node => node.closest(".dialkit-panel-wrapper") !== null)) {
      throw new Error("Native popover entered the panel's drawable");
    }
    await page.keyboard.press("Escape");
    await menu.waitFor({ state: "hidden" });
  }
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
  await page.locator(".dialkit-image-popover:popover-open" + lit).waitFor({ timeout: 3500 });
  await waitForGlass();
  await page.keyboard.press("Escape");
  await page.mouse.move(6, 180);
  await panel.getByRole("button", { name: "View JSX" }).click();
  const dialog = page.getByRole("dialog", { name: "Preview JSX" });
  await dialog.locator(".glass-surface" + lit).waitFor({ timeout: 3500 });
  await waitForGlass();
  const code = await dialog.locator("code").textContent();
  if (!code.includes("<GlassRoot settings={settings}>") || /LiquidGlassStage|backdrop=/.test(code)) {
    throw new Error("View JSX does not use automatic refraction");
  }
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  const original = page.viewportSize();
  const lens = page.locator(".customizer-preview__glass");
  const drag = async (handle, target, dx, dy) => {
    const at = await handle.boundingBox();
    const start = await target.boundingBox();
    const x = at.x + at.width / 2, y = at.y + at.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 9 });
    await page.mouse.up();
    await settle();
    const end = await target.boundingBox();
    if (Math.abs(end.x - start.x - dx) > 1 || Math.abs(end.y - start.y - dy) > 1 ||
        await target.getAttribute("data-glass-optics") !== "lit") throw new Error("Drag lost the pointer or refraction");
  };
  try {
    await page.setViewportSize({ width: 1200, height: 780 });
    await waitForGlass();
    await rows.evaluate(node => { node.scrollTop = 120; });
    await settle();
    await drag(lens, lens, -135, 75);
    await drag(title, glass, -180, 4);
    if (await rows.evaluate(node => node.scrollTop) !== 120) throw new Error("Panel drag reset scroll");
    await page.setViewportSize({ width: 390, height: 844 });
    await waitForGlass();
    await settle();
    const preview = await lens.boundingBox(), controls = await glass.boundingBox();
    if (preview.x < 0 || preview.y + preview.height > controls.y ||
        controls.x < 0 || controls.x + controls.width > 390 || controls.y + controls.height > 844) {
      throw new Error("Preview or controls obscured at mobile width");
    }
  } finally {
    if (original) await page.setViewportSize(original);
  }
  return { wallpaperFrames: positions.length, position: positions[0] };
}
