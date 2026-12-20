// Playwright CLI regression for the Vite MVP. B uses the default renderer.
// A draws the full viewport. R replays the previous retained-buffer path.
// All variants are isolated in this tab. Use order=ARBBRA for all three.
// Use scripts/glass-chrome.json on /auto, then /auto?order=BAAB for a
// counterbalanced repeat. Run in isolation. Times are GPU query durations
// (including background copies, filtering and composition) and rAF intervals,
// in ms. These do not measure presented FPS or power.
// playwright-cli open http://127.0.0.1:5193/auto --config=scripts/glass-chrome.json
// playwright-cli run-code --filename=scripts/measure-glass-dirty.js
// Optional launcher query parameters: only=4 limits timing to one scene,
// raw=1 returns all samples, order=BAAB reverses the sequence.
// trace=1 runs an independent compositor test in Chrome.
// scroll=layers compares full-size intermediate passes with the default
// scroll path for the 5-, 6- and 8-layer Depth scenes. Add layers=8 to
// isolate overlap. trace=1 measures presentation in a separate run.
// scroll=experimental replays the separate scroll-copy experiment in B.
async page => {
  const { hostname, origin, searchParams } = new URL(page.url());
  if (!["localhost", "127.0.0.1"].includes(hostname)) throw new Error("Use a local Vite server");
  const viewport = { width: 1280, height: 800 };
  const experimentalScroll = searchParams.get("scroll") === "experimental";
  const compareLayers = searchParams.get("scroll") === "layers";
  const context = await page.context().browser().newContext({ viewport, deviceScaleFactor: 2 });
  const tab = await context.newPage();
  const assert = (ok, why) => { if (!ok) throw new Error(why); };
  const reports = [];
  tab.on("pageerror", err => reports.push(err.message));
  tab.on("console", msg => {
    if (msg.type() === "warning" && msg.text().includes("Using CSS glass")) reports.push(msg.text());
  });

  // Keep shaders, quality, DOM, cache and trajectories identical. Only
  // the final pass and the WebGL preservation flag differ across variants.
  function instrument(source) {
    function replace(anchor, next) {
      assert(source.split(anchor).length === 2, "Unexpected renderer source at " + anchor);
      source = source.replace(anchor, () => next);
    }
    replace("const budget = projection?.page ?", `
      const probe = projection?.page && window.glassProbe;
      const retained = probe?.variant === "R";
      const fullFrame = !${compareLayers} && probe?.variant === "A";
      const enableLayers = !${experimentalScroll} && (!${compareLayers} || probe?.variant === "B");
      if (probe) probe.renderer = probe.variant;
      const budget = projection?.page ?`);
    replace("if (page.passes >= 3 && !layer", "if (enableLayers && page.passes >= 3 && !layer");
    replace("const scrollLayers = page &&", "const scrollLayers = enableLayers && page &&");
    if (compareLayers) {
      // Isolate render throughput from the vsync interval, after measuring
      // real scrolls. All replays use the current window and native inputs.
      replace("function draw(event) {", `
        if (probe) probe.replay = () => {
          drawnOffset = offset - 1;
          draw({ changedElements: [] });
        };
        function draw(event) {`);
    }
    replace("preserveDrawingBuffer: !!layer || retain", "preserveDrawingBuffer: !!layer || retain || retained");
    replace("if (page.portals.length && !layer && portalCopy", "if (!fullFrame && !retained && page.portals.length && !layer && portalCopy");
    replace("if (front && portalCopy && stablePage", "if (front && (portalCopy || retained) && stablePage");
    replace("if (box.width < w || box.height < h) portalDamage = box;", `
      if (retained) sharedDamage = lensDamage(bounds, previousRects, materials[last], slot, stage, w, h);
      else if (box.width < w || box.height < h) portalDamage = box;`);
    replace("portalCopy.draw(", "if (probe) probe.copied++; portalCopy.draw(");
    replace("const firstRow = Math.round(offset * scale);", `
      if (probe) probe.start(gl);
      const firstRow = Math.round(offset * scale);`);
    if (experimentalScroll) {
      replace("const budget = projection?.page ?", "let readPage; const budget = projection?.page ?");
      replace("if (framebuffer) gl.deleteFramebuffer(framebuffer);", `
        if (readPage) gl.deleteFramebuffer(readPage);
        if (framebuffer) gl.deleteFramebuffer(framebuffer);`);
      replace("let damage = sharedDamage;", `
        let damage = sharedDamage;
        let scrollCopy = false;
        if (probe?.variant === "B" && ready && !partitionChanged && !resized && !materialChanged &&
            !material.shellBlur && previousCount === bounds.count && group.count &&
            offset !== drawnOffset && start === 0 && !foreground && !layer &&
            !sourceDirty && !layerChanged && !shifted && !sections.length) {
          const footprint = pass => lensDamage(pass.bounds, pass.bounds.rects, material, 0, stage, w, h);
          const here = footprint(passes[index]);
          if (index >= 2 && index < last && passes[index - 1].bounds.count) {
            // Ping-pong target already holds this frame's pass i-2. The only
            // difference outside lens i is the previous lens and its label.
            const prior = footprint(passes[index - 1]);
            const x = Math.min(here.x, prior.x), y = Math.min(here.y, prior.y);
            damage = { x, y, width: Math.max(here.x + here.width, prior.x + prior.width) - x,
              height: Math.max(here.y + here.height, prior.y + prior.height) - y };
          } else if (here.width * here.height < 0.6 * w * h) {
            // A scroll changes every background row. Seed the destination
            // from the current input before scissoring the optical draw.
            damage = here;
            scrollCopy = true;
          }
        }`);
      replace("gl.enable(gl.SCISSOR_TEST);\n          gl.scissor(damage.x, damage.y, damage.width, damage.height);", `
          if (scrollCopy) {
            if (!destination) gl.clear(gl.COLOR_BUFFER_BIT);
            if (index) {
              gl.bindFramebuffer(gl.READ_FRAMEBUFFER, stack.target(index - 1).framebuffer);
              gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
            } else {
              // The base is a vertical ring with native top-down rows.
              if (!readPage) {
                readPage = gl.createFramebuffer();
                gl.bindFramebuffer(gl.READ_FRAMEBUFFER, readPage);
                gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
                if (gl.checkFramebufferStatus(gl.READ_FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
                  throw new Error("Page cache is not readable");
              } else gl.bindFramebuffer(gl.READ_FRAMEBUFFER, readPage);
              const head = (view.head + firstRow - view.top) % rows;
              const n = Math.min(rows - head, h);
              gl.blitFramebuffer(0, head, w, head + n, 0, h, w, h - n, gl.COLOR_BUFFER_BIT, gl.NEAREST);
              if (n < h) gl.blitFramebuffer(0, 0, w, h - n, 0, h - n, w, 0, gl.COLOR_BUFFER_BIT, gl.NEAREST);
            }
            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, destination);
          }
          gl.enable(gl.SCISSOR_TEST);
          gl.scissor(damage.x, damage.y, damage.width, damage.height);`);
    }
    replace("gl.drawArrays(gl.TRIANGLES, 0, 3);", `
      if (probe) probe.pass(damage, ${experimentalScroll ? "scrollCopy" : "false"}, w, h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);`);
    replace("drawnOffset = offset;", `
      if (probe?.moves && offset !== drawnOffset) probe.moves.push([performance.now(), offset]);
      if (probe) probe.end(gl, uploaded);
      drawnOffset = offset;`);
    return source;
  }

  // Optional separate pass with real pointer input and a compositor scroll.
  // No timers or pixel reads here. Only count renderer PipelineReporter
  // events between the marks. A callback alone does not prove presentation.
  async function trace(panel) {
    const cdp = await context.newCDPSession(tab);
    const events = [];
    cdp.on("Tracing.dataCollected", ({ value }) => {
      for (const e of value) {
        if (e.name === "PipelineReporter" || e.name.startsWith("probe-")) events.push(e);
      }
    });
    let tracing = false;
    try {
      await tab.waitForTimeout(550);
      const handle = await tab.locator(panel + " :is(.av-handle,.ad-handle)").boundingBox();
      const x = handle.x + 28, y = handle.y + 17;
      await tab.mouse.move(x, y);
      await cdp.send("Tracing.start", { categories: "-*,disabled-by-default-devtools.timeline.frame,blink.user_timing",
        transferMode: "ReportEvents" });
      tracing = true;
      const mark = name => tab.evaluate(key => { performance.mark("probe-" + key); }, name);
      await tab.mouse.down();
      await tab.waitForTimeout(200);
      await mark("drag");
      for (const dx of [-330, 110, -330, 110]) await tab.mouse.move(x + dx, y - 20, { steps: 20 });
      await mark("released");
      await tab.mouse.up();
      const moved = await tab.locator(panel + " :is(.av-handle,.ad-handle)").boundingBox();
      assert(Math.abs(moved.x - handle.x - 110) < 2, "Drag missed the front panel");
      await tab.mouse.move(3, 401);
      await tab.waitForTimeout(400);
      await tab.evaluate(() => { window.glassProbe.moves = []; });
      await mark("scroll");
      for (const yDistance of compareLayers ? [-1800, 1200] : [-600]) {
        await cdp.send("Input.synthesizeScrollGesture", {
          x: 55, y: 420, yDistance, speed: 600, gestureSourceType: "mouse", preventFling: true,
        });
      }
      await mark("stopped");
      await tab.waitForTimeout(260);
      assert(await tab.evaluate(() => Math.abs(scrollY - 600) <= 2 && !!document.querySelector('[data-glass-renderer="webgl"]')),
        "Incomplete compositor gesture");
      const complete = new Promise(resolve => cdp.once("Tracing.tracingComplete", resolve));
      await cdp.send("Tracing.end");
      await complete;
      tracing = false;
      function tally(from, to) {
        const start = events.find(e => e.name === "probe-" + from);
        const end = events.find(e => e.name === "probe-" + to);
        const seen = new Set(), states = {};
        for (const event of events) {
          const r = event.args?.frame_reporter;
          if (!r || event.pid !== start.pid || event.ts < start.ts || event.ts >= end.ts) continue;
          const key = [r.frame_source, r.frame_sequence, r.layer_tree_host_id].join("-");
          if (seen.has(key)) continue;
          seen.add(key);
          states[r.state] = (states[r.state] || 0) + 1;
        }
        assert(seen.size > 0, "Missing compositor events");
        return { ms: (end.ts - start.ts) / 1000, states };
      }
      // Submission cadence and presentation events answer different questions.
      const moves = await tab.evaluate(() => window.glassProbe.moves);
      assert(moves.length > 2 && (!compareLayers || Math.max(...moves.map(m => m[1])) >= 1790),
        "Renderer did not follow the scroll gesture");
      const elapsed = moves.at(-1)[0] - moves[0][0];
      const intervals = moves.slice(1).map(([t], i) => t - moves[i][0]).sort((a, b) => a - b);
      return { drag: tally("drag", "released"), scrolling: tally("scroll", "stopped"),
        updates: moves.length, updatesPerSecond: +(1000 * (moves.length - 1) / elapsed).toFixed(2),
        updateP95: +intervals[Math.ceil(.95 * intervals.length) - 1].toFixed(2) };
    } finally {
      if (tracing) await cdp.send("Tracing.end").catch(() => {});
      await cdp.detach();
    }
  }

  try {
    let problem;
    await tab.route("**/studio/render-glass.ts*", async route => {
      try {
        const response = await route.fetch();
        await route.fulfill({ response, body: instrument(await response.text()) });
      } catch (error) { problem = error; await route.abort(); }
    });
    await tab.addInitScript(() => {
      window.glassProbe = {
        variant: "A", draws: 0, passes: 0, uploads: 0, queries: [], clipped: 0, copied: 0, area: 0,
        start(gl) {
          if (!this.timing) return;
          const query = gl.createQuery();
          gl.beginQuery(this.ext.TIME_ELAPSED_EXT, query);
          this.queries.push(query);
        },
        pass(rect, copied, w, h) {
          this.passes++;
          this.clipped += +!!rect;
          this.copied += +copied;
          this.area += rect ? rect.width * rect.height / (w * h) : 1;
        },
        end(gl, uploaded) {
          if (this.timing) gl.endQuery(this.ext.TIME_ELAPSED_EXT);
          this.draws++;
          this.uploads += +uploaded;
          if (this.capture) {
            const data = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
            gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, data);
            this.image = data;
          }
        },
      };
    });
    const order = searchParams.get("order") || "ABBA";
    assert(["ABBA", "BAAB", "ARBBRA", "RBAABR", "BARRAB"].includes(order), "Unknown test order");
    assert(!compareLayers || !order.includes("R"), "Use ABBA or BAAB for scroll=layers");
    const result = { viewport, dpr: 2, quality: "high", experimentalScroll, compareLayers, order,
      browser: context.browser().version(), runs: [] };
    const scenarios = compareLayers ? [
      ["depth", 6, 5, "#ad-stack"],
      ["depth", 12, 6, "#ad-details"],
      ["depth", 12, 8, "#ad-details"],
    ] : [
      ["portal", 1, 1, ".av-portal"],
      ["page", 4, 3, ".av-portal"],
      ["depth", 6, 5, "#ad-stack"],
      ["depth", 8, 5, "#ad-stack"],
      ["depth", 12, 6, "#ad-details"],
    ];
    const button = name => tab.getByRole("button", { name, exact: true }).first();
    const quality = tab.getByLabel("Rendering quality", { exact: true });
    const root = tab.locator(".av-document, .ad-document");
    const selected = scenarios.filter(([, n, layers]) =>
      (!searchParams.has("only") || n === Number(searchParams.get("only"))) &&
      (!searchParams.has("layers") || layers === Number(searchParams.get("layers"))));
    assert(selected.length, "No such lens count");
    for (const [route, count, layers, panel] of selected) {
      // A fresh demo for each scene. Keep the same DOM and trajectory across
      // variants. Toggle CSS to tear down the previous program before linking.
      await tab.goto("about:blank");
      await tab.goto(origin + "/auto#" + route);
      if (route !== "depth") await button("Open portal").click();
      else if (count >= 8) {
        if (count === 12) await button("Toggle Details").click();
        // Eight active lenses = default Depth plus two of the five samples.
        if (count === 8) await tab.addStyleTag({ content: ".ad-samples > div:nth-child(n+3) { display:none }" });
        await button("Stress test").click();
        if (layers === 8) await button("Overlap samples").click();
      }
      await tab.mouse.move(4, 404);
      await tab.evaluate(() => document.fonts.ready);
      // Keep the lower panels and initial position identical before sampling.
      await tab.locator(panel).evaluate(mount => {
        mount.style.left = "640px";
        mount.style.top = "343px";
      });
      await tab.waitForTimeout(650);
      for (const variant of order) {
        await quality.selectOption("css");
        await tab.waitForFunction(() => !document.querySelector("[data-glass-planes]"));
        await tab.evaluate(({ variant, panel }) => {
          window.glassProbe.variant = variant;
          const mount = document.querySelector(panel);
          mount.style.left = "640px";
          mount.style.top = "343px";
          window.scrollTo({ top: 0, behavior: "instant" });
        }, { variant, panel });
        await tab.waitForTimeout(160);
        await quality.selectOption("high");
        try {
          await tab.waitForSelector('[data-glass-active="' + count + '"][data-glass-renderer="webgl"][data-glass-ratio="2.00"]',
            { timeout: 15000 });
        } catch (error) { throw problem ?? new Error(reports.join("\n") || error.message); }
        if (searchParams.get("trace") === "1") {
          result.runs.push({ route, count, variant, layers, ...await trace(panel) });
          continue;
        }
        const report = await root.evaluate(async (host, { variant, count, layers, panel, experimentalScroll, compareLayers }) => {
          const probe = window.glassProbe;
          const canvas = host.shadowRoot.querySelector("canvas");
          const gl = canvas.getContext("webgl2");
          const mount = document.querySelector(panel);
          const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
          const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
          const assert = (ok, why) => { if (!ok) throw new Error(why); };
          const check = () => assert(canvas.isConnected && !gl.isContextLost() && !document.hidden &&
            canvas.width === 2560 && canvas.height === 1600 && probe.renderer === variant &&
            +host.dataset.glassPlanes === layers && +host.dataset.glassActive === count &&
            +host.dataset.glassTotal === count && mount.querySelector('[data-glass-optics="lit"]'),
            "Unequal workload " + JSON.stringify(host.dataset));
          const position = step => {
            const angle = Math.PI * step / 24;
            mount.style.left = Math.round(640 + 166 * Math.sin(angle)) + "px";
            mount.style.top = Math.round(228 + 115 * Math.cos(angle)) + "px";
          };
          const scroll = step => window.scrollTo({ top: 10 * step, behavior: "instant" });
          assert(gl.getContextAttributes().preserveDrawingBuffer === (variant === "R"), "Unexpected buffer retention");
          probe.ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
          assert(probe.ext, "GPU timer unavailable");
          const debug = gl.getExtension("WEBGL_debug_renderer_info");
          const device = debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL);
          position(0);
          scroll(0);
          await wait(420);
          // Traverse the next chapter once to equalize preview and cache state.
          scroll(63);
          await wait(260);
          scroll(0);
          await wait(260);
          check();

          // Read back only outside the timed section, before discard. Compare
          // the complete viewport including shadow tails, labels and seams.
          async function compare(key, move) {
            probe.image = null;
            probe.capture = true;
            move();
            await wait(145);
            probe.capture = false;
            const pixels = probe.image;
            assert(pixels && pixels.some(n => n), "No live WebGL pixels");
            probe.baselines ??= {};
            if (!probe.baselines[key]) {
              probe.baselines[key] = pixels;
              return;
            }
            const reference = probe.baselines[key];
            let max = 0, changed = 0, total = 0, overOne = 0;
            for (let i = 0; i < pixels.length; ++i) {
              const d = Math.abs(pixels[i] - reference[i]);
              max = Math.max(max, d);
              changed += +(d > 0);
              overOne += +(d > 1);
              total += d;
            }
            return { max, changed, overOne, mae: total / pixels.length };
          }
          const pixels = {};
          // After a series of adjacent frames, compare the cumulative result
          // before the next full scroll update can hide stale pixels.
          if (!probe.checked) probe.checked = new Set();
          if (!probe.checked.has(variant)) {
            for (let step = 1; step < 7; step++) { await frame(); position(step); }
            await frame();
            for (const [name, move] of [
              ["move", () => position(7)],
              ["jump", () => position(34)],
              ["scroll", () => scroll(26)],
              ["wrap", () => scroll(63)],
              ["dragAcrossWrap", () => position(18)],
              ["reverse", () => scroll(5)],
              ["after", () => position(14)],
            ]) {
              const diff = await compare(name, move);
              if (diff) {
                pixels[name] = diff;
                assert(diff.max <= 1, "Pixel mismatch " + name + " " + JSON.stringify(diff));
              }
            }
            probe.checked.add(variant);
          }

          async function measure(update) {
            position(0);
            scroll(0);
            await wait(260);
            for (let i = 1; i <= 12; ++i) { await frame(); update(i); }
            await frame();
            let prev = performance.now();
            gl.getParameter(probe.ext.GPU_DISJOINT_EXT);
            probe.draws = probe.passes = probe.uploads = probe.clipped = probe.copied = probe.area = 0;
            probe.timing = true;
            const raf = [];
            for (let i = 13; i <= 60; ++i) {
              update(i);
              await frame();
              const t = performance.now();
              raf.push(t - prev);
              prev = t;
            }
            probe.timing = false;
            const { draws, passes, uploads, clipped, copied, area } = probe;
            const queries = probe.queries.splice(0);
            for (let i = 0; i < 120 && queries.some(q => !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)); ++i) await frame();
            assert(!gl.getParameter(probe.ext.GPU_DISJOINT_EXT), "Disjoint GPU timer");
            const gpu = queries.map(q => {
              assert(gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE), "Missing GPU timer");
              const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
              gl.deleteQuery(q);
              return ms;
            });
            check();
            assert(gpu.length >= 40 && gpu.length === draws && passes >= draws, "Lost samples " + gpu.length);
            if (update === position) {
              const full = !compareLayers && variant === "A";
              const copies = compareLayers || variant === "B" ? draws : 0;
              assert(passes === draws && clipped === (full ? 0 : draws) && copied === copies &&
                !uploads && (full || area / passes < .3),
                "Unexpected drag work " + JSON.stringify({ draws, passes, clipped, copied, uploads, area }));
            } else if (experimentalScroll && variant === "B") {
              assert(clipped >= draws * .9, "Missing experimental scroll clipping");
            } else {
              const optimized = !experimentalScroll && (!compareLayers || variant === "B");
              const expected = optimized ? Math.max(0, layers - 3) : 0;
              assert(!copied && passes === layers * draws && clipped === expected * draws,
                "Unexpected scroll work " + JSON.stringify({ draws, passes, clipped, copied, expected }));
            }
            const metrics = data => {
              data.sort((a, b) => a - b);
              const round = n => Math.round(1000 * n) / 1000;
              return { p50: round(data[Math.ceil(data.length * .5) - 1]), p95: round(data[Math.ceil(data.length * .95) - 1]),
                mean: round(data.reduce((a, b) => a + b, 0) / data.length) };
            };
            return { draws, passes, clipped, copied, area: +(area / passes).toFixed(4), uploads, gpu: metrics(gpu), raf: metrics(raf),
              overBudget: gpu.filter(ms => ms > 1000 / 60).length, lateCallbacks: raf.filter(ms => ms > 24).length,
              callbackSamples: raf.map(ms => Math.round(ms * 1000) / 1000),
              gpuSamples: gpu.map(ms => Math.round(ms * 1000) / 1000) };
          }
          const drag = await measure(position);
          const scrolling = await measure(scroll);
          assert(scrollY === 600, "Scroll failed");
          await wait(320);
          const replay = [];
          if (compareLayers) {
            // Discard two warm-up batches. A batch is ten complete render
            // submissions of the settled stack with no uploads or readbacks.
            for (let i = 0; i < 9; i++) {
              const q = gl.createQuery();
              probe.passes = probe.uploads = probe.clipped = 0;
              gl.getParameter(probe.ext.GPU_DISJOINT_EXT);
              gl.beginQuery(probe.ext.TIME_ELAPSED_EXT, q);
              for (let j = 0; j < 10; j++) probe.replay();
              gl.endQuery(probe.ext.TIME_ELAPSED_EXT);
              gl.flush();
              for (let j = 0; j < 120 && !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE); j++) await frame();
              assert(gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE) &&
                !gl.getParameter(probe.ext.GPU_DISJOINT_EXT), "Invalid replay timer");
              assert(!probe.uploads && probe.passes === 10 * layers &&
                probe.clipped === (variant === "B" ? 10 * (layers - 3) : 0), "Unequal replay work");
              if (i >= 2) replay.push(+(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e7).toFixed(3));
              gl.deleteQuery(q);
            }
            check();
          }
          probe.draws = 0;
          await wait(340);
          return { device, pixels, drag, scrolling, replay, idle: probe.draws };
        }, { variant, count, layers, panel, experimentalScroll, compareLayers });
        assert(report.idle === 0, "Redrawing while idle");
        result.runs.push({ route, variant, count, layers, ...report });
        assert(!reports.length, reports.join("\n"));
      }
    }
    if (searchParams.get("trace") === "1") {
      assert(!reports.length, reports.join("\n"));
      return result;
    }
    // Validate both themes separately from timing. Resize, drag the real
    // handle and compare the panel plus its complete surrounding shadow.
    await tab.goto("about:blank");
    await tab.goto(origin + "/auto#portal");
    await button("Open portal").click();
    await button("Stripes").click();
    result.stripes = {};
    for (const theme of ["dark", "light"]) {
      if (theme === "light") await button("Light material").click();
      for (const variant of ["A", "B"]) {
        await quality.selectOption("css");
        await tab.waitForFunction(() => !document.querySelector("[data-glass-planes]"));
        assert(await tab.locator(".av-panel .glass-kit-base").isVisible(), "Lost CSS glass");
        await tab.setViewportSize(viewport);
        await tab.evaluate(variant => {
          window.glassProbe.variant = variant;
          const panel = document.querySelector(".av-portal");
          panel.style.left = "304px";
          panel.style.top = "112px";
          window.scrollTo({ top: 0, behavior: "instant" });
        }, variant);
        await quality.selectOption("high");
        await tab.waitForSelector('.av-panel[data-glass-optics="lit"]');
        await tab.setViewportSize({ width: 960, height: 680 });
        await tab.waitForTimeout(350);
        const handle = await tab.locator(".av-handle").boundingBox();
        await tab.mouse.move(handle.x + 16, handle.y + 16);
        await tab.mouse.down();
        await tab.mouse.move(handle.x + 164, handle.y + 88, { steps: 12 });
        await tab.mouse.up();
        await tab.mouse.move(2, 8);
        await tab.waitForTimeout(400);
        const diff = await tab.evaluate(async ({ theme, variant }) => {
          const probe = window.glassProbe;
          const node = document.querySelector(".av-panel");
          const r = node.getBoundingClientRect();
          if (Math.abs(r.left - 452) > 1 || Math.abs(r.top - 184) > 1 || node.dataset.glassMode !== theme ||
              node.dataset.glassOptics !== "lit" || probe.renderer !== variant) throw new Error("Invalid striped drag");
          // Sample the final drag pose before scrolling can wipe out a stale edge.
          const mount = document.querySelector(".av-portal");
          const left = mount.style.left;
          mount.style.left = "420px";
          await new Promise(resolve => setTimeout(resolve, 150));
          probe.capture = true;
          probe.image = null;
          const clipped = probe.clipped;
          mount.style.left = left;
          await new Promise(resolve => setTimeout(resolve, 150));
          if (variant === "B" && probe.clipped === clipped) throw new Error("Resized drag did not clip");
          probe.capture = false;
          const data = probe.image;
          if (!data || data.length !== 1920 * 1360 * 4) throw new Error("Missing resized pixels");
          if (variant === "A") { probe.reference = data; return; }
          let max = 0, changed = 0;
          for (let y = Math.floor(r.top) - 50; y < r.bottom + 50; ++y) {
            for (let x = Math.floor(r.left) - 50; x < r.right + 50; ++x) {
              for (let dy = 0; dy < 2; ++dy) {
                const p = ((1359 - 2 * y - dy) * 1920 + 2 * x) * 4;
                for (let i = p; i < p + 8; ++i) {
                  const d = Math.abs(data[i] - probe.reference[i]);
                  max = Math.max(max, d);
                  changed += +(d > 0);
                }
              }
            }
          }
          return { max, changed };
        }, { theme, variant });
        if (diff) {
          assert(diff.max <= 1, "Stripe mismatch " + theme + " " + JSON.stringify(diff));
          result.stripes[theme] = diff;
        }
      }
    }
    assert(!reports.length, reports.join("\n"));
    if (searchParams.get("raw") === "1") return result;
    const summary = [];
    for (const [route, count, layers] of selected) {
      const rows = result.runs.filter(run => run.count === count && run.layers === layers);
      for (const job of ["drag", "scrolling"]) {
        const [A, B, R] = (order.includes("R") ? ["A", "B", "R"] : ["A", "B"]).map(variant => {
          const group = rows.filter(run => run.variant === variant);
          const replay = job === "scrolling" ? group.flatMap(run => run.replay).sort((a, b) => a - b) : [];
          const runs = group.map(run => run[job]);
          const times = runs.flatMap(run => run.gpuSamples).sort((a, b) => a - b);
          return {
            n: times.length, replayP50: replay[Math.ceil(replay.length / 2) - 1], copies: runs.reduce((sum, row) => sum + row.copied, 0),
            refractionArea: runs[0].area, p50: times[Math.ceil(.5 * times.length) - 1], p95: times[Math.ceil(.95 * times.length) - 1],
            lateCallbacks: runs.reduce((sum, row) => sum + row.lateCallbacks, 0),
          };
        });
        summary.push({ route, count, layers, job, A, B, R, vsRetainedPct: R && +(100 * (B.p50 / R.p50 - 1)).toFixed(1),
          gpuTimeChangePct: +(100 * (B.p50 / A.p50 - 1)).toFixed(1),
          maxDifference: Math.max(...rows.flatMap(row => Object.values(row.pixels).map(p => p.max))) });
      }
    }
    return { device: result.runs[0].device, order, experimentalScroll, compareLayers, viewport, dpr: 2, quality: "high", summary, stripes: result.stripes };
  } finally { await context.close(); }
}
