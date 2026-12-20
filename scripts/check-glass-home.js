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
    const button = name => tab.getByRole("button", { name, exact: true });
    const lit = '[data-glass-optics="lit"]';
    const hero = async () => {
      await tab.waitForFunction(() => {
        const panes = document.querySelectorAll(".hero-orbit__capsule-glass");
        const actions = document.querySelectorAll(".hero .hero-cta__glass");
        const scene = document.querySelector(".hero-media__scene");
        const hero = document.querySelector(".hero");
        return hero?.dataset.glassPlanes === "5" && scene?.naturalWidth &&
          scene.offsetWidth >= hero.clientWidth && scene.offsetHeight >= hero.clientHeight &&
          panes.length === 5 && actions.length === 2 && [...panes, ...actions].every(n =>
          n.dataset.glassOptics === "lit" && !n.querySelector(".glass-kit-paint") && getComputedStyle(n).backdropFilter === "none");
      });
      return tab.locator(".hero " + lit).count();
    };
    const arrived = id => tab.waitForFunction(id => {
      const section = document.getElementById(id);
      return location.hash === "#" + id && Math.abs(section.getBoundingClientRect().top -
        parseFloat(getComputedStyle(section).scrollMarginTop)) <= 2;
    }, id);
    // Vite preview serves the original files without Vercel image transforms.
    await tab.route(origin + "/_vercel/image?*", route => {
      const src = new URL(route.request().url()).searchParams.get("url");
      const image = new URL(src || "/", origin);
      if (image.origin !== origin || !image.pathname.startsWith("/images/")) return route.abort();
      return route.continue({ url: image.href });
    });
    await tab.setViewportSize({ width: 1440, height: 900 });
    await tab.goto(origin + "/");
    const host = tab.locator('[data-glass-layout="viewport"][data-glass-renderer="webgl"]');
    await host.waitFor({ state: "attached" });
    assert(await tab.locator("[data-glass-root]").count() === 1, "Expected one application root");
    await tab.locator(".site-nav-links .glass-segmented-surface" + lit).waitFor();
    const desktop = await hero();
    assert(await tab.locator(".hero .scene-art > canvas").count() === 1, "Expected a local hero canvas");
    const checkBand = () => tab.waitForFunction(() => {
      const bar = document.querySelector(".site-nav-links .glass-segmented-surface")?.getBoundingClientRect();
      const layer = document.querySelector(".home-page").shadowRoot?.querySelector("canvas")?.getBoundingClientRect();
      return bar && layer && layer.height < innerHeight / 2 && layer.width >= bar.width &&
        Math.abs(layer.left + layer.width / 2 - bar.left - bar.width / 2) <= 1;
    });
    await checkBand();
    const text = tab.locator(".hero-inner");
    assert(await text.evaluate(n => !n.assignedSlot?.closest("canvas")), "Rasterized the resting title");
    // Scroll the title into the refraction band. Its live text should stay
    // at device resolution even when the optical pass uses a smaller budget.
    await tab.evaluate(() => scrollTo({ top: 342, behavior: "instant" }));
    await tab.waitForFunction(() => {
      const canvas = document.querySelector(".hero-inner").assignedSlot?.closest("canvas");
      return canvas && canvas.width === Math.round(canvas.clientWidth * devicePixelRatio) &&
        canvas.height === Math.round(canvas.clientHeight * devicePixelRatio);
    });
    await tab.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await tab.waitForFunction(() => !document.querySelector(".hero-inner").assignedSlot?.closest("canvas"));
    const nav = tab.locator(".site-navigation");
    await nav.getByRole("tab", { name: "Home" }).hover();
    await tab.mouse.down();
    await nav.locator(".glass-segmented-drag-surface" + lit).waitFor();
    await tab.mouse.up();
    const top = (await nav.boundingBox()).y;
    await nav.getByRole("tab", { name: "Installation" }).click();
    await arrived("installation");
    const scroll = await tab.evaluate(() => scrollY);
    assert(scroll > 0 && Math.abs((await nav.boundingBox()).y - top) < 1, "Desktop navigation moved");

    const card = tab.locator(".installation-preview");
    await card.locator(".glass-pill-surface" + lit).waitFor();
    await tab.waitForFunction(() => document.querySelector(".showcase-card__scene")?.naturalWidth > 0);
    assert(await card.evaluate(n => !n.closest(".home-region").assignedSlot?.closest("canvas")),
      "Rasterized the installation controls outside the bar");
    await button("Switch to light").click();
    await card.locator('[data-glass-mode="light"]' + lit).waitFor();
    const choose = name => tab.getByRole("radio", { name, exact: true }).check();
    await choose("Icon Pill");
    await card.locator(".glass-pill-surface" + lit).nth(2).waitFor();
    await button("Favorite").click();
    assert(await button("Favorite").getAttribute("aria-pressed") === "true", "Lost icon toggle");
    await choose("Magnetic Pointer");
    await card.locator(".installation-preview__magnetic .glass-pill-surface" + lit).nth(2).waitFor();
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
    await tab.locator(".site-nav-mobile .glass-pill-surface" + lit).waitFor();
    const trigger = button("Open navigation");
    const menu = tab.locator("#site-nav-mobile-menu");
    await trigger.click();
    await menu.waitFor();
    await tab.waitForFunction(() => document.querySelector("#site-nav-mobile-menu")?.closest('[data-glass-optics="lit"]'));
    await tab.keyboard.press("Escape");
    await menu.waitFor({ state: "detached" });
    assert(await trigger.evaluate(n => n === document.activeElement), "Lost mobile menu focus");
    await trigger.click();
    await menu.getByRole("link", { name: "Home" }).click();
    await arrived("menu");
    await menu.waitFor({ state: "detached" });
    const mobile = await hero();

    // Navigating away must release the source canvases and restore a
    // fresh projection on return, including the compact hero preset.
    await tab.locator(".hero-cta[href='/customize']").click();
    await tab.locator(".customizer-preview " + lit).first().waitFor();
    assert(await tab.locator(".hero-media, .showcase-art").count() === 0, "Leaked a preview on route change");
    await tab.goBack();
    await hero();
    const restored = await tab.locator(".hero-media__scene").elementHandle();
    const returnedMain = await tab.locator("#top").elementHandle();

    // Target the viewport canvas, never a nested preview or a helper canvas.
    await host.evaluate(node => {
      const canvas = node.shadowRoot.querySelector("canvas");
      canvas.getContext("webgl2").getExtension("WEBGL_lose_context").loseContext();
    });
    await tab.waitForFunction(() => {
      const surfaces = document.querySelectorAll(".hero-orbit__capsule-glass,.hero-cta__glass,.site-nav-mobile .glass-pill-surface");
      return surfaces.length === 8 && [...surfaces].every(n =>
        !n.dataset.glassOptics && n.querySelector(".glass-kit-paint") && getComputedStyle(n).backdropFilter !== "none");
    });
    assert(await restored.evaluate(n => n === document.querySelector(".hero .hero-media__scene") &&
      n.isConnected && n.offsetWidth && n.offsetHeight), "Failed to restore the original hero artwork");
    assert(await returnedMain.evaluate(n => n.isConnected && n === document.getElementById("top")), "Replaced the page");
    assert(await returnedMain.evaluate(n => !n.shadowRoot?.querySelector("canvas") &&
      !n.firstElementChild.shadowRoot?.querySelector("canvas")), "Leaked an active section");
    await trigger.click();
    await menu.getByRole("link", { name: "Installation" }).click();
    await arrived("installation");
    await tab.addInitScript(() => { delete WebGL2RenderingContext.prototype.texElementSubImage2D; });
    await tab.goto(origin + "/");
    await tab.locator(".refraction-banner").waitFor();
    assert(await tab.locator(".hero .hero-cta__glass").first().evaluate(n =>
      !n.dataset.glassOptics && n.querySelector(".glass-kit-paint") && getComputedStyle(n).backdropFilter !== "none"),
      "Missing initial CSS fallback");
    await trigger.click();
    await menu.getByRole("link", { name: "Installation" }).click();
    await arrived("installation");
    assert(!errors.length, errors.join("\n"));
    return { desktop, scroll, mobile, previews: 6, contextLoss: true, cssOnly: true };
  } finally {
    await tab.close();
  }
}
