// Run with Playwright CLI against the local demo and native drawable support.
// Read just the test lens while WebGL presents it, before the buffer is discarded.
async page => {
  const url = new URL(page.url());
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("Use the local demo");
  const assert = (ok, message) => { if (!ok) throw new Error(message); };
  const button = name => page.getByRole("button", { name, exact: true }).first();
  const settle = () => page.waitForTimeout(360);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(url.origin + "/auto#page");
  await page.reload();
  const host = page.locator(".av-document");
  await page.waitForSelector('[data-glass-layout="viewport"][data-glass-renderer="webgl"]', { timeout: 5500 });
  const canvas = await host.locator("canvas").elementHandle();
  const article = await host.locator(".av-gallery").elementHandle();
  const trigger = await button("Open portal").elementHandle();
  const state = async () => {
    await settle();
    return host.evaluate(node => {
      const bar = node.querySelector(".av-header");
      const lens = bar.querySelector(".av-nested");
      const panel = document.querySelector("body > .av-portal");
      const size = node.shadowRoot.querySelector("canvas")?.getBoundingClientRect();
      return {
        roots: document.querySelectorAll("[data-glass-root]").length,
        height: size?.height, top: size?.top, y: scrollY,
        bar: bar.getBoundingClientRect().top, planes: Number(node.dataset.glassPlanes),
        fixed: getComputedStyle(bar).position === "fixed",
        nested: !!lens.closest(".av-bar") && lens.dataset.glassOptics === "lit",
        portal: !!panel?.querySelector('[data-glass-optics="lit"]'),
        count: document.querySelectorAll('[data-glass-optics="lit"]').length,
      };
    });
  };
  const sameCanvas = async () => {
    assert(await canvas.evaluate(node => node.isConnected && node.getRootNode().querySelectorAll("canvas").length === 1),
      "Recreated the page canvas");
  };
  const initial = await state();
  assert(initial.roots === 1 && initial.height === 800 && initial.fixed && initial.nested &&
    initial.planes === 2 && initial.count === 3 && initial.y === 0, JSON.stringify(initial));
  await page.evaluate(() => {
    const other = document.createElement("div");
    other.id = "unrelated";
    other.style.cssText = "position:fixed;top:0;left:0;width:15px;height:15px;z-index:2000";
    other.setAttribute("data-glass-backdrop", "true");
    document.body.append(other);
  });
  await button("Open portal").click();
  await page.mouse.move(400, 520);
  const open = await state();
  assert(open.count === 4 && open.portal && open.planes === 3, "Wrong portal ownership");
  assert(!await page.locator("#unrelated").getAttribute("data-glass-optics"), "Claimed unrelated DOM");
  await page.locator("#unrelated").evaluate(node => node.remove());
  await sameCanvas();
  const panel = page.locator(".av-portal");
  await panel.evaluate(node => node.style.zIndex = "1");
  const behind = await state();
  assert(!behind.portal && behind.planes === 2, "A lower portal sampled a higher bar");
  await panel.evaluate(node => node.style.removeProperty("z-index"));
  assert((await state()).portal, "Portal did not rejoin after z-index change");
  await sameCanvas();

  const pixels = await page.evaluate(async () => {
    const panel = document.querySelector(".av-portal");
    const canvas = document.querySelector(".av-document").shadowRoot.querySelector("canvas");
    const gl = canvas.getContext("webgl2");
    const lens = document.querySelector(".av-nested");
    const r = lens.getBoundingClientRect();
    const sx = canvas.width / canvas.clientWidth, sy = canvas.height / canvas.clientHeight;
    const w = Math.round(r.width * sx), h = Math.round(r.height * sy);
    async function sample(change) {
      let result;
      // A moving portal may already be presented by the time the
      // native paint fires. Read the last draw to the display buffer.
      const draw = gl.drawArrays;
      gl.drawArrays = function (...args) {
        draw.apply(this, args);
        if (gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING)) return;
        const data = new Uint8Array(w * h * 4);
        gl.readPixels(Math.round(r.left * sx), canvas.height - Math.round(r.bottom * sy), w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
        if (data[3]) result = data;
      };
      try {
        change();
        await new Promise(resolve => setTimeout(resolve, 360));
        if (!result) throw new Error("No pixels from the live canvas");
        return result;
      } finally { delete gl.drawArrays; }
    }
    function columns(a, b) {
      return Array.from({ length: w }, (_, x) => {
        let sum = 0;
        for (let y = 0; y < h; y++) {
          const i = 4 * (y * w + x);
          sum += Math.abs(a[i] - b[i]);
        }
        return Math.round(sum / h);
      });
    }
    // The 4px line belongs to the parent. Its image should spread past
    // its DOM footprint in the child. The child's label should stay crisp.
    const line = document.createElement("i");
    line.style.cssText = "position:absolute;left:10px;top:5px;width:4px;height:38px;background:white";
    const child = columns(await sample(() => lens.before(line)), await sample(() => line.remove()));
    const button = lens.querySelector("button");
    const hide = () => button.style.opacity = "0";
    const label = columns(await sample(hide), await sample(() => button.style.opacity = "1"));
    // Now move the real portal over the button. Toggling exactly the same
    // label must affect the top lens, including gaps between the letters.
    const covered = columns(await sample(() => {
      panel.style.left = r.left - 125 + "px";
      panel.style.top = "15px";
    }), await sample(hide));
    button.style.removeProperty("opacity");
    return {
      spill: Math.max(...child.slice(Math.round(16 * sx), Math.round(24 * sx))),
      sharp: Math.max(...label), behindPortal: Math.max(...covered),
      gaps: covered.filter((value, i) => !label[i] && value > 2).length,
    };
  });
  assert(pixels.spill > 1 && pixels.sharp > pixels.behindPortal && pixels.behindPortal > 3 && pixels.gaps > 2,
    "Unexpected optical order " + JSON.stringify(pixels));

  await page.mouse.wheel(0, 324);
  const scrolled = await state();
  assert(scrolled.y > 200 && scrolled.top === 0 && scrolled.bar === initial.bar && scrolled.portal, "Fixed bar moved");
  await page.keyboard.press("Escape");
  const closed = await state();
  assert(closed.y === scrolled.y && closed.planes === 2 && closed.count === 3, "Popup left stale optics or scrolled the page");
  assert(await trigger.evaluate(node => document.activeElement === node), "Lost nested focus");
  await sameCanvas();
  await button("Artist note").click();
  assert(await host.locator(".av-comment").count() === 1, "Lost scrolled article click");
  await button("Open portal").click();
  await settle();
  await sameCanvas();
  for (const mode of ["css", "auto"]) {
    await page.getByRole("combobox").selectOption(mode);
    const frame = await state();
    assert(frame.y === closed.y && frame.count === (mode === "css" ? 0 : 4), "Failed to switch to " + mode);
    assert(await article.evaluate(node => node.isConnected) && await trigger.evaluate(node => node.isConnected),
      "Remounted original content");
  }
  await button("Stripes").click();
  await settle();
  await button("Light material").click();
  await settle();
  assert(await page.locator('[data-glass-mode="light"][data-glass-optics="lit"]').count() === 4, "Stale material");
  await page.setViewportSize({ width: 390, height: 844 });
  const mobile = await state();
  assert(mobile.height === 844 && mobile.count === 4 && mobile.bar === 14, "Mobile geometry");
  const handle = page.locator(".av-handle");
  const before = await handle.boundingBox();
  await page.mouse.move(before.x + 25, before.y + 15);
  await page.mouse.down();
  await page.mouse.move(before.x + 5, before.y + 212, { steps: 9 });
  await page.mouse.up();
  assert((await handle.boundingBox()).y > before.y + 150 && (await state()).portal, "Lost drag after resize");
  await host.evaluate(node => node.shadowRoot.querySelector("canvas").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext());
  await page.waitForFunction(() => !document.querySelector(".av-document").shadowRoot.querySelector("canvas"));
  assert((await state()).count === 0 && !await host.locator("[drawable],[slot]").count(), "Context loss cleanup");
  assert(await page.evaluate(() => [...document.querySelectorAll(".glass-surface")].every(node => {
    const fill = node.querySelector(".glass-kit-base");
    return fill && fill.clientWidth === node.clientWidth && fill.clientHeight === node.clientHeight;
  })), "Mobile CSS glass fill was hidden or resized");
  await button("Close portal").click();
  await button("Open portal").click();
  await button("Tahoe").click();
  assert(await host.locator("h1").textContent() === "Tahoe", "Portal event after context loss");
  return { initial, pixels, scrolled, mobile };
}
