// Run via Playwright CLI on the local Vite demo with native drawables.
async page => {
  const url = new URL(page.url());
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("Use the local demo");
  const assert = (ok, message) => { if (!ok) throw new Error(message); };
  const button = name => page.getByRole("button", { name, exact: true });
  const click = name => button(name).click({ timeout: 2300 });
  const wait = () => page.waitForTimeout(380);
  await page.setViewportSize({ width: 1300, height: 836 });
  await page.goto(url.origin + "/auto#depth");
  await page.reload();
  await page.waitForSelector('.ad-document[data-glass-renderer="webgl"]', { timeout: 5500 });
  await page.mouse.move(12, 430);
  const host = page.locator(".ad-document");
  const canvas = await host.locator("canvas").elementHandle();
  const artwork = await button("Move Artwork").elementHandle();
  const state = async () => {
    await wait();
    return host.evaluate(node => ({
      passes: Number(node.dataset.glassPlanes), active: Number(node.dataset.glassActive),
      total: Number(node.dataset.glassTotal), scale: Number(node.dataset.glassRatio),
      live: document.querySelectorAll('[data-glass-optics="lit"]').length,
      lower: [...document.querySelectorAll(".ad-portal")].filter(panel =>
        panel.firstElementChild.shadowRoot?.querySelector("canvas")?.style.opacity === "0").map(node => node.id),
    }));
  };
  const initial = await state();
  assert(await page.locator("[data-glass-root]").count() === 1 &&
    initial.active === 6 && initial.passes === 5 && initial.lower.join() === "ad-artwork", "Initial stack " + JSON.stringify(initial));
  // The line lives inside the bottom portal, then inside the middle lens.
  // Compare the exact same marker through two different optical paths.
  const optics = await page.evaluate(async () => {
    const host = document.querySelector(".ad-document");
    const canvas = host.shadowRoot.querySelector("canvas");
    const gl = canvas.getContext("webgl2");
    const sx = canvas.width / canvas.clientWidth, sy = canvas.height / canvas.clientHeight;
    const wait = () => new Promise(resolve => setTimeout(resolve, 280));
    const line = document.createElement("i");
    line.style.cssText = "position:absolute;top:30px;left:120px;width:4px;height:80px;background:white;z-index:8";
    const panel = document.querySelector("#ad-artwork");
    const stack = document.querySelector("#ad-stack");
    const frame = panel.getBoundingClientRect();
    const contrast = async (x, y, width, height) => {
      const w = Math.round(width * sx), h = Math.round(height * sy);
      const sample = async opacity => {
        let result;
        const read = () => {
          const pixels = new Uint8Array(w*h*4);
          gl.readPixels(Math.round(x*sx), canvas.height - Math.round(y*sy) - h, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          if (pixels[3]) result = pixels;
        };
        canvas.addEventListener("paint", read);
        try {
          line.style.opacity = opacity;
          await wait();
          if (!result) throw new Error("Marker failed to invalidate lower paint");
          return result;
        } finally { canvas.removeEventListener("paint", read); }
      };
      const a = await sample("0"), b = await sample("1");
      const values = Array.from({length:w}, (_,i)=>{
        let d=0;
        for(let j=0;j<h;j++) d+=Math.abs(a[(j*w+i)*4] - b[(j*w+i)*4]);
        return Math.round(d/h);
      });
      return {peak:Math.max(...values), span:values.filter(n=>n>2).length};
    };
    panel.querySelector(".glass-surface__content").append(line);
    const measure = () => contrast(frame.left+100,frame.top+42,48,48);
    const sharp = await measure();
    stack.style.left = frame.left + 56 + "px";
    stack.style.top = frame.top + 21 + "px";
    await wait();
    const behind = await measure();
    line.remove();
    line.style.left="7px";line.style.top="6px";line.style.height="29px";
    const inner=document.querySelector(".ad-inner");
    inner.before(line);
    const r=inner.getBoundingClientRect();
    const third=await contrast(r.left,r.top+5,24,30);
    line.remove();
    stack.style.removeProperty("left"); stack.style.removeProperty("top");
    return {sharp,behind,third};
  });
  assert(optics.sharp.peak > 100 && optics.behind.peak > 8 && optics.behind.peak < optics.sharp.peak &&
    optics.behind.span > optics.sharp.span * 2 && optics.third.span > 6, "Wrong layering " + JSON.stringify(optics));
  const drag = async (name, dx, dy) => {
    const box = await button(name).boundingBox();
    await page.mouse.move(box.x + 19, box.y + 15);
    await page.mouse.down();
    await page.mouse.move(box.x + 19 + dx, box.y + 15 + dy, { steps: 12 });
    await page.mouse.up();
    await wait();
    const after = await button(name).boundingBox();
    assert(Math.abs(box.y + dy - after.y) < 2, "Lost drag on " + name);
  };
  await drag("Move Artwork", -160, -70);
  assert((await state()).lower.join() === "ad-stack", "Failed to raise a lower portal");
  await page.locator("#ad-stack").evaluate(node => node.style.zIndex = document.querySelector("#ad-artwork").style.zIndex);
  assert((await state()).lower.join() === "ad-artwork", "Equal z-index should follow body order");
  await click("Reset layout");
  await click("Toggle Details");
  // All three portals stay live when the last fixed branches disappear.
  // Restore the exact React-owned nodes before interacting with them again.
  const alone = await host.evaluate(async node => {
    const nav = node.querySelector(".ad-fixed"), dock = node.querySelector(".ad-footer");
    const canvas = node.shadowRoot.querySelector("canvas");
    nav.remove();
    dock.remove();
    try {
      await new Promise(resolve => setTimeout(resolve, 430));
      return {
        same: canvas.isConnected, layers: Number(node.dataset.glassPlanes),
        lit: document.querySelectorAll('.ad-portal [data-glass-optics="lit"]').length,
        lower: [...document.querySelectorAll(".ad-portal")].filter(n =>
          n.firstElementChild.shadowRoot?.querySelector("canvas")?.style.opacity === "0").length,
      };
    } finally { node.prepend(nav); node.append(dock); }
  });
  assert(alone.same && alone.layers === 3 && alone.lit === 3 && alone.lower === 2, "Portal-only stack " + JSON.stringify(alone));
  assert((await state()).active === 7, "Did not restore fixed surfaces");
  await click("Stress test");
  const stress = await state();
  assert(stress.active === 12 && stress.live === 12 && stress.total === 12 &&
    stress.passes === 6 && stress.lower.length === 2, "Global eight-slot limit " + JSON.stringify(stress));
  // Overfill the base pass without changing the other passes. Only two
  // excess decorations should keep CSS. Never evict the nested controls.
  const overflow = await host.evaluate(async node => {
    const extra = document.createElement("aside");
    extra.style.cssText = "position:fixed;left:20px;top:105px;display:flex;z-index:12";
    for (let i = 0; i < 3; i++) {
      const shell = document.createElement("div");
      shell.className = "glass-shell";
      shell.style.cssText = "width:28px;height:28px";
      extra.append(shell);
    }
    node.append(extra);
    try {
      await new Promise(resolve => setTimeout(resolve, 350));
      return [node.dataset.glassActive, node.dataset.glassTotal,
        document.querySelectorAll(".ad-portal [data-glass-optics]").length,
        document.querySelectorAll(".ad-header [data-glass-optics]").length];
    } finally { extra.remove(); }
  });
  assert(overflow.join() === "13,15,3,3", "Wrong overflow policy " + overflow);
  await click("Overlap samples");
  const packed = await state();
  assert(packed.passes === 8 && packed.live === 12, "Did not infer overlapping contexts");
  // Six overlapping fixed samples and three portals would need nine
  // passes. Only decorations may lose their slot, even after reordering.
  const allocation = async () => {
    await wait();
    return host.evaluate(node => {
      const lit = '[data-glass-optics="lit"]';
      return {
        passes: Number(node.dataset.glassPlanes), total: Number(node.dataset.glassTotal),
        controls: node.querySelectorAll(".ad-header " + lit + ",.ad-footer " + lit).length,
        samples: node.querySelectorAll(".ad-sample" + lit).length,
        portals: [...document.querySelectorAll(".ad-portal")].filter(p => p.querySelector(lit))
          .sort((a, b) => a.style.zIndex - b.style.zIndex).map(p => p.dataset.panel),
      };
    });
  };
  await click("Add sample");
  const limited = await allocation();
  assert(limited.passes === 8 && limited.total === 13 && limited.samples === 5 &&
    limited.controls === 4 && limited.portals.join() === "artwork,stack,details", "Lost a control " + JSON.stringify(limited));
  await click("Move Artwork");
  const raised = await allocation();
  assert(raised.portals.join() === "stack,details,artwork", "Did not protect raised portal");
  const front = page.locator("#ad-artwork");
  await front.evaluate(node => node.style.left = "110vw");
  const outside = await allocation();
  assert(outside.portals.length === 2 && outside.samples === 6, "Offscreen portal kept its slot " + JSON.stringify(outside));
  await front.evaluate(node => node.style.removeProperty("left"));
  const returned = await allocation();
  assert(returned.portals.join() === raised.portals.join() && returned.samples === 5, "Portal did not reclaim slot");
  await click("Move Details");
  await click("Remove sample");
  assert((await state()).live === 12, "Did not restore the sample stack");
  const assigned = () => host.evaluate(node => [...node.querySelectorAll(".ad-sample")].map(shell =>
    shell.querySelector(".glass-surface__content").hasAttribute("drawable")));
  assert((await assigned()).join() === "true,true,true,true,false", "Local z-index escaped its parent");
  await host.evaluate(node => node.querySelector(".ad-samples > div").style.zIndex = "0");
  await wait();
  assert(!(await assigned())[0], "Did not react to changed ancestor order");
  await click("Overlap samples");
  await click("Stripes");
  await click("Light material");
  await page.mouse.move(44, 400);
  await page.mouse.wheel(0, 216);
  await wait();
  const y = await page.evaluate(() => scrollY);
  assert(y > 0 && await host.locator(".ad-header").evaluate(n => n.getBoundingClientRect().top === 20),
    "Page navigation moved during scroll");
  assert(await canvas.evaluate(c => c.isConnected) && await artwork.evaluate(n => n.isConnected), "Remounted original nodes");
  const quality = page.getByLabel("Rendering quality");
  for (const q of ["low", "css", "auto"]) {
    await quality.selectOption(q);
    const next = await state();
    assert(next.live === (q === "css" ? 0 : 12) && await page.evaluate(() => scrollY) === y, "Failed quality " + q);
    if (q === "css") assert(!next.lower.length && !await page.locator("canvas, [drawable], [slot]").count(), "Leaked native slots");
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const mobile = await state();
  assert(mobile.live === 12 && mobile.scale >= 1 && mobile.lower.length === 2, "Failed mobile " + JSON.stringify(mobile));
  await drag("Move Details", 4, -60);
  await page.keyboard.press("Escape");
  assert((await state()).lower.length === 1 && await button("Toggle Details").evaluate(n => n === document.activeElement), "Lost focus");
  await host.evaluate(node => node.shadowRoot.querySelector("canvas").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext());
  await wait();
  assert(!await page.locator("canvas, [drawable], [slot], [data-glass-optics]").count(), "Context loss cleanup");
  await click("Reset layout");
  await click("Show Tahoe");
  assert(await host.locator("h1").textContent() === "Tahoe", "Lost portal interaction on CSS");
  return { initial, optics, alone, stress, overflow, packed, limited, raised, outside, returned, mobile };
}
