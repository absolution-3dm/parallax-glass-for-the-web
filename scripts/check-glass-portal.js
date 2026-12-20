// Run with Playwright CLI against the local MVP with native drawables.
async page => {
  const { hostname, origin } = new URL(page.url());
  if (!["localhost", "127.0.0.1"].includes(hostname)) throw new Error("Use the local demo");
  const assert = (ok, message) => { if (!ok) throw new Error(message); };
  const button = name => page.getByRole("button", { name, exact: true }).first();
  const host = page.locator(".av-document");
  const panel = page.locator("body > .av-portal");
  const wait = () => page.waitForTimeout(320);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(origin + "/auto#portal");
  await page.reload();
  await button("Open portal").waitFor();
  const article = await host.locator(".av-gallery").elementHandle();
  const state = async () => {
    await wait();
    return host.evaluate(node => ({
      renderer: node.dataset.glassRenderer, layers: Number(node.dataset.glassPlanes ?? 0),
      canvases: node.shadowRoot?.querySelectorAll("canvas").length ?? 0,
      bars: node.querySelectorAll(".av-header,.av-footer,[data-glass-backdrop]").length,
      active: document.querySelectorAll('[data-glass-optics="lit"]').length,
      status: document.querySelector(".av-portal .av-status")?.textContent,
      y: scrollY, height: document.documentElement.scrollHeight,
    }));
  };
  const plain = async () => {
    const s = await state();
    assert(!s.bars && !s.layers && !s.canvases && !s.active && !s.renderer &&
      !await host.locator("[slot],[drawable]").count(), "Stale viewport " + JSON.stringify(s));
    assert(await article.evaluate(node => node.isConnected), "Remounted the article");
    return s;
  };
  const refracted = async () => {
    await page.waitForSelector('.av-panel[data-glass-optics="lit"]', { timeout: 5000 });
    const s = await state();
    assert(!s.bars && s.renderer === "webgl" && s.layers === 1 && s.active === 1 && s.canvases === 1 &&
      s.status === "WebGL 2 · 1 layer", "Expected one portal pass " + JSON.stringify(s));
    return s;
  };
  const initial = await plain();
  assert(await page.locator("[data-glass-root]").count() === 1, "Expected one application root");
  await button("Open portal").click();
  const open = await refracted();
  assert(open.height === initial.height && await panel.evaluate(n => document.activeElement === n), "Lost layout or focus");
  const canvas = await host.locator("canvas").elementHandle();
  const popup = await panel.elementHandle();

  // Read a live 4px line in the article at the same screen coordinates
  // before and after moving the portal over it. No page screenshot is used.
  const optics = await host.evaluate(async node => {
    const canvas = node.shadowRoot.querySelector("canvas");
    const gl = canvas.getContext("webgl2");
    const panel = document.querySelector(".av-portal");
    const sx = canvas.width / canvas.clientWidth, sy = canvas.height / canvas.clientHeight;
    const w = Math.round(80 * sx), h = Math.round(48 * sy);
    const box = document.createElement("div");
    box.style.cssText = "position:absolute;top:180px;left:300px;width:160px;height:180px;background:black;pointer-events:none";
    const line = document.createElement("i");
    line.style.cssText = "position:absolute;left:78px;inset-block:0;width:4px;background:white";
    box.append(line);
    node.querySelector(".av-gallery").append(box);
    const tick = () => new Promise(resolve => setTimeout(resolve, 280));
    const sample = async opacity => {
      let pixels;
      const read = () => {
        const bytes = new Uint8Array(w * h * 4);
        gl.readPixels(Math.round(340*sx), canvas.height - Math.round(240*sy) - h, w, h, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
        if (bytes[3]) pixels = bytes;
      };
      canvas.addEventListener("paint", read);
      try {
        line.style.opacity = opacity;
        await tick();
        if (!pixels) throw new Error("Changing the article did not repaint the viewport");
        return pixels;
      } finally { canvas.removeEventListener("paint", read); }
    };
    const measure = async () => {
      const a = await sample("0"), b = await sample("1");
      const delta = Array.from({ length: w }, (_, x) => {
        let sum = 0;
        for (let y = 0; y < h; y++) {
          const i = (x + y * w) * 4;
          sum += Math.abs(a[i] - b[i]);
        }
        return Math.round(sum / h);
      });
      return { peak: Math.max(...delta), span: delta.filter(n => n > 2).length };
    };
    try {
      await tick();
      const bare = await measure();
      panel.style.left = "354px";
      panel.style.top = "140px";
      await tick();
      return { bare, through: await measure() };
    } finally { box.remove(); }
  });
  assert(optics.bare.peak > 180 && optics.through.peak > 5 && optics.through.peak < optics.bare.peak &&
    optics.through.span > optics.bare.span * 2, "Expected a refracted line " + JSON.stringify(optics));

  await page.mouse.move(18, 610);
  await page.mouse.wheel(0, 300);
  const scrolled = await refracted();
  assert(scrolled.y > 200, "Cannot scroll behind portal");
  const position = await panel.boundingBox();
  for (const show of [true, false]) {
    await button(show ? "Show bars" : "Hide bars").click();
    const s = show ? await state() : await refracted();
    const now = await panel.boundingBox();
    assert(s.y === scrolled.y && s.height === initial.height && s.layers === (show ? 3 : 1) &&
      s.active === (show ? 4 : 1) && now.x === position.x && now.y === position.y &&
      await canvas.evaluate(n => n.isConnected) && await popup.evaluate(n => n.contains(document.activeElement)),
      "Lost canvas, position or focus on bar toggle " + JSON.stringify(s));
  }
  await page.keyboard.press("Escape");
  assert((await plain()).y === scrolled.y && await button("Open portal").evaluate(n => n === document.activeElement),
    "Did not restore scroll and focus");
  await button("Artist note").click();
  assert(await host.locator(".av-comment").count() === 1, "Lost original button handler");
  await button("Open portal").click();
  const reopened = await refracted();
  const quality = page.getByRole("combobox");
  await quality.selectOption("css");
  const css = await plain();
  assert(css.y === reopened.y && css.status === "CSS", "CSS fallback changed scroll");
  await quality.selectOption("auto");
  assert((await refracted()).y === css.y, "Auto changed scroll");
  await panel.evaluate(n => n.style.zIndex = "-1");
  await plain();
  await panel.evaluate(n => n.style.zIndex = "auto");
  await refracted();
  // Eligibility can change independently of the fixed wrapper. With auto
  // z-index, moving the mount behind this application must also release it.
  await panel.locator(".av-panel").evaluate(n => n.style.visibility = "hidden");
  await plain();
  await panel.locator(".av-panel").evaluate(n => n.style.visibility = "");
  await refracted();
  await panel.evaluate(n => document.body.prepend(n));
  await plain();
  await panel.evaluate(n => document.body.append(n));
  await refracted();
  // A page with its own paint must be projected whole, even alongside a
  // hidden sibling. Keep the original React parent and restore the styles.
  const direct = await host.evaluate(async node => {
    const root = node.closest("[data-glass-root]");
    const sibling = document.createElement("div");
    sibling.hidden = true;
    root.prepend(sibling);
    node.style.background = "black";
    try {
      await new Promise(resolve => setTimeout(resolve, 480));
      return root.dataset.glassPlanes === "1" && root.dataset.glassRenderer === "webgl" &&
        node.parentNode === root && !!document.querySelector('.av-panel[data-glass-optics="lit"]');
    } finally { sibling.remove(); node.style.removeProperty("background"); }
  });
  assert(direct, "Direct app content did not include its background");
  await refracted();
  await page.setViewportSize({ width: 390, height: 844 });
  // setViewportSize resolves before the resize handler clamps the panel.
  await page.waitForFunction(() => {
    const r = document.querySelector(".av-portal")?.getBoundingClientRect();
    return r && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
  }, null, { timeout: 3000 });
  const grip = page.locator(".av-handle");
  const before = await grip.boundingBox();
  await page.mouse.move(before.x + 25, before.y + 15);
  await page.mouse.down();
  await page.mouse.move(before.x + 12, before.y + 171, { steps: 10 });
  await page.mouse.up();
  assert((await grip.boundingBox()).y > before.y + 120, "Lost drag after resize");
  const mobile = await refracted();
  await host.evaluate(node => node.shadowRoot.querySelector("canvas").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext());
  await plain();
  await button("Tahoe").click();
  assert(await host.locator("h1").textContent() === "Tahoe", "Lost portal events after fallback");
  await button("Close portal").click();
  await plain();
  return { open, optics, scrolled, mobile };
}
