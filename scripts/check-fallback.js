// Run in a dedicated native Chrome tab with scripts/glass-chrome.json.
async page => {
  const url = new URL(page.url());
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("Use the local playground");
  // A screenshot after the lens becomes lit misses the first native paint.
  // Read the shadow band on all four sides before the next upload replaces it.
  await page.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype;
    const draw = proto.drawArrays;
    proto.drawArrays = function (...args) {
      const result = draw.apply(this, args);
      const canvas = this.canvas;
      if (canvas.getRootNode?.().host?.matches(".customizer-layout") &&
          !this.getParameter(this.FRAMEBUFFER_BINDING)) {
        proto.drawArrays = draw;
        const gl = this;
        const pixel = new Uint8Array(4);
        const lens = document.querySelector(".customizer-preview__glass").getBoundingClientRect();
        const rect = canvas.getBoundingClientRect();
        const dx = lens.width / 2 + 20, dy = lens.height / 2 + 20;
        window.firstShadow = [[0, dy], [0, -dy], [dx, 0], [-dx, 0]].map(([x, y]) => {
          const u = (lens.left + lens.width / 2 + x - rect.left) / rect.width;
          const v = (rect.bottom - lens.top - lens.height / 2 - y) / rect.height;
          gl.readPixels(Math.floor(u * canvas.width), Math.floor(v * canvas.height), 1, 1,
            gl.RGBA, gl.UNSIGNED_BYTE, pixel);
          return Array.from(pixel);
        });
      }
      return result;
    };
  });
  await page.goto(new URL("/customize", url).href);
  const panel = page.locator(".dialkit-panel-inner");
  const lens = page.locator(".customizer-preview__glass");
  const folder = name => panel.locator(".dialkit-folder:not(.dialkit-folder-root)").filter({
    has: page.getByRole("button", { name, exact: true }),
  });
  const slider = (name, scope = panel) => scope.getByRole("slider", { name, exact: true });
  const check = (ok, message) => { if (!ok) throw new Error(message); };
  const set = async (name, value, scope) => {
    const track = slider(name, scope);
    await track.press("Enter", { timeout: 2500 });
    const field = track.locator("input");
    await field.fill(String(value), { timeout: 1600 });
    await field.press("Enter");
    await page.waitForTimeout(150);
  };
  const toggle = async (name, value) => {
    await panel.getByRole("radiogroup", { name }).getByRole("radio", { name: value }).click({ timeout: 2500 });
    await page.mouse.move(5, 90);
    await page.waitForTimeout(400);
  };
  const geometry = () => lens.evaluate(node => {
    const style = getComputedStyle(node);
    const { x, y, width, height } = node.getBoundingClientRect();
    return [x, y, width, height, style.borderRadius, style.cornerShape].join(",");
  });
  const blur = () => lens.evaluate(n => getComputedStyle(n.querySelector(".glass-kit-paint"), "::before").backdropFilter);
  try {
    await page.waitForSelector('.customizer-preview__glass[data-glass-optics="lit"]');
    const firstShadow = await page.evaluate(() => window.firstShadow);
    check(firstShadow?.every(([r, g, b, a]) => a === 255 && Math.min(r, g, b) < 230),
      "Missing or white first-frame shadow: " + JSON.stringify(firstShadow));
    await set("Radius (px)", 90);
    await set("Bevel depth (px)", 26);
    await set("Refractive index", 2.45);
    const before = await geometry();
    const live = await page.evaluateHandle(() => ({
      preview: document.querySelector(".customizer-preview__glass"),
      panel: document.querySelector(".dialkit-panel-inner"),
      image: document.querySelector(".customizer-preview__scene"),
    }));
    const preserved = () => live.evaluate(({ preview, panel, image }) =>
      preview.isConnected && panel.isConnected && image.isConnected && document.querySelectorAll("[data-glass-root]").length === 1);
    await toggle("Fallback only", "On");
    check(await geometry() === before, "Lens moved or changed contour");
    check(await preserved(), "Switching to CSS remounted the page");
    const profile = node => {
      const s = getComputedStyle(node);
      return [s.borderRadius, s.cornerShape, s.backdropFilter, s.getPropertyValue("--glass-rim-width")];
    };
    const [, shape, filter, rim] = await page.locator(".customizer-panel .dialkit-panel-wrapper").evaluate(profile);
    check(filter.includes("blur(3.333") && filter.includes("saturate(1.1)") && Number(rim) > 0,
      "Panel lost its Studio fallback");
    for (const trigger of ["preset-trigger", "select-trigger", "image-control", "color-swatch"]) {
      await panel.locator(".dialkit-" + trigger).first().click({ timeout: 2500 });
      const popup = page.locator(".glass-shell:popover-open").filter({ has: page.locator(".glass-shell__paint[data-glass-studio]") });
      await popup.waitFor({ timeout: 2500 });
      const [radius, corner, sample] = await popup.evaluate(profile);
      check(radius === "16px" && corner === shape && sample.includes("blur(6.333"), "Inconsistent popup: " + trigger);
      await page.keyboard.press("Escape");
      await popup.waitFor({ state: "hidden", timeout: 2500 });
    }
    const headers = panel.locator(".dialkit-folder:not(.dialkit-folder-root) > .dialkit-folder-header");
    check(await headers.count() === 10 && await headers.evaluateAll(nodes => nodes.every(header =>
      header.parentElement.dataset.open === "true" && header.querySelectorAll(":scope > .customizer-info").length === 1)),
      "Expected every section open with one help button");
    const disabled = await panel.locator("[inert][aria-disabled=true]").evaluateAll(nodes =>
      nodes.map(node => node.getAttribute("aria-label") || node.parentElement.querySelector("span").textContent));
    for (const label of ["Bevel depth (px)", "Refractive index", "Backdrop distance", "Ray spread (%)", "Color separation",
      "Blur at rim", "Strength (%)", "Rim width (px)", "Sample distance (px)", "Extra brightness"]) {
      check(disabled.includes(label), "Enabled in CSS: " + label);
    }
    const aligned = await panel.locator(".customizer-info").evaluateAll(buttons => buttons.every(button => {
      const label = button.parentElement.querySelector(".dialkit-slider-label, .dialkit-labeled-control-label, .dialkit-folder-title");
      return Math.abs(button.getBoundingClientRect().left - label.getBoundingClientRect().right) < 2;
    }));
    check(aligned, "Info button is not next to its label");
    const info = panel.getByRole("button", { name: "About Bevel depth (px)" });
    await info.hover({ timeout: 2500 });
    const tip = page.locator('[role=tooltip]');
    await tip.waitFor({ timeout: 2500 }).catch(() => { throw new Error("Bevel hover did not open help"); });
    check((await tip.innerText()).includes("Requires WebGL"), "Missing help");
    await page.keyboard.press("Escape");
    await tip.waitFor({ state: "hidden" });
    await info.focus();
    await tip.waitFor({ timeout: 2500 }).catch(() => { throw new Error("Bevel focus did not open help"); });
    await page.keyboard.press("Escape");
    const beforeBlur = await lens.screenshot();
    await set("Fallback blur (px)", 5);
    check((await blur()).includes("blur(5px)"), "Manual blur ignored");
    check(!beforeBlur.equals(await lens.screenshot()), "Backdrop filter did not change the rendered glass");
    await set("Background blur (px)", 42);
    check((await blur()).includes("blur(7px)"), "DPR-adjusted blur did not follow the lens");
    const glow = folder("Edge glow");
    const help = glow.getByRole("button", { name: "About Edge glow" });
    await help.click({ timeout: 2500 });
    await tip.waitFor({ timeout: 2500 }).catch(() => { throw new Error("Edge glow click did not open help"); });
    check((await tip.innerText()).includes("entire rim") && await glow.getAttribute("data-open") === "true",
      "Opening section help toggled the folder or showed the wrong text");
    await page.keyboard.press("Escape");
    check(await slider("Strength (%)", glow).count() === 1, "Disabled glow along with reflections");
    const toggleGlow = glow.getByRole("button", { name: "Edge glow", exact: true });
    await toggleGlow.click();
    check(await glow.getAttribute("data-open") === "false", "Folder cannot collapse");
    await toggleGlow.click();
    await page.waitForTimeout(400);
    await set("Offset X (px)", 16);
    await set("Offset Y (px)", 12);
    const shadow = lens.locator(".glass-studio-shadow g[transform]");
    check(await shadow.getAttribute("transform") === "translate(16 -12)", "Shadow offset changed");
    await set("Strength (%)", 0, folder("Shadow"));
    check(await shadow.count() === 0, "Residual shadow at zero");
    await panel.getByRole("button", { name: "View JSX" }).click({ timeout: 2500 });
    const dialog = page.getByRole("dialog", { name: "Preview JSX" });
    await dialog.waitFor({ timeout: 2500 });
    const jsx = await dialog.locator("code").textContent();
    check(jsx.includes("refThickness: 26") && jsx.includes('<GlassRoot settings={settings} quality="css">') &&
      !/LiquidGlassStage|backdrop=/.test(jsx), "Stale preview or renderer in exported JSX");
    for (const [name, file] of [["Download GlassPreview.tsx", "GlassPreview.tsx"], ["Download settings JSON", "glass-studio.json"]]) {
      const [download] = await Promise.all([
        page.waitForEvent("download", { timeout: 3000 }), dialog.getByRole("button", { name }).click(),
      ]);
      check(download.suggestedFilename() === file && !await download.failure(), "Download failed: " + file);
    }
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await toggle("Fallback only", "Off");
    await page.waitForSelector('.customizer-preview__glass[data-glass-optics="lit"]', { timeout: 5000 });
    check(await slider("Bevel depth (px)").getAttribute("aria-valuenow") === "26", "Lost bevel depth");
    check(await slider("Refractive index").getAttribute("aria-valuenow") === "2.45", "Lost refraction setting");
    check(await slider("Refractive index").isEnabled(), "WebGL controls did not unlock");
    check(await lens.getAttribute("data-glass-optics") === "lit", "WebGL did not resume");
    check(await preserved(), "Resuming WebGL remounted the page");
    return { firstShadow, disabled, geometry: before };
  } finally {
    await page.reload();
  }
}
