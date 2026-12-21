// Playwright CLI on local Vite with scripts/glass-chrome.json.
async page => {
  const { origin, hostname } = new URL(page.url());
  if (!["localhost", "127.0.0.1"].includes(hostname)) throw new Error("Use the Vite dev server");
  const tab = await page.context().newPage();
  const check = (ok, message) => { if (!ok) throw new Error(message); };
  const errors = [];
  tab.on("pageerror", error => errors.push(error.message));
  try {
    tab.setDefaultTimeout(5000);
    await tab.goto(origin + "/guides", { waitUntil: "domcontentloaded" });
    const render = await tab.evaluateHandle(async () => {
      // Use the very same optimized React modules as the Vite app.
      const dependency = async name => {
        const file = performance.getEntriesByType("resource").find(r => new URL(r.name).pathname.endsWith("/" + name + ".js"));
        if (!file) throw new Error("Missing Vite dependency " + name);
        return (await import(file.name)).default;
      };
      const { createElement: h, useState } = await dependency("react");
      const { createRoot } = await dependency("react-dom_client");
      const { LiquidGlassStage } = await import("/registry/liquid-glass/liquid-glass-stage.tsx");
      const { Switch } = await import("/registry/liquid-glass/switch.tsx");
      const { Slider } = await import("/registry/liquid-glass/slider.tsx");
      const host = document.createElement("div");
      host.id = "controls-test";
      host.style.cssText = "position:fixed;top:0;left:0;width:min(560px,100vw);z-index:99999";
      document.body.append(host);
      const root = createRoot(host);
      function Controls({ renderer }) {
        const [rtl, setRtl] = useState(false);
        // Keep the stripes achromatic so only the filled rail can produce blue pixels.
        const backdrop = h("div", { style: { height: "100%", background: "repeating-linear-gradient(45deg,#222 0 6px,white 6px 12px)" } });
        return h(LiquidGlassStage, { renderer, backdrop, settings: { refDispersion: 0, blurRadius: 0 } },
          h("form", { style: { display: "grid", gap: 20, padding: 32 } },
            h(Switch, { name: "power", "aria-label": "Power",
              onCheckedChange: value => host.dataset.changes += Number(value),
              onPointerCancel: () => host.dataset.cancelled = "yes" }),
            h(Switch, { dir: "rtl", size: "sm", checked: rtl, onCheckedChange: setRtl, "aria-label": "RTL" }),
            h(Slider, { defaultValue: [30], "aria-label": "Volume", style: { "--glass-accent": "#0088ff" } }),
            h(Slider, { defaultValue: [20, 80], thumbLabels: ["Low", "High"] }),
            h(Slider, { orientation: "vertical", style: { height: 180 }, defaultValue: [35], "aria-label": "Height" })));
      }
      return renderer => {
        host.dataset.changes = host.dataset.cancelled = "";
        root.render(h(Controls, { renderer }));
      };
    });
    const scene = tab.locator("#controls-test");
    const power = scene.getByRole("switch", { name: "Power" });
    const rtl = scene.getByRole("switch", { name: "RTL" });
    const slider = name => scene.getByRole("slider", { name, exact: true });
    const value = async node => Number(await node.getAttribute("aria-valuenow"));
    const mouse = tab.mouse;
    const cdp = await tab.context().newCDPSession(tab);
    const move = (x, y) => mouse.move(x, y, { steps: 8 });
    const center = async node => {
      const b = await node.boundingBox();
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };
    const area = node => node.evaluate(n => {
      const box = (n.querySelector(".pg-surface") ?? n).getBoundingClientRect();
      return box.width * box.height;
    });
    const results = {};
    for (const mode of ["css", "webgl"]) {
      await tab.setViewportSize({ width: 800, height: 720 });
      await render.evaluate((draw, mode) => draw(mode === "css" ? "css" : "auto"), mode);
      await scene.locator('[data-glass-renderer="' + mode + '"]').waitFor();
      const hold = async thumb => {
        const start = await center(thumb);
        const rest = await area(thumb);
        await mouse.move(start.x, start.y);
        await mouse.down();
        await tab.waitForTimeout(220);
        check(await area(thumb) > rest * 1.08, mode + " thumb did not lift: " + thumb);
        await thumb.locator(mode === "css" ? ".pg-surface .glass-kit-paint" : '.pg-surface[data-glass-optics="lit"]').waitFor();
        return start;
      };

      await power.click();
      check(await power.isChecked(), "Click did not toggle the switch");
      await power.press("Space");
      check(!await power.isChecked(), "Space did not toggle the switch");
      await tab.waitForTimeout(400);
      const knob = power.locator(".pg-switch-thumb");
      const switchMasked = () => power.locator(".pg-switch-track").evaluate(n => getComputedStyle(n).maskImage !== "none");
      check(!await switchMasked(), "Quick switch tap left the track masked");
      const start = await hold(knob);
      check(await switchMasked() === (mode === "webgl"), mode + " incorrect switch rail mask");
      await move(start.x + 40, start.y);
      check(!await power.isChecked() && await power.getAttribute("data-pg-preview") === "on",
        "Drag preview must not change the value until release");
      await mouse.up();
      check(!await power.evaluate(n => n.hasAttribute("data-pg-lifted")), "Long drag lifted twice");
      await tab.waitForTimeout(400);
      check(await power.isChecked() && await scene.locator("form").evaluate(form => new FormData(form).get("power") === "on"),
        "Drag did not update the uncontrolled switch and its form field");
      const end = await hold(knob);
      check(end.x > start.x + 8, "Switch stayed on the left");
      const lifted = await knob.boundingBox();
      check(Math.abs(lifted.width - 46.5) < 1 && Math.abs(lifted.height - 30.8) < 1, "Unexpected switch lift");
      if (mode === "webgl") {
        // Sample the connected green band on both sides of the lens.
        const png = await tab.screenshot({ clip: await power.boundingBox(), scale: "device" });
        const ratio = await tab.evaluate(async encoded => {
          const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
          const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
          const { width, height } = image;
          const ctx = new OffscreenCanvas(width, height).getContext("2d");
          ctx.drawImage(image, 0, 0);
          image.close();
          const span = x => {
            const { data } = ctx.getImageData(Math.round(x * width), 0, 1, height);
            const green = y => data[4 * y + 1] > data[4 * y] + 80;
            let a = Math.floor(height / 2), b = a;
            while (a > 0 && green(a - 1)) a--;
            while (b < height && green(b)) b++;
            return b - a;
          };
          return span(37 / 54) / span(11 / 54);
        }, png.toString("base64"));
        check(ratio >= .7 && ratio <= .9, "Switch rail failed to contract under glass: " + ratio);
      }
      await move(start.x, start.y);
      check(await power.getAttribute("data-pg-swing") === "off", "Switch missed the first crossing");
      await move(end.x, end.y);
      check(await power.getAttribute("data-pg-swing") === "on", "Switch missed the reversal");
      await mouse.up();
      const touch = (type, ...touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
      await touch("touchStart", end);
      await touch("touchMove", start);
      await touch("touchCancel");
      await tab.waitForTimeout(400);
      check(!await switchMasked(), "Cancelled switch left a hole in the rail");
      check(await scene.getAttribute("data-cancelled") === "yes" && await power.isChecked() &&
        await scene.getAttribute("data-changes") === "101", "Drag reversal or cancellation committed a change");
      await touch("touchStart", end);
      await touch("touchMove", start);
      await touch("touchEnd");
      await tab.waitForTimeout(350);
      check(!await power.isChecked() && await scene.getAttribute("data-changes") === "1010",
        "Touch drag should commit exactly once");
      await power.press("Space");
      const right = await hold(rtl.locator(".pg-switch-thumb"));
      await move(right.x - 32, right.y);
      await mouse.up();
      check(await rtl.isChecked(), "RTL drag did not check the controlled switch");

      const volume = slider("Volume"), low = slider("Low"), high = slider("High"), height = slider("Height");
      const fillAligned = node => node.evaluate(n => {
        const track = n.closest(".pg-slider").querySelector(".pg-slider-track");
        const fill = track.querySelector(".pg-slider-range").getBoundingClientRect();
        const rail = track.getBoundingClientRect();
        const fraction = Number(n.getAttribute("aria-valuenow")) / 100;
        return n.getAttribute("aria-orientation") === "vertical"
          ? Math.abs(rail.bottom - fill.top - fraction * rail.height) < 1
          : Math.abs(fill.right - rail.left - fraction * rail.width) < 1;
      });
      check(await fillAligned(volume) && await fillAligned(height), "Fill missed the single slider value");
      const track = scene.locator(".pg-slider-track").first();
      const masked = () => track.evaluate(n => getComputedStyle(n).maskImage !== "none");
      const middle = await center(track);
      await mouse.click(middle.x, middle.y, { button: "right" });
      check(await value(volume) === 30, "A secondary click changed the value");
      await volume.press("ArrowRight");
      check(await value(volume) === 31, "Keyboard step failed");
      // Clear the blue keyboard focus ring before measuring the blue rail.
      await mouse.click(12, 12);
      await tab.waitForTimeout(400);
      const initial = await hold(volume);
      check(await masked() === (mode === "webgl"), mode + " unexpected rail mask");
      // Sample the finished frame, including any CSS rail composited on top of the shader.
      const clip = { x: Math.round(initial.x) - 44, y: Math.round(initial.y) - 16, width: 44, height: 32 };
      const png = await tab.screenshot({ clip, scale: "device" });
      const blue = await tab.evaluate(async encoded => {
        const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
        const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
        const ctx = new OffscreenCanvas(image.width, image.height).getContext("2d");
        ctx.drawImage(image, 0, 0);
        image.close();
        const { width, height } = ctx.canvas;
        const { data } = ctx.getImageData(0, 0, width, height);
        const scale = width / 44;
        const filled = (x, y) => {
          const i = 4 * (y * width + x);
          return data[i + 2] > data[i] + 90 && data[i + 2] > data[i + 1] + 20;
        };
        // Measure only blue connected to the rail, excluding stray rim highlights.
        const profile = Array.from({ length: width }, (_, x) => {
          let top = height / 2, bottom = top;
          while (top > 0 && filled(x, top - 1)) top--;
          while (bottom < height && filled(x, bottom)) bottom++;
          return (bottom - top) / scale;
        });
        return { bare: profile[Math.round(6 * scale)], inside: profile[Math.round(30 * scale)],
          peak: Math.max(...profile.slice(Math.round(15 * scale), Math.round(23 * scale))) };
      }, png.toString("base64"));
      check(Math.abs(blue.bare - 6) <= 1, mode + " incorrect fill " + JSON.stringify(blue));
      if (mode === "webgl") {
        check(Math.abs(blue.inside - 6) <= 1, "Incorrect centre width " + JSON.stringify(blue));
        check(blue.peak >= 1.8 * blue.bare && blue.peak <= 3 * blue.bare, "Unexpected rim width " + JSON.stringify(blue));
      } else {
        // Blur can soften the entire interior in fallback mode.
        check(await fillAligned(volume) && blue.peak <= blue.bare + 1, "CSS displaced the rail");
      }
      await move(initial.x + 110, initial.y);
      await mouse.up();
      check(await value(volume) > 45, "Slider drag failed");
      await tab.setViewportSize({ width: 390, height: 720 });
      const inactive = await area(high);
      const range = await hold(low);
      check(Math.abs(await area(high) - inactive) < 1, "Inactive range thumb grew");
      await move(range.x + 65, range.y);
      await mouse.up();
      check(await value(low) > 35 && await value(high) === 80, "Range drag after resize failed");
      await tab.waitForTimeout(320);
      check(await low.evaluate(n => {
        const slider = n.closest(".pg-slider");
        const range = slider.querySelector(".pg-slider-range").getBoundingClientRect();
        const centres = [...slider.querySelectorAll(".pg-slider-thumb")].map(thumb => {
          const b = thumb.getBoundingClientRect();
          return b.left + b.width / 2;
        });
        return Math.abs(centres[0] - range.left) < 1 && Math.abs(centres[1] - range.right) < 1;
      }), "Range fill no longer joins the two thumb centres");
      const bottom = await hold(height);
      await move(bottom.x, bottom.y - 50);
      await mouse.up();
      check(await value(height) > 55, "Vertical drag failed");
      results[mode] = { blue, values: [await value(volume), await value(low), await value(high), await value(height)] };
      const pull = await hold(volume);
      const rail = await track.boundingBox();
      await move(rail.x + rail.width + 80, pull.y);
      await tab.waitForTimeout(280);
      const stretched = await track.boundingBox();
      check(await value(volume) === 100 && stretched.width > rail.width + 5 && stretched.height < rail.height,
        "Overdrag should stretch just the artwork at the limit");
      await mouse.up();
      await tab.waitForTimeout(400);
      check(Math.abs((await track.boundingBox()).width - rail.width) < 1, "Track did not settle");
      check(!await masked(), "Track mask remained after release");
      await tab.emulateMedia({ reducedMotion: "reduce" });
      const box = await area(volume), grip = await center(volume);
      await mouse.move(grip.x, grip.y);
      await mouse.down();
      await tab.waitForTimeout(200);
      check(Math.abs(await area(volume) - box) < 1, "Thumb grew with reduced motion");
      await mouse.up();
      await tab.emulateMedia({ reducedMotion: "no-preference" });
      await scene.locator("form").evaluate(form => form.reset());
      await tab.waitForTimeout(400);
      check(!await power.isChecked() && !await rtl.isChecked() && await value(volume) === 30, "Form reset failed");
      if (mode === "webgl") {
        await hold(volume);
        check(await masked(), "Expected a refracted rail before context loss");
        await scene.locator("canvas").evaluate(canvas => canvas.getContext("webgl2").getExtension("WEBGL_lose_context").loseContext());
        await scene.locator('[data-glass-renderer="css"]').waitFor();
        check(!await masked(), "Context loss left a gap in the track");
        await mouse.up();
      }
    }
    check(!errors.length, errors.join("\n"));
    return results;
  } finally {
    await tab.close();
  }
}
