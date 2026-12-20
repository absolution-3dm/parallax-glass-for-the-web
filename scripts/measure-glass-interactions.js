// Playwright CLI, scripts/glass-chrome.json. Open the local production
// preview at /robots.txt (no second animation). Use ?work=1 to count WebGL
// separately. The default run only records windows for an external meter.
// ?button=2 runs the other hero action. The wave and adaptive quality stay on.
async page => {
  const { origin, hostname, searchParams } = new URL(page.url());
  if (!["localhost", "127.0.0.1"].includes(hostname)) throw new Error("Use a local preview");
  const work = searchParams.has("work");
  const tab = await page.context().newPage();
  const assert = (ok, why) => { if (!ok) throw new Error(why); };
  const errors = [];
  tab.on("pageerror", e => errors.push(e.message));
  try {
    await tab.setViewportSize({ width: 1440, height: 900 });
    await tab.emulateMedia({ reducedMotion: "no-preference" });
    await tab.route(origin + "/_vercel/image?*", route => {
      const src = new URL(new URL(route.request().url()).searchParams.get("url"), origin);
      if (src.origin !== origin || !src.pathname.startsWith("/images/")) return route.abort();
      return route.continue({ url: src.href });
    });
    await tab.route("**/_vercel/insights/script.js", route => route.fulfill({ status: 204 }));
    await tab.route("https://fonts.googleapis.com/**", route => route.fulfill({ contentType: "text/css", body: "" }));
    await tab.mouse.move(6, 188);
    await tab.goto(origin + "/", { waitUntil: "domcontentloaded" });
    await tab.waitForFunction(() => document.querySelector(".opening")?.dataset.glassPlanes === "5" &&
      document.querySelectorAll('.opening [data-glass-optics="lit"]').length === 7 &&
      document.querySelector(".wallpaper img")?.naturalWidth, null, { timeout: 9000 });
    await tab.waitForTimeout(1500);
    const config = await tab.evaluate(work => {
      const hero = document.querySelector(".opening .artwork > canvas");
      const nav = document.querySelector(".landing").shadowRoot.querySelector("canvas[content]:not([inert])");
      if (work) {
        const counts = {};
        const add = (key, n) => counts[key] = (counts[key] || 0) + n;
        for (const [key, canvas] of Object.entries({ hero, nav })) {
          const gl = canvas.getContext("webgl2");
          const wrap = (name, before) => {
            const original = gl[name].bind(gl);
            gl[name] = (...args) => { before(...args); return original(...args); };
          };
          let viewport = gl.getParameter(gl.VIEWPORT), clip = gl.getParameter(gl.SCISSOR_BOX);
          let enabled = gl.isEnabled(gl.SCISSOR_TEST);
          const programs = new WeakMap();
          const lens = p => {
            if (!programs.has(p)) programs.set(p, !!gl.getUniformLocation(p, "uShells[0]"));
            return programs.get(p);
          };
          let refraction = lens(gl.getParameter(gl.CURRENT_PROGRAM));
          wrap("useProgram", p => { if (p) refraction = lens(p); });
          wrap("enable", k => { if (k === gl.SCISSOR_TEST) enabled = true; });
          wrap("disable", k => { if (k === gl.SCISSOR_TEST) enabled = false; });
          wrap("viewport", (...args) => viewport = args);
          wrap("scissor", (...args) => clip = args);
          wrap("drawArrays", () => {
            const box = enabled ? clip : viewport;
            const pass = key + (refraction ? "Lens" : "Filter");
            add(pass, 1);
            add(pass + "Pixels", box[2] * box[3]);
          });
          wrap("blitFramebuffer", (x, y, r, t) => add("blitPixels", (r - x) * (t - y)));
        }
        window.takeCounts = () => {
          const result = { ...counts };
          for (const key of Object.keys(counts)) delete counts[key];
          return result;
        };
      }
      return { dpr: devicePixelRatio, hero: [hero.width, hero.height], nav: [nav.width, nav.height] };
    }, work);
    const action = tab.locator(".intro-actions a").nth(searchParams.get("button") === "2" ? 1 : 0);
    const box = await action.boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    const rows = [];
    const sample = async (label, run) => {
      if (work) await tab.evaluate(() => window.takeCounts());
      const start = Date.now();
      await run();
      const end = Date.now();
      const counts = work ? await tab.evaluate(() => window.takeCounts()) : undefined;
      rows.push({ label, start, end, counts });
    };
    const sweep = async () => {
      for (let i = 0; i < 5; ++i) {
        await tab.mouse.move(x + 27, y + 4, { steps: 30 });
        await tab.mouse.move(x - 27, y - 4, { steps: 30 });
      }
    };
    await tab.mouse.move(x - 27, y - 4);
    await tab.waitForTimeout(850);
    await sample("stationary", () => tab.waitForTimeout(3200));
    await sample("hover", sweep);
    await tab.mouse.down();
    await tab.waitForTimeout(700);
    await sample("drag", sweep);
    await tab.mouse.move(x + 38, y, { steps: 12 });
    await tab.waitForTimeout(520);
    const held = await action.boundingBox();
    assert(held.width > box.width * 1.18 && held.height < box.height, "Lost press or drag deformation");
    await tab.mouse.up();
    await tab.mouse.move(6, 188);
    await tab.waitForTimeout(800);
    const rest = await action.boundingBox();
    assert(Math.abs(rest.x - box.x) < 0.5 && Math.abs(rest.width - box.width) < 0.5, "Did not settle");
    assert(tab.url() === origin + "/" && !errors.length, "Unexpected navigation or errors: " + errors);
    const ok = await tab.evaluate(({ hero, nav }) => {
      const same = (canvas, [w, h]) => canvas.width === w && canvas.height === h &&
        canvas.getContext("webgl2").getError() === 0;
      return !document.hidden && same(document.querySelector(".opening .artwork > canvas"), hero) &&
        same(document.querySelector(".landing").shadowRoot.querySelector("canvas[content]:not([inert])"), nav) &&
        document.querySelectorAll('.opening [data-glass-optics="lit"]').length === 7;
    }, config);
    assert(ok, "Quality or renderer changed");
    return { origin, config, box, held, rest, rows };
  } finally {
    await tab.close();
  }
}
