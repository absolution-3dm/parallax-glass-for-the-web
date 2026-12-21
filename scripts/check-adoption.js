// Run in a native Chrome session with scripts/glass-chrome.json.
async page => {
  const url = new URL(page.url());
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("Use the local playground");
  const tab = await page.context().newPage();
  const errors = [];
  tab.on("pageerror", error => errors.push(error.message));
  tab.on("console", message => {
    if (message.text().includes("Using CSS glass")) errors.push(message.text());
  });
  const check = (ok, reason) => { if (!ok) throw new Error(reason); };
  const button = name => tab.getByRole("button", { name, exact: true });
  const toggle = tab.getByRole("switch", { name: "Fallback Only" });
  const slider = tab.getByRole("slider", { name: "Backdrop zoom" });
  const input = tab.getByRole("textbox");
  const stage = tab.locator(".adoption-stage");
  const ready = async css => {
    await tab.waitForFunction(css => {
      const faces = document.querySelectorAll('.adoption-stage [data-glass-backdrop="true"]');
      return faces.length === 8 && [...faces].every(node => css
        ? !node.dataset.glassOptics && node.querySelector('[data-glass-paint="lens"] .glass-kit-luminosity')
        : node.dataset.glassOptics === "lit" && !node.querySelector(".glass-kit-paint"));
    }, css);
    await tab.mouse.move(8, 90);
    await tab.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  };
  const geometry = () => stage.evaluate(host => [...host.querySelectorAll(".glass-surface")].map(node => {
    const { x, y, width, height } = node.getBoundingClientRect();
    return [x, y, width, height].map(Math.round).join(",");
  }).join("/"));
  try {
    tab.setDefaultTimeout(6000);
    await tab.setViewportSize({ width: 1440, height: 900 });
    await tab.goto(url.origin + "/adoption");
    await ready(false);
    const initial = await geometry();
    const original = await input.elementHandle();
    // A full-size slot inserted inside the padded grid used to add its
    // vertical padding to its height on every ResizeObserver callback.
    check((await stage.boundingBox()).height === 900, "Foreground projection changed the section height");
    await input.fill("Test scene");
    await tab.getByRole("checkbox").click();
    await tab.getByRole("tab", { name: "Light" }).click();
    for (const css of [false, true]) {
      if (css) await toggle.click();
      await ready(css);
      check(initial === await geometry(), "Changing renderer moved a control");
      check(await original.evaluate(n => n.isConnected && n.value === "Test scene"), "Input remounted or reset");
      check(await tab.getByRole("checkbox").isChecked(), "Lost grid setting");
      check(await tab.getByRole("tab", { name: "Light", selected: true }).count(), "Lost theme");
      check(await tab.locator('[data-slot="card-title"]').textContent() === "Test scene", "Card is stale");

      await button("Choose material").click();
      const paint = css ? ' [data-glass-paint="shell"]' : ' [data-glass-optics="lit"]';
      await tab.locator(".adoption-popover" + paint).waitFor();
      await tab.locator(".adoption-presets button").filter({ hasText: "thick" }).click();
      await button("View code").click();
      await tab.locator(".adoption-dialog" + paint).waitFor();
      const code = await tab.locator(".adoption-dialog code").textContent();
      check(code.includes('material="thick"') && code.includes('materialMode="light"') &&
        code.includes(css ? 'quality="css"' : 'quality="high"'), "Dialog lost material or renderer");
      await tab.keyboard.press("Escape");
      await tab.locator(".adoption-dialog").waitFor({ state: "detached" });
      await tab.waitForFunction(n => document.activeElement === n, await button("View code").elementHandle());
    }

    await toggle.click();
    await ready(false);
    await button("Reset samples").click();
    await tab.setViewportSize({ width: 390, height: 720 });
    await ready(false);
    const thumb = await slider.boundingBox();
    const x = thumb.x + thumb.width / 2, y = thumb.y + thumb.height / 2;
    await tab.mouse.move(x, y);
    await tab.mouse.down();
    await tab.mouse.move(x + 42, y, { steps: 8 });
    await tab.mouse.up();
    const zoom = Number(await slider.getAttribute("aria-valuenow"));
    check(zoom > 140, "Slider drag after resize failed");
    await button("Stripes").scrollIntoViewIfNeeded();
    await button("Stripes").click();
    await button("Choose material").click();
    await tab.locator('.adoption-popover [data-glass-optics="lit"]').waitFor();
    await tab.keyboard.press("Escape");
    check(await tab.evaluate(() => scrollY > 0 && document.documentElement.scrollWidth === innerWidth),
      "Unexpected mobile overflow or scroll reset");
    await tab.addInitScript(() => { delete WebGL2RenderingContext.prototype.texElementSubImage2D; });
    await tab.reload();
    await tab.locator(".refraction-banner").waitFor();
    await ready(true);
    await input.fill("CSS preview");
    check(await tab.locator('[data-slot="card-title"]').textContent() === "CSS preview", "CSS controls inactive");
    check(!errors.length, errors.join("\n"));
    return { faces: 8, portals: ["Dialog", "Popover"], zoom, automaticFallback: true };
  } finally {
    await tab.close();
  }
}
