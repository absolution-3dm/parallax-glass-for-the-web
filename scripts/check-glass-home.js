// Playwright CLI on the local homepage with scripts/glass-chrome.json.
async page => {
  const { hostname, origin } = new URL(page.url());
  if (!["localhost", "127.0.0.1"].includes(hostname)) throw new Error("Use the local playground");
  const tab = await page.context().newPage();
  try {
    tab.setDefaultTimeout(5500);
    const assert = (ok, message) => { if (!ok) throw new Error(message); };
    const errors = [];
    tab.on("pageerror", error => errors.push(error.message));
    tab.on("console", msg => {
      if (msg.text().includes("Too many active WebGL contexts")) errors.push(msg.text());
    });
    const button = name => tab.getByRole("button", { name, exact: true });
    const lit = '[data-glass-optics="lit"]';
    const stretch = async (action, checkLens) => {
      await tab.mouse.move(5, 200);
      const node = await action.elementHandle();
      await tab.waitForFunction(n => !n.hasAttribute("data-ios-pointer-attracted"), node);
      const box = await action.boundingBox();
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      await tab.mouse.move(x, y);
      await tab.mouse.down();
      await tab.waitForFunction(({ node, box }) => node.getBoundingClientRect().width > box.width * 1.05, { node, box });
      // End inside the original button. A native link drag or a click
      // after a meaningful pull would both break this interaction.
      await tab.mouse.move(x + 38, y, { steps: 9 });
      await tab.waitForFunction(({ node, box, x }) => {
        const rect = node.getBoundingClientRect();
        const dx = rect.left + rect.width / 2 - x;
        return dx > 7 && dx < 9 && rect.width > box.width * 1.18 && rect.height < box.height;
      }, { node, box, x });
      await checkLens?.();
      await tab.mouse.up();
      await tab.mouse.move(5, 200);
      await tab.waitForFunction(n => !n.hasAttribute("data-ios-pointer-attracted"), node);
      const rest = await action.boundingBox();
      assert(Math.abs(rest.x - box.x) < 0.5 && Math.abs(rest.width - box.width) < 0.5, "Button did not settle");
    };
    const hero = async () => {
      await tab.waitForFunction(() => {
        const panes = document.querySelectorAll(".plate");
        const actions = document.querySelectorAll(".opening .intro-actions .pg-surface");
        const scene = document.querySelector(".wallpaper img");
        const hero = document.querySelector(".opening");
        return hero?.dataset.glassPlanes === "5" && scene?.naturalWidth &&
          scene.offsetWidth >= hero.clientWidth && scene.offsetHeight >= hero.clientHeight &&
          panes.length === 5 && actions.length === 2 && [...panes, ...actions].every(n =>
          n.dataset.glassOptics === "lit" && !n.querySelector(".glass-kit-paint") && getComputedStyle(n).backdropFilter === "none");
      });
      return tab.locator(".opening " + lit).count();
    };
    const arrived = path => tab.waitForFunction(path =>
      location.pathname === path && !location.hash && scrollY === 0 &&
      document.querySelector('.site-nav-links [aria-current="page"]')?.getAttribute("href") === path, path);
    // Vite preview serves the original files without Vercel image transforms.
    await tab.route(origin + "/_vercel/image?*", route => {
      const src = new URL(route.request().url()).searchParams.get("url");
      const image = new URL(src || "/", origin);
      if (image.origin !== origin || !image.pathname.startsWith("/images/")) return route.abort();
      return route.continue({ url: image.href });
    });
    await tab.setViewportSize({ width: 1440, height: 900 });
    await tab.goto(origin + "/", { waitUntil: "domcontentloaded" });
    const host = tab.locator('[data-glass-layout="viewport"][data-glass-renderer="webgl"]');
    await host.waitFor({ state: "attached" });
    assert(await tab.locator("[data-glass-root]").count() === 1, "Expected one application root");
    await tab.locator(".site-nav-glass" + lit).waitFor();
    const desktop = await hero();
    await tab.evaluate(() => document.fonts.ready);
    await stretch(tab.locator(".intro-actions a[href='/installation']"));
    await stretch(tab.locator(".intro-actions a[href='/customize']"));
    assert(tab.url() === origin + "/", "Elastic drag activated a hero link");
    assert(await tab.locator(".opening .artwork > canvas").count() === 1, "Expected a local hero canvas");
    const checkBand = () => tab.waitForFunction(() => {
      const bar = document.querySelector(".site-nav-glass")?.getBoundingClientRect();
      const layer = document.querySelector(".landing").shadowRoot?.querySelector("canvas")?.getBoundingClientRect();
      return bar && layer && layer.height < innerHeight / 2 && layer.width >= bar.width &&
        Math.abs(layer.left + layer.width / 2 - bar.left - bar.width / 2) <= 1;
    });
    await checkBand();
    const nav = tab.locator(".landing-nav");
    const top = (await nav.boundingBox()).y;
    // A compositor-only bounce is invisible to scrollY and client rects.
    // Both the glass and its controls must move with the sticky sections.
    assert(await nav.evaluate(node => {
      const anchor = node.assignedSlot?.parentElement;
      const canvas = node.closest(".landing").shadowRoot.querySelector("canvas");
      if (!anchor?.contains(canvas) || getComputedStyle(anchor).position !== "sticky" ||
          getComputedStyle(document.documentElement).overscrollBehaviorY !== "auto") return false;
      // A shift of the sticky layer must carry the fixed descendants too.
      const y = element => element.getBoundingClientRect().top;
      const headerTop = y(node), stripTop = y(canvas);
      anchor.style.translate = "0 15px";
      const aligned = y(node) === headerTop + 15 && y(canvas) === stripTop + 15;
      anchor.style.removeProperty("translate");
      return aligned;
    }), "Navigation and glass do not share native elastic scrolling");
    assert(await nav.locator(".site-nav-glass .glass-surface, [role=tab]").count() === 0,
      "Expected a single navigation surface with ordinary links");
    // Scrolling through the gallery must preserve both the title canvas
    // and the selected route, even at the end of the document.
    const title = await tab.locator(".opening-grid").elementHandle();
    const source = await title.evaluateHandle(n => n.assignedSlot.closest("canvas"));
    for (const y of [346, 820, await tab.evaluate(() => document.documentElement.scrollHeight)]) {
      await tab.evaluate(y => scrollTo({ top: y, behavior: "instant" }), y);
      await tab.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
      assert(await title.evaluate((n, original) => n.assignedSlot?.closest("canvas") === original &&
        original.isConnected && original.width === Math.round(original.clientWidth * devicePixelRatio) &&
        original.height === Math.round(original.clientHeight * devicePixelRatio), source), "Replaced or resampled title");
      assert(await nav.locator('a[href="/"][aria-current="page"]').count() === 1, "Scroll changed the current page");
    }
    assert(await host.evaluate(n => n.shadowRoot.querySelector("canvas").getContext("webgl2").getError() === 0),
      "Navigation texture upload failed");
    const scroll = await tab.evaluate(() => scrollY);
    assert(scroll > 0 && Math.abs((await nav.boundingBox()).y - top) < 1, "Desktop navigation moved");
    assert(await tab.locator(".live-example, main details").count() === 0, "Other tabs still rendered on Home");
    await nav.getByRole("link", { name: "Guides" }).click();
    await arrived("/guides");
    await tab.getByRole("heading", { name: "Guides", level: 1 }).waitFor();
    await tab.locator("main details").first().waitFor();
    await tab.keyboard.press("Shift+Tab");
    assert(await nav.getByRole("link", { name: "Installation" }).evaluate(n => n === document.activeElement),
      "Primary links are not in tab order");
    await tab.keyboard.press("Enter");
    await arrived("/installation");
    await tab.goBack();
    await arrived("/guides");
    await tab.goForward();
    await arrived("/installation");

    const card = tab.locator(".live-example");
    await card.locator('[data-slot="button"] > .pg-surface' + lit).waitFor();
    await tab.waitForFunction(() => document.querySelector(".demo-image img")?.naturalWidth > 0);
    assert(await card.evaluate(n => {
      const c = n.closest("section").assignedSlot?.closest("canvas");
      return c && c.width === Math.round(c.clientWidth * devicePixelRatio);
    }), "Downsampled installation controls");
    const choose = async name => {
      const option = tab.getByRole("radio", { name, exact: true });
      await option.check();
      const item = await option.getAttribute("value");
      assert((await card.locator("pre").textContent()).includes("/r/" + item + ".json"), "Wrong command for " + name);
      const example = await tab.locator(".usage pre").textContent();
      assert(example.includes(item === "liquid-glass-magnetic-pointer" ? "<IOSPointer" : "<GlassRoot>"),
        "Missing root for " + name);
      await card.locator(lit).first().waitFor();
    };
    // Native controls transform their wrapper. Compare the shader's last
    // uploaded rectangle with the real lens after each transition settles.
    const aligned = () => tab.waitForFunction(() => {
      const lens = document.querySelector(".live-example .pg-surface");
      const canvas = document.querySelector(".live-example .artwork > canvas");
      if (!lens || !canvas || lens.parentElement.getAnimations().some(a => a.playState === "running")) return false;
      const gl = canvas.getContext("webgl2");
      const program = gl.getParameter(gl.CURRENT_PROGRAM);
      const location = program && gl.getUniformLocation(program, "uShells[0]");
      if (!location) return false;
      const actual = gl.getUniform(program, location);
      const frame = canvas.getBoundingClientRect(), box = lens.getBoundingClientRect();
      return [box.left - frame.left, box.top - frame.top, box.width, box.height]
        .every((value, i) => Math.abs(value - actual[i]) < 0.5);
    });
    await choose("Button");
    await stretch(button("Save palette"), aligned);
    await button("Save palette").hover();
    await tab.mouse.down();
    await aligned();
    await tab.mouse.up();
    await aligned();
    assert(await button("Saved").getAttribute("aria-pressed") === "true", "Lost button state");
    await choose("Icon Button");
    await card.locator('[data-slot="icon-button"] > .pg-surface' + lit).nth(2).waitFor();
    await button("Favorite").click();
    assert(await button("Favorite").getAttribute("aria-pressed") === "true", "Lost icon button state");
    await choose("Switch");
    const toggle = card.getByRole("switch", { name: "Notifications" });
    await toggle.click();
    assert(!(await toggle.isChecked()), "Switch did not toggle");
    await choose("Slider");
    const thumb = card.getByRole("slider", { name: "Brightness" });
    await thumb.press("ArrowRight");
    assert(await thumb.getAttribute("aria-valuenow") === "66", "Slider keyboard change failed");
    await thumb.hover();
    const start = await thumb.boundingBox();
    await tab.mouse.down();
    await tab.mouse.move(start.x - 48, start.y + start.height / 2, { steps: 8 });
    await tab.mouse.up();
    assert(Number(await thumb.getAttribute("aria-valuenow")) < 60, "Slider drag failed");
    await aligned();
    await choose("Segmented Control");
    await card.getByRole("tab", { name: "Motion" }).press("ArrowLeft");
    await card.getByRole("tab", { name: "Overview", selected: true }).waitFor();
    await choose("Tab Bar");
    await card.getByRole("tab", { name: "Home" }).press("ArrowRight");
    await card.getByRole("tabpanel", { name: "Search" }).waitFor();
    await tab.getByRole("tab", { name: "Compositions" }).click();
    await choose("Glass Surface");
    await button("Switch to light").click();
    await card.locator('[data-glass-mode="light"]' + lit).waitFor();
    await choose("Icon Pill");
    await card.locator(".glass-pill-surface" + lit).nth(2).waitFor();
    await button("Favorite").click();
    assert(await button("Favorite").getAttribute("aria-pressed") === "true", "Lost icon toggle");
    await choose("Magnetic Pointer");
    await card.locator("[data-ios-pointer-target] .pg-surface" + lit).nth(2).waitFor();
    await choose("Capsule");
    await card.locator(".installation-preview__capsule " + lit).first().waitFor();
    await choose("Morph Menu");
    await card.locator(".glass-shell" + lit).first().waitFor();
    await button("Close menu").click();
    await button("Open menu").waitFor();
    await choose("Navigation");
    await card.locator(".glass-segmented-surface" + lit).waitFor();

    // Drag the real selection after the preview changes size.
    await tab.setViewportSize({ width: 1210, height: 830 });
    await checkBand();
    const motion = card.getByRole("tab", { name: "Motion" });
    const optics = card.getByRole("tab", { name: "Optics" });
    await motion.hover();
    const end = await optics.boundingBox();
    await tab.mouse.down();
    await tab.mouse.move(end.x + end.width / 2, end.y + end.height / 2, { steps: 10 });
    await tab.mouse.up();
    await card.getByRole("tab", { name: "Optics", selected: true }).waitFor();

    await tab.setViewportSize({ width: 390, height: 844 });
    await tab.locator(".landing-mobile .pg-surface" + lit).waitFor();
    const trigger = button("Open navigation");
    const menu = tab.locator("#site-nav-mobile-menu");
    await trigger.click();
    await menu.waitFor();
    await menu.locator('a[href="/installation"][aria-current="page"]').waitFor();
    await tab.waitForFunction(() => document.querySelector("#site-nav-mobile-menu")?.closest('[data-glass-optics="lit"]'));
    await tab.keyboard.press("Escape");
    await menu.waitFor({ state: "detached" });
    assert(await trigger.evaluate(n => n === document.activeElement), "Lost mobile menu focus");
    await trigger.click();
    await menu.getByRole("link", { name: "Home" }).click();
    await arrived("/");
    await menu.waitFor({ state: "detached" });
    const mobile = await hero();

    // Navigating away must release the source canvases and restore a
    // fresh projection on return, including the compact hero preset.
    await tab.locator(".intro-actions a[href='/customize']").click();
    await arrived("/customize");
    await tab.locator(".customizer-preview " + lit).first().waitFor();
    assert(await tab.locator(".wallpaper, .demo-image").count() === 0, "Leaked a preview on route change");
    await nav.locator(".landing-mobile .pg-surface" + lit).waitFor();
    await nav.locator(".site-brand").click();
    await arrived("/");
    await hero();
    const restored = await tab.locator(".wallpaper img").elementHandle();
    const returnedMain = await tab.locator("#top").elementHandle();

    // A long document must use a viewport-sized canvas instead of keeping
    // all its sections at device resolution. Exercise both transitions.
    const spacer = await returnedMain.evaluateHandle(main => {
      const node = document.createElement("section");
      node.style.height = "24000px";
      main.append(node);
      return node;
    });
    await tab.waitForFunction(() => {
      const viewport = document.querySelector(".landing").shadowRoot?.querySelector("canvas");
      return viewport?.clientHeight === innerHeight && !document.querySelector("main").shadowRoot?.querySelector("canvas") &&
        document.querySelector(".landing-mobile .pg-surface")?.dataset.glassOptics === "lit";
    });
    await spacer.evaluate(node => node.remove());
    await tab.waitForFunction(() => !!document.querySelector("main").shadowRoot?.querySelector("canvas"));
    await hero();

    // Target the viewport canvas, never a nested preview or a helper canvas.
    await host.evaluate(node => {
      const canvas = node.shadowRoot.querySelector("canvas");
      canvas.getContext("webgl2").getExtension("WEBGL_lose_context").loseContext();
    });
    await tab.waitForFunction(() => {
      const surfaces = document.querySelectorAll(".plate,.intro-actions .pg-surface,.landing-mobile .pg-surface");
      return surfaces.length === 8 && [...surfaces].every(n =>
        !n.dataset.glassOptics && n.querySelector(".glass-kit-paint") && getComputedStyle(n).backdropFilter !== "none");
    });
    assert(await restored.evaluate(n => n === document.querySelector(".opening .wallpaper img") &&
      n.isConnected && n.offsetWidth && n.offsetHeight), "Failed to restore the original hero artwork");
    assert(await returnedMain.evaluate(n => n.isConnected && n === document.getElementById("top")), "Replaced the page");
    assert(await nav.evaluate(node => !node.slot && getComputedStyle(node).position === "fixed"),
      "Did not release the navigation after context loss");
    assert(await returnedMain.evaluate(n => !n.shadowRoot?.querySelector("canvas") &&
      !n.firstElementChild.shadowRoot?.querySelector("canvas")), "Leaked an active section");
    await trigger.click();
    await menu.getByRole("link", { name: "Installation" }).click();
    await arrived("/installation");
    await card.waitFor();
    await tab.addInitScript(() => { delete WebGL2RenderingContext.prototype.texElementSubImage2D; });
    await tab.goto(origin + "/", { waitUntil: "domcontentloaded" });
    await tab.locator(".refraction-banner").waitFor();
    assert(await tab.locator(".opening .intro-actions .pg-surface").first().evaluate(n =>
      !n.dataset.glassOptics && n.querySelector(".glass-kit-paint") && getComputedStyle(n).backdropFilter !== "none"),
      "Missing initial CSS fallback");
    await trigger.click();
    await menu.getByRole("link", { name: "Installation" }).click();
    await arrived("/installation");
    const save = button("Save palette");
    await save.scrollIntoViewIfNeeded();
    await stretch(save);
    await save.hover();
    assert(await save.locator(".pg-surface").evaluate(n =>
      !!n.style.getPropertyValue("--glass-highlight-strength")), "No CSS pointer light on button");
    await save.click();
    await button("Saved").waitFor();
    assert(!errors.length, errors.join("\n"));
    return { desktop, scroll, mobile, previews: 12, elasticPress: true, contextLoss: true, cssOnly: true };
  } finally {
    await tab.close();
  }
}
