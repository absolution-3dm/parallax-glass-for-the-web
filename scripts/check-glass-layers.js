// Playwright CLI run-code on a local Vite dev page. Test a synthetic stage
// with no dependency on the site's artwork, external fonts or page content.
async page => {
  if (!["localhost", "127.0.0.1"].includes(new URL(page.url()).hostname)) throw new Error("Use the Vite dev server");
  return page.evaluate(async () => {
    const { renderGlass } = await import("/registry/liquid-glass/studio/render-glass.ts");
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;left:0;top:0;width:420px;height:320px;isolation:isolate;z-index:99999";
    host.dataset.glassRenderer = "css";
    host.innerHTML = `
      <div style="position:absolute;inset:0;z-index:-1"><div style="width:100%;height:100%;background:#323232"></div></div>
      <div data-glass-slot><div data-glass-layer="back" style="position:absolute;width:100%;height:100%;inset:0;pointer-events:none">
        <div class="glass-shell" style="position:absolute;inset:16px;border-radius:28px"></div>
        <button style="position:absolute;top:30px;left:30px;pointer-events:auto">Rear</button>
        <div class="pattern" style="position:absolute;inset:52px;background:repeating-linear-gradient(45deg,#000 0 7px,#fff 7px 14px)"></div>
      </div></div>
      <div class="glass-shell" style="position:absolute;inset:80px;border-radius:24px"></div>`;
    document.body.append(host);
    const backdrop = host.firstElementChild.firstElementChild;
    const slot = host.querySelector("[data-glass-slot]");
    const controls = slot.firstElementChild;
    const button = controls.querySelector("button");
    let clicks = 0;
    button.onclick = () => clicks++;
    const faces = [...host.querySelectorAll(".glass-shell")];
    const lower = [{ id: "back", settings: { blurRadius: 0 } }];
    let runtime;
    const check = (ok, message) => { if (!ok) throw new Error(message); };
    try {
      runtime = renderGlass(host, backdrop, { blurRadius: 0 }, mode => host.dataset.glassRenderer = mode,
        false, 1, undefined, { layers: lower });
      check(runtime, "Native glass unavailable");
      const canvas = host.querySelector("canvas");
      const gl = canvas.getContext("webgl2");
      const read = distance => new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("No stage paint")), 2500);
        canvas.addEventListener("paint", () => {
          clearTimeout(timeout);
          const pixels = new Uint8Array(420 * 320 * 4);
          gl.readPixels(0, 0, 420, 320, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          resolve(pixels);
        }, { once: true });
        runtime.update({ refDistance: distance, blurRadius: 0, refDispersion: 0 }, null, null, lower);
      });
      await read(0);
      await new Promise(resolve => requestAnimationFrame(resolve));
      check(faces.every(face => face.dataset.glassOptics === "lit"), "Missing WebGL layer");
      check(document.elementFromPoint(40, 40) === button, "Rear button lost hit testing");
      button.click();
      const results = {};
      for (const mode of ["dark", "light"]) {
        for (const face of faces) face.dataset.glassMode = mode;
        const flat = await read(0);
        const bent = await read(0.045);
        const difference = (x, y, w, h) => {
          let sum = 0;
          for (let row = y; row < y + h; row++) {
            for (let col = x; col < x + w; col++) {
              const i = 4 * ((319 - row) * 420 + col);
              sum += Math.abs(flat[i] - bent[i]);
            }
          }
          return +(sum / (w * h)).toFixed(2);
        };
        const edges = [difference(115, 80, 190, 14), difference(115, 226, 190, 14),
          difference(80, 110, 14, 100), difference(326, 110, 14, 100)];
        check(edges.every(value => value > 2), mode + " edge failed: " + edges);
        check(difference(135, 125, 150, 60) === 0, "The flat face moved");
        check(difference(0, 0, 420, 65) === 0, "Upper optics changed the rear stage");
        results[mode] = edges;
      }
      check(!gl.getError(), "WebGL error");
      const lost = new Promise(resolve => canvas.addEventListener("webglcontextlost", resolve, { once: true }));
      gl.getExtension("WEBGL_lose_context").loseContext();
      await lost;
      check(!host.querySelector("canvas") && controls.parentElement === slot && backdrop.parentElement === host.firstElementChild, "Lost original DOM");
      check(faces.every(face => !face.dataset.glassOptics), "CSS paint disabled after loss");
      button.click();
      check(clicks === 2, "Lost original handlers");
      return results;
    } finally {
      runtime?.dispose();
      host.remove();
    }
  });
}
