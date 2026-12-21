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
  const mirror = tab.getByRole("switch", { name: "Mirror backdrop" });
  const slider = tab.getByRole("slider", { name: "Backdrop zoom" });
  const light = tab.getByRole("tab", { name: "Light" });
  const dark = tab.getByRole("tab", { name: "Dark" });
  const toast = tab.locator("[data-sonner-toast] .adoption-toast");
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
  const geometry = () => stage.evaluate(host => [...host.querySelectorAll(".adoption-samples .glass-surface")].map(node => {
    const { x, y, width, height } = node.getBoundingClientRect();
    return [x, y, width, height].map(Math.round).join(",");
  }).join("/"));
  const checkParts = async () => {
    check(await stage.evaluate(host => {
      const parts = host.querySelectorAll('[data-slot="switch-thumb"], [data-slot="slider-thumb"], [role="tab"][aria-selected="true"]');
      if (parts.length !== 4 || host.querySelector('[role="tab"][aria-selected="false"] .glass-surface')) return false;
      return [...parts].every(part => {
        const lens = part.querySelector(':scope > .glass-surface[aria-hidden="true"]');
        if (!lens || part.closest(".glass-surface") || getComputedStyle(lens).pointerEvents !== "none") return false;
        const a = part.getBoundingClientRect(), b = lens.getBoundingClientRect();
        return ["x", "y", "width", "height"].every(key => Math.abs(a[key] - b[key]) < 1);
      });
    }), "A glass surface is missing, wraps the control or no longer fits its part");
    check(await slider.evaluate(node => getComputedStyle(node.parentElement).transform === "none"),
      "Radix transform isolates the CSS luminosity fill and shadow");
  };
  const waitForToasts = async (css, count) => {
    await tab.waitForFunction(({ css, count }) => {
      const rows = document.querySelectorAll("[data-sonner-toast]");
      return rows.length === count && [...rows].every(row => {
        const lens = row.querySelector(".adoption-toast");
        if (!lens?.offsetHeight || row.getAnimations().some(a => a.playState === "running")) return false;
        return css ? !lens.dataset.glassOptics && !!lens.querySelector('[data-glass-paint="shell"]')
          : lens.dataset.glassOptics === "lit" && !lens.querySelector(".glass-kit-paint");
      });
    }, { css, count });
    if (count) check((await toast.first().innerText()).endsWith(css ? "CSS fallback" : "WebGL 2"),
      "Incorrect Sonner renderer label");
  };
  const dismissFront = async (css, count) => {
    for (let remaining = count; remaining > 0; remaining--) {
      await toast.first().getByRole("button", { name: "Dismiss notification" }).click();
      await waitForToasts(css, remaining - 1);
    }
  };
  try {
    tab.setDefaultTimeout(6000);
    await tab.setViewportSize({ width: 1440, height: 900 });
    await tab.goto(url.origin + "/adoption");
    await ready(false);
    const original = await input.elementHandle();
    // A full-size slot inserted inside the padded grid used to add its
    // vertical padding to its height on every ResizeObserver callback.
    check((await stage.boundingBox()).height === 900, "Foreground projection changed the section height");
    await input.fill("Test scene");
    await tab.getByRole("checkbox").click();
    await light.click();
    await ready(false);
    const initial = await geometry();
    for (const css of [false, true]) {
      if (css) await toggle.click();
      await ready(css);
      check(initial === await geometry(), "Changing renderer moved a control");
      check(await original.evaluate(n => n.isConnected && n.value === "Test scene"), "Input remounted or reset");
      check(await tab.getByRole("checkbox").isChecked(), "Lost grid setting");
      check(await tab.getByRole("tab", { name: "Light", selected: true }).count(), "Lost theme");
      check(await tab.locator('[data-slot="card-title"]').textContent() === "Test scene", "Card is stale");

      await checkParts();
      const knob = mirror.locator(".glass-surface");
      const start = (await knob.boundingBox()).x;
      await mirror.click();
      await tab.waitForFunction(({ node, start }) => node.getBoundingClientRect().x > start + 24,
        { node: await knob.elementHandle(), start });
      check(await mirror.isChecked(), "Switch did not move independently of Fallback Only");
      await checkParts();
      await mirror.press("Space");
      await tab.waitForFunction(({ node, start }) => Math.abs(node.getBoundingClientRect().x - start) < 0.5,
        { node: await knob.elementHandle(), start });
      const thumb = slider.locator(".glass-surface");
      const left = (await thumb.boundingBox()).x;
      await slider.press("ArrowRight");
      check((await thumb.boundingBox()).x > left, "Slider thumb did not move with the keyboard");
      await slider.press("ArrowLeft");

      // Sample the real surface on the first visible frame of the fade.
      const [first] = await Promise.all([
        tab.waitForFunction(() => {
          const row = document.querySelector("[data-sonner-toast]");
          if (!row || !Number(getComputedStyle(row).opacity)) return false;
          return row.querySelector(".adoption-toast").dataset.glassOptics || "css";
        }),
        button("Show toast").click(),
      ]);
      check(await first.jsonValue() === (css ? "css" : "lit"), "Wrong renderer during Sonner entry");
      await waitForToasts(css, 1);
      check((await toast.textContent()).includes("Test scene"), "Missing Sonner content");
      await light.press("ArrowLeft");
      await dark.locator(".glass-surface").waitFor();
      await ready(css);
      await checkParts();
      check(await toast.getAttribute("data-glass-mode") === "dark", "Toast lost the active material mode");
      await dark.press("ArrowRight");
      await light.locator(".glass-surface").waitFor();
      await ready(css);
      await button("Show toast").click();
      await button("Show toast").click();
      await waitForToasts(css, 3);
      const spacing = () => toast.evaluateAll(nodes => {
        const [front, middle] = nodes.map(n => n.getBoundingClientRect());
        return (front.y - middle.y) / middle.height;
      });
      const collapsed = await spacing();
      check(collapsed > 0 && collapsed < 1, "Sonner cards did not stack");
      await toast.first().hover();
      await tab.locator('[data-sonner-toast][data-expanded="true"]').first().waitFor();
      await waitForToasts(css, 3);
      check(await spacing() >= 1, "Hover failed to expand the stack");
      const middle = await toast.nth(1).elementHandle();
      await toast.nth(1).getByRole("button", { name: "Dismiss notification" }).click();
      await waitForToasts(css, 2);
      check(!await middle.evaluate(n => n.isConnected), "Dismissed the wrong toast");
      await toggle.click();
      await waitForToasts(!css, 2);
      await dismissFront(!css, 2);
      await toggle.click();
      await ready(css);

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
    await checkParts();
    await button("Stripes").scrollIntoViewIfNeeded();
    await button("Stripes").click();
    await button("Choose material").click();
    await tab.locator('.adoption-popover [data-glass-optics="lit"]').waitFor();
    await tab.keyboard.press("Escape");
    check(await tab.evaluate(() => scrollY > 0 && document.documentElement.scrollWidth === innerWidth),
      "Unexpected mobile overflow or scroll reset");
    await tab.emulateMedia({ reducedMotion: "reduce" });
    await button("Show toast").click();
    await waitForToasts(false, 1);
    await button("Show toast").click();
    await waitForToasts(false, 2);
    await dismissFront(false, 2);
    await tab.addInitScript(() => { delete WebGL2RenderingContext.prototype.texElementSubImage2D; });
    await tab.reload();
    await tab.locator(".refraction-banner").waitFor();
    await ready(true);
    await checkParts();
    await input.fill("CSS preview");
    check(await tab.locator('[data-slot="card-title"]').textContent() === "CSS preview", "CSS controls inactive");
    check(!errors.length, errors.join("\n"));
    return { faces: 8, portals: ["Sonner", "Dialog", "Popover"], zoom, automaticFallback: true };
  } finally {
    await tab.close();
  }
}
