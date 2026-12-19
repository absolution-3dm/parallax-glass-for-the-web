// Run with Playwright CLI on the local Vite demo. Matching DOM and shader
// coordinates alone cannot catch a frame of lag in the compositor.
async page => {
  const url = new URL(page.url());
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("Use the local demo");
  const tab = await page.context().newPage();
  try {
    await tab.setViewportSize({ width: 1440, height: 900 });
    await tab.goto(url.origin + "/auto#depth");
    await tab.waitForSelector('#ad-stack [data-glass-optics="lit"]', { timeout: 5500 });
    await tab.evaluate(() => document.fonts.ready);
    const handle = await tab.locator("#ad-stack .ad-handle").boundingBox();
    const x = handle.x + 22, y = handle.y + 14;
    await tab.mouse.move(x, y);
    await tab.mouse.down();
    const clip = await tab.evaluate(() => {
      const panel = document.querySelector("#ad-stack");
      const canvas = document.querySelector(".ad-document").shadowRoot.querySelector("canvas");
      const gl = canvas.getContext("webgl2");
      const width = panel.offsetWidth, height = panel.offsetHeight;
      // A green marker travels with the actual foreground. Put a magenta
      // marker directly below it in the matching refraction draw.
      const marker = document.createElement("i");
      marker.style.cssText = "position:absolute;top:94px;left:146px;width:10px;height:8px;background:lime;z-index:1000;pointer-events:none";
      panel.querySelector(".glass-surface__content").append(marker);
      const uniform = gl.uniform4fv, draw = gl.drawArrays;
      let position;
      gl.uniform4fv = function (location, values, ...args) {
        if (values[2] === width && values[3] === height) position = [values[0], values[1]];
        return uniform.call(this, location, values, ...args);
      };
      gl.drawArrays = function (...args) {
        draw.apply(this, args);
        if (!position) return;
        const sx = canvas.width / canvas.clientWidth, sy = canvas.height / canvas.clientHeight;
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(Math.round((position[0] + 146) * sx), canvas.height - Math.round((position[1] + 115) * sy),
          Math.round(10 * sx), Math.round(8 * sy));
        gl.clearColor(1, 0, 1, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.clearColor(0, 0, 0, 0);
        gl.disable(gl.SCISSOR_TEST);
        position = undefined;
      };
      return { x: panel.offsetLeft - 510, y: panel.offsetTop + 89, width: 700, height: 31 };
    });

    const samples = [];
    async function sample() {
      const strip = await tab.screenshot({ clip, scale: "css", timeout: 3500 });
      samples.push(strip.toString("base64"));
    }
    const drag = async () => {
      for (const dx of [610, 10, 610, 10]) await tab.mouse.move(x - dx, y, { steps: 45 });
    };
    await tab.mouse.move(x - 10, y);
    await tab.waitForTimeout(250);
    await sample();
    await Promise.all([drag(), (async () => { for (let i = 0; i < 36; i++) await sample(); })()]);
    await tab.mouse.up();
    await tab.waitForTimeout(250);
    await sample();

    const result = await tab.evaluate(async frames => {
      const positions = new Set();
      let maxError = 0;
      for (const frame of frames) {
        const bytes = Uint8Array.from(atob(frame), c => c.charCodeAt(0));
        const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
        const { width, height } = bitmap;
        const ctx = new OffscreenCanvas(width, height).getContext("2d");
        ctx.drawImage(bitmap, 0, 0);
        bitmap.close();
        const { data } = ctx.getImageData(0, 0, width, height);
        const ui = [], glass = [];
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i], g = data[i + 1], b = data[i + 2], x = (i / 4) % width;
          if (r < 12 && g > 240 && b < 12) ui.push(x);
          if (r > 128 && g < 60 && b > 128 && Math.abs(r - b) < 40) glass.push(x);
        }
        if (ui.length < 20 || glass.length < 20) throw new Error("Missing drag marker");
        const median = values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
        const left = median(ui);
        positions.add(left);
        maxError = Math.max(maxError, Math.abs(left - median(glass)));
      }
      return { samples: frames.length, positions: positions.size, maxError };
    }, samples);
    if (result.positions < 8 || result.maxError > 1) throw new Error("Portal drag alignment " + JSON.stringify(result));
    return result;
  } finally {
    await tab.close();
  }
}
