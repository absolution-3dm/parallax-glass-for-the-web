// Playwright CLI on local Vite with scripts/glass-chrome.json.
async page => {
  const { origin, hostname } = new URL(page.url());
  if (!["localhost", "127.0.0.1"].includes(hostname)) throw new Error("Use the Vite dev server");
  const tab = await page.context().newPage();
  const errors = [];
  tab.on("pageerror", error => errors.push(error.message));
  try {
    tab.setDefaultTimeout(5000);
    await tab.goto(origin + "/guides", { waitUntil: "domcontentloaded" });
    const render = await tab.evaluateHandle(async () => {
      const dependency = async name => {
        const file = performance.getEntriesByType("resource").find(r => new URL(r.name).pathname.endsWith("/" + name + ".js"));
        if (!file) throw new Error("Missing Vite dependency " + name);
        return (await import(file.name)).default;
      };
      const { createElement: h, useState } = await dependency("react");
      const { createRoot } = await dependency("react-dom_client");
      const { LiquidGlassStage } = await import("/registry/liquid-glass/liquid-glass-stage.tsx");
      const { SegmentedControl } = await import("/registry/liquid-glass/segmented-control.tsx");
      const host = document.createElement("div");
      host.id = "segmented-test";
      host.style.cssText = "position:fixed;top:0;left:0;width:min(540px,100vw);z-index:99999";
      document.body.append(host);
      const root = createRoot(host);
      const items = ["A", "B", "C", "D"].map(value => ({ value, label: value, disabled: value === "D" }));
      function Example({ label }) {
        const [value, setValue] = useState("B");
        return h(SegmentedControl, { items, value, "aria-label": label, onValueChange: next => {
          host.dataset.changes += next;
          if (next !== "A") setValue(next); // A is enabled but rejected by the parent.
        } });
      }
      return renderer => {
        host.dataset.changes = "";
        const label = matchMedia("(prefers-reduced-motion: reduce)").matches ? "Reduced" : "Standard";
        const backdrop = h("div", { style: { height: "100%", background: "#586680" } });
        root.render(h(LiquidGlassStage, { renderer, backdrop },
          h("div", { style: { display: "grid", placeItems: "center", height: 140 } },
            h(Example, { key: renderer + label, label }))));
      };
    });
    const scene = tab.locator("#segmented-test");
    const item = name => scene.getByRole("tab", { name, exact: true });
    const pressed = scene.locator(".glass-state-chip--pressed");
    const fill = scene.locator(".glass-state-chip__fill");
    const center = async node => {
      const b = await node.boundingBox();
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };
    const { mouse } = tab;
    const cdp = await tab.context().newCDPSession(tab);
    const touch = (type, ...touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
    const down = async p => { await mouse.move(p.x, p.y); await mouse.down(); };
    const move = p => mouse.move(p.x, p.y, { steps: 6 });
    const results = {};
    for (const mode of ["css", "webgl"]) {
      const check = (ok, message) => { if (!ok) throw new Error(mode + " " + message); };
      const mount = async reduced => {
        await tab.emulateMedia({ reducedMotion: reduced ? "reduce" : "no-preference" });
        await render.evaluate((draw, mode) => draw(mode === "css" ? "css" : "auto"), mode);
        await scene.getByRole("tablist", { name: reduced ? "Reduced" : "Standard" }).waitFor();
        await scene.locator('[data-glass-renderer="' + mode + '"]').waitFor();
      };
      const selection = async (name, changes) => {
        const active = await scene.getByRole("tab", { selected: true }).textContent();
        const calls = await scene.getAttribute("data-changes");
        check(active === name && calls === changes, "expected " + name + "/" + changes + ", got " + active + "/" + calls);
      };
      const settled = async (name, changes) => {
        await tab.waitForTimeout(650);
        await selection(name, changes);
        const target = await center(item(name));
        check(Math.abs((await center(fill)).x - target.x) < 1, "fill stranded away from " + name);
        check(Math.abs((await pressed.boundingBox()).height - 40) < 1, "chip stayed enlarged");
        check(await fill.evaluate(n => Number(getComputedStyle(n).opacity) > .95), "resting fill did not return");
      };
      await tab.setViewportSize({ width: 800, height: 650 });
      await mount(false);
      const b = await center(item("B")), c = await center(item("C"));
      const midpoint = (b.x + c.x) / 2;
      await down(b);
      await tab.waitForTimeout(340);
      const held = await pressed.boundingBox();
      check(Math.abs(held.height - 56) < 1 && Math.abs(held.x + held.width / 2 - b.x) < 1, "unexpected lift");
      check(Math.abs(held.width / 76 - 1.14) < .02, "unexpected horizontal expansion");
      const labelScale = name => item(name).locator(".glass-segmented-label").evaluate(n => Number(getComputedStyle(n).scale));
      check(await labelScale("B") > 1.13 && await labelScale("C") === 1, "labels zoomed outside the lens");
      await pressed.locator(mode === "webgl" ? '.glass-segmented-drag-surface[data-glass-optics="lit"]' : ".glass-kit-paint").waitFor();
      await move({ x: midpoint, y: b.y });
      await tab.waitForTimeout(180);
      check(await labelScale("B") > 1.1 && await labelScale("C") > 1.1, "midpoint did not span both labels");
      await move(c);
      await tab.waitForTimeout(180);
      check((await center(pressed)).x > midpoint, "drag did not cross midpoint");
      await selection("B", "");
      await move(b);
      await tab.waitForTimeout(180);
      check((await center(pressed)).x < midpoint, "reversal did not follow pointer");
      await mouse.up();
      await settled("B", "");

      await touch("touchStart", b);
      await touch("touchMove", c);
      await tab.waitForTimeout(180);
      check((await center(pressed)).x > midpoint, "touch drag did not begin");
      await touch("touchCancel");
      await settled("B", "");
      await item("C").click();
      await settled("C", "C");

      await tab.setViewportSize({ width: 390, height: 650 });
      for (const [from, to, expected] of [["C", "B", "CB"], ["B", "A", "CBA"]]) {
        await down(await center(item(from)));
        await move(await center(item(to)));
        await mouse.up();
        await settled("B", expected);
      }
      await item("A").click();
      await settled("B", "CBAA");

      // End skips disabled D. The first rendered selection must already sit on C.
      await mount(true);
      await item("B").press("End");
      await tab.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await selection("C", "C");
      check(Math.abs((await center(fill)).x - (await center(item("C"))).x) < 1, "reduced motion still slides");
      results[mode] = { held: held.height, drag: true, cancel: true, rejection: true, reduced: true };
    }
    if (errors.length) throw new Error(errors.join("\n"));
    return results;
  } finally {
    await tab.close();
  }
}
