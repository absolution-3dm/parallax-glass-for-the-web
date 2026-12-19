// Use /auto on local Vite with native HTML-in-Canvas. Measure artwork
// already drawn by this demo, including both refracted letter interiors.
async page => {
  const url = new URL(page.url());
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("Use the local demo");
  await page.setViewportSize({ width: 1310, height: 850 });
  await page.goto(url.origin + "/auto");
  await page.waitForSelector('[data-glass-planes="3"][data-glass-renderer="webgl"]', { timeout: 5000 });
  await page.evaluate(() => document.fonts.ready);
  const differences = await page.evaluate(async () => {
    const check = (ok, message) => { if (!ok) throw new Error(message); };
    const host = document.querySelector(".ag-stack");
    const canvas = host.shadowRoot.querySelector("canvas");
    const gl = canvas.getContext("webgl2");
    const title = host.querySelector(".ag-caption");
    const art = host.querySelector(".ag-art");
    const fields = [...host.querySelectorAll(".ag-field")];
    const lenses = [...host.querySelectorAll(".ag-lens")];
    const buttons = document.querySelectorAll(".ag-depth button");
    const settle = () => new Promise(resolve => setTimeout(resolve, 350));
    const sample = async index => {
      buttons[index].click();
      await settle();
      check(host.shadowRoot.querySelector("canvas") === canvas, "Rebuilt the canvas");
      check(host.lastElementChild === art && host.querySelector(".ag-caption") === title, "Remounted content");
      check(fields.every(node => node.parentElement === host), "Changed React's host parents");
      check(host.querySelectorAll('[data-glass-optics="lit"]').length === 6, "Missing optics");
      const view = canvas.getBoundingClientRect();
      const scale = canvas.width / view.width;
      return lenses.map(node => {
        const r = node.getBoundingClientRect();
        const size = Math.floor(r.width * scale * .66);
        const x = Math.round((r.left + r.width / 2 - view.left) * scale - size / 2);
        const y = Math.round((view.bottom - r.top - r.height / 2) * scale - size / 2);
        const pixels = new Uint8Array(size * size * 4);
        gl.readPixels(x, y, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        return pixels;
      });
    };
    const diff = (a, b) => a.map((pixels, i) => {
      const sum = pixels.reduce((acc, byte, j) => acc + Math.abs(byte - b[i][j]), 0);
      return +(sum / pixels.length).toFixed(3);
    });
    const behind = await sample(0);
    const between = await sample(1);
    const front = await sample(2);
    const first = diff(behind, between);
    const second = diff(between, front);
    check(first[0] > 1 && first[1] < 0.5, "Only rear glass should change: " + first);
    check(second[1] > 1 && second[0] < 0.5, "Only front glass should change: " + second);
    title.style.zIndex = "-1";
    art.style.zIndex = "-2";
    const reordered = await sample(2);
    check(diff(behind, reordered).every(value => value < 0.5), "Ignored z-index");
    title.style.removeProperty("z-index");
    art.style.removeProperty("z-index");
    buttons[1].click();
    check(gl.getError() === gl.NO_ERROR, "WebGL error");
    return { behindToBetween: first, betweenToFront: second };
  });

  const button = name => page.getByRole("button", { name, exact: true });
  const scene = page.locator(".ag-stack");
  const quality = page.getByRole("combobox");
  await button("Next artwork").click();
  if (await scene.locator(".ag-title").textContent() !== "Tahoe") throw new Error("Lost background action");
  await quality.selectOption("css");
  await page.waitForFunction(() => {
    const host = document.querySelector(".ag-stack");
    return !host.shadowRoot.querySelector("canvas") && !host.querySelector("[slot],[data-glass-optics]");
  });
  await quality.selectOption("auto");
  await page.waitForSelector('[data-glass-renderer="webgl"]');
  await page.setViewportSize({ width: 380, height: 798 });
  const lens = scene.locator(".ag-lens").first();
  const bounds = await lens.boundingBox();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 44, bounds.y + 148, { steps: 10 });
  await page.mouse.up();
  if ((await lens.boundingBox()).y < bounds.y + 60) throw new Error("Lost drag after resize");
  await button("Show navigation").click();
  await button("Remove lens").click();
  await button("Remove lens").click();
  await page.waitForFunction(() => !document.querySelector(".ag-stack").shadowRoot.querySelector("canvas"));
  await button("Reset scene").click();
  await page.waitForSelector('[data-glass-planes="3"][data-glass-renderer="webgl"]');
  await scene.evaluate(node => {
    const gl = node.shadowRoot.querySelector("canvas").getContext("webgl2");
    gl.getExtension("WEBGL_lose_context").loseContext();
  });
  await page.waitForFunction(() => !document.querySelector(".ag-stack").shadowRoot.querySelector("canvas"));
  await button("Next artwork").click();
  if (await scene.locator(".ag-title").textContent() !== "Tahoe") throw new Error("Lost action after context loss");
  return differences;
}
