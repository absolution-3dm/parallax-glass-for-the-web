// Run with Playwright CLI against the local Vite server. Use a neutral
// backdrop and compare each pixel with its own unlit value.
async page => {
  if (!["localhost", "127.0.0.1"].includes(new URL(page.url()).hostname)) throw new Error("Use the Vite dev server");
  return page.evaluate(async () => {
    const { renderGlass } = await import("/registry/liquid-glass/studio/render-glass.ts");
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;left:0;top:0;width:96px;height:96px;isolation:isolate;z-index:99999";
    host.dataset.glassRenderer = "css";
    host.innerHTML = `
      <div style="position:absolute;inset:0;z-index:-1"><div style="width:100%;height:100%;background:#444"></div></div>
      <div class="glass-shell glass-segmented-surface" style="position:absolute;inset:24px;border-radius:12px">
        <div class="glass-segmented-drag-surface" hidden style="position:absolute;inset:-4px 8px;border-radius:14px"></div>
      </div>
      <div class="glass-shell" hidden style="position:absolute;left:56px;top:26px;width:20px;height:16px"></div>`;
    document.body.append(host);
    const [, shell, front] = host.children;
    const chip = shell.firstElementChild;
    const settings = { blurRadius: 0, refDistance: 0, glareFactor: 0, refFresnelFactor: 0, reflectionStrength: 0 };
    let runtime;
    try {
      runtime = renderGlass(host, host.firstElementChild.firstElementChild, settings,
        mode => host.dataset.glassRenderer = mode, false, 1);
      if (!runtime) throw new Error("Native glass unavailable");
      const canvas = host.querySelector("canvas");
      const gl = canvas.getContext("webgl2");
      const read = () => new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("No stage paint")), 2500);
        canvas.addEventListener("paint", () => {
          clearTimeout(timeout);
          const pixels = new Uint8Array(96 * 96 * 4);
          gl.readPixels(0, 0, 96, 96, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          resolve((x, y) => pixels[4 * ((95 - y) * 96 + x)]);
        }, { once: true });
        runtime.update(settings);
      });
      const send = type => shell.dispatchEvent(new PointerEvent(type, {
        bubbles: true, isPrimary: true, pointerType: "mouse", pointerId: 17, clientX: 48, clientY: 48,
      }));
      const settle = () => new Promise(resolve => setTimeout(resolve, 210));
      const results = {};
      for (const scene of ["single", "overlap", "chip"]) {
        front.hidden = scene !== "overlap";
        chip.hidden = scene !== "chip";
        const idle = await read();
        for (const type of ["pointerover", "pointerdown"]) {
          send(type);
          await settle();
          const lit = await read();
          const delta = (x, y) => lit(x, y) - idle(x, y);
          const top = chip.hidden ? 24 : 20;
          const edges = [delta(48, top), delta(48, 95 - top), delta(24, 48), delta(71, 48), delta(28, 28)];
          const outside = [delta(48, top - 1), delta(48, 96 - top), delta(23, 48), delta(72, 48), delta(26, 26)];
          const center = delta(48, 48);
          const name = scene + " " + type;
          // Check the outermost pixel of each side, one rounded corner and
          // their neighbors just outside. A separate front lens blocks light.
          if (edges.some(value => value < center / 2) || center <= 0 || outside.some(value => value !== 0)) {
            throw new Error(name + " rim mismatch: " + JSON.stringify({ edges, outside, center }));
          }
          if (!front.hidden && delta(60, 32) !== 0) throw new Error(name + " lit the covering glass");
          if (!chip.hidden && center !== results["single " + type].center) throw new Error(name + " doubled the light");
          results[name] = { edges, center };
        }
        send("pointercancel");
        await settle();
      }
      return results;
    } finally {
      runtime?.dispose();
      host.remove();
    }
  });
}
