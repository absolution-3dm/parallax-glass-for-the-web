// Playwright CLI on a local /auto. Exercise real scroll geometry, hit testing,
// selection, document growth, renderer teardown and sibling flow scenes.
async page => {
  const url = new URL(page.url());
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("Use the local demo");
  await page.setViewportSize({ width: 1320, height: 858 });
  await page.goto(url.origin + "/auto#scroll");
  await page.reload();
  await page.waitForSelector('[data-glass-layout="scroll"][data-glass-renderer="webgl"]', { timeout: 5500 });
  const assert = (ok, label) => { if (!ok) throw new Error(label); };
  const settle = () => page.waitForTimeout(280);
  const button = name => page.getByRole("button", { name, exact: true }).first();
  const journal = page.locator(".ag-journal");
  const read = async () => {
    await settle();
    return journal.evaluate(host => {
      const canvas = host.shadowRoot?.querySelector("canvas");
      const viewport = host.getBoundingClientRect();
      const bar = host.querySelector(".aj-header")?.getBoundingClientRect();
      const dock = host.querySelector(".aj-footer")?.getBoundingClientRect();
      return { y: host.scrollTop, content: host.scrollHeight, height: host.clientHeight,
        backing: canvas?.clientHeight ?? 0, next: host.querySelectorAll(".aj-entry")[1].getBoundingClientRect().top,
        lit: host.querySelectorAll('[data-glass-optics="lit"]').length,
        pinned: (!bar || Math.abs(bar.top - viewport.top) <= 1) && (!dock || Math.abs(dock.bottom - viewport.bottom) <= 1),
        active: host.querySelector(".aj-pages span")?.textContent };
    });
  };
  const initial = await read();
  assert(initial.lit === 6 && initial.pinned && initial.height === initial.backing && initial.content > 3 * initial.height, "Expected a bounded scroll canvas");
  const canvas = await journal.locator("canvas").elementHandle();
  const body = await journal.locator(".aj-stories").elementHandle();
  await button("Next entry").click();
  await page.waitForFunction(() => document.querySelector(".aj-pages span")?.textContent === "02");
  await page.waitForTimeout(650);
  await button("Save entry").click();
  assert(await journal.locator(".aj-entry").nth(1).getByLabel("Saved").count() === 1, "Wrong saved entry");
  await journal.evaluate(host => host.scrollTop = 325);
  const reference = await read();
  assert(reference.active === "01" && reference.pinned, "Stale article after a fast scroll");
  for (const name of ["Show sticky header", "Show sticky header", "Show floating dock", "Show floating dock", "Add entry"]) {
    await button(name).click();
    const state = await read();
    assert(state.pinned && state.y === reference.y && Math.abs(state.next - reference.next) < 1, "Content jumped on " + name);
    assert(await canvas.evaluate(node => node.isConnected), "Canvas recreated on " + name);
  }
  assert((await read()).content > initial.content, "New article did not extend the document");
  for (const mode of ["css", "auto"]) {
    await page.getByRole("combobox").selectOption(mode);
    const state = await read();
    assert(state.y === reference.y && Math.abs(state.next - reference.next) < 1, "Lost scroll on " + mode);
    assert(state.lit === (mode === "css" ? 0 : 6), "Wrong renderer after " + mode);
    assert(await body.evaluate(node => node.isConnected), "Remounted the article list");
  }
  await button("Read note").click();
  assert(await journal.locator(".aj-prose").count() === 1, "Scrolled button lost hit testing");
  await button("Large text").click();
  await page.setViewportSize({ width: 390, height: 844 });
  const mobile = await read();
  assert(mobile.height === mobile.backing && mobile.pinned && mobile.lit === 6, "Failed mobile resize");
  assert(await journal.evaluate(el => el.scrollWidth <= el.clientWidth), "Horizontal overflow");
  await journal.evaluate(el => el.scrollTop = el.scrollHeight);
  assert((await read()).active === "06", "Did not reach the end after reflow");
  await button("Show sticky header").click();
  await button("Show floating dock").click();
  assert((await read()).backing === 0, "No glass but still rendering");
  await button("Show floating dock").click();
  await page.waitForSelector('[data-glass-renderer="webgl"]');
  const y = (await read()).y;
  await journal.evaluate(node => node.shadowRoot.querySelector("canvas").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext());
  await page.waitForFunction(() => !document.querySelector(".ag-journal").shadowRoot.querySelector("canvas"));
  const lost = await read();
  assert(lost.lit === 0 && Math.abs(lost.y - y) <= 1, "CSS restoration after context loss");
  await journal.locator(".aj-read").last().click();
  assert(await journal.locator(".aj-read").last().getAttribute("aria-expanded") === "true", "Lost final button");

  const flow = await page.evaluate(async () => {
    const host = document.createElement("section");
    host.style.cssText = "position:fixed;top:0;left:0;width:340px;z-index:40";
    host.innerHTML = `<div style="overflow:hidden;position:relative">
      <div class="glass-shell" style="position:absolute;right:0;top:0;width:60px;height:40px"></div>
      <div style="padding:16px;background:#522eb2"><input value="Hello glass"></div>
      <p style="margin:0;background:#213549">Ordinary text</p></div><p style="margin:0">After</p>`;
    const card = host.firstElementChild;
    const input = host.querySelector("input");
    document.querySelector("[data-glass-root]").append(host);
    const size = () => [card.offsetHeight, host.lastElementChild.offsetTop];
    const before = size();
    input.focus();
    input.setSelectionRange(1, 4);
    try {
      await new Promise(resolve => setTimeout(resolve, 650));
      const after = size();
      const alive = card.dataset.glassRenderer === "webgl" && document.activeElement === input &&
        input.selectionStart === 1 && input.selectionEnd === 4;
      card.lastElementChild.textContent = "Wrap these words into new lines. ".repeat(12);
      await new Promise(resolve => setTimeout(resolve, 250));
      return { before, after, alive, grown: size() };
    } finally { host.remove(); }
  });
  assert(flow.alive && flow.after.join() === flow.before.join() && flow.grown[0] > flow.after[0] && flow.grown[0] === flow.grown[1], "Broken block flow " + JSON.stringify(flow));
  return { desktop: initial, mobile, flow };
}
