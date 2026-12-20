// Playwright CLI probe for the Vite MVP. Only this fresh tab gets the
// experimental shader. The public component API and Registry stay unchanged.
// Use scripts/glass-chrome.json on /auto, then /auto?order=BAAB for a
// counterbalanced repeat. Run in isolation. Times are GPU query durations
// (including background copies, filtering and composition) and rAF intervals,
// in ms. These do not measure presented FPS or power.
// playwright-cli open http://127.0.0.1:5193/auto --config=scripts/glass-chrome.json
// playwright-cli run-code --filename=scripts/measure-glass-instances.js
// Optional launcher query parameters: only=7 limits timing to one scene,
// raw=1 returns all samples, order=BAAB reverses the sequence.
async page => {
  const { hostname, origin, searchParams } = new URL(page.url());
  if (!["localhost", "127.0.0.1"].includes(hostname)) throw new Error("Use a local Vite server");
  const viewport = { width: 1280, height: 800 };
  const context = await page.context().browser().newContext({ viewport, deviceScaleFactor: 2 });
  const tab = await context.newPage();
  const assert = (ok, why) => { if (!ok) throw new Error(why); };
  const reports = [];
  tab.on("pageerror", err => reports.push(err.message));
  tab.on("console", msg => {
    if (msg.type() === "warning" && msg.text().includes("Using CSS glass")) reports.push(msg.text());
  });

  // The cheap copy and the instanced draw both read the same input texture.
  // Include the complete shadow support, offset and edge AA. Where expanded
  // quads overlap, both run the original full ray stack and write identical
  // pixels with blending off. Do not drop a neighbouring shadow or bevel.
  const vertex = `#version 300 es
  uniform vec2 uViewport;
  uniform vec4 uShells[8];
  uniform mediump int uCount;
  flat out highp ivec2 lensRange;
  uniform float u_shadowFactor, u_shadowExpand;
  uniform vec2 u_shadowPosition;
  void main() {
    vec4 box = uShells[gl_InstanceID];
    vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
    float tail = u_shadowFactor > 0.0 ? 5.0 * u_shadowExpand : 0.0;
    vec2 pad = vec2(2.0 + tail) + abs(u_shadowPosition);
    // A disjoint quad only needs to test its own outline and shadow.
    // Overlapping support uses the original candidate and shadow logic.
    lensRange = ivec2(gl_InstanceID, gl_InstanceID + 1);
    for (int i = 0; i < uCount; ++i) {
      if (i == gl_InstanceID) continue;
      vec4 other = uShells[i];
      vec2 room = max(box.xy - other.xy - other.zw, other.xy - box.xy - box.zw);
      if (all(lessThanEqual(room, 2.0 * pad))) lensRange = ivec2(0, uCount);
    }
    vec2 p = box.xy - pad + corner * (box.zw + 2.0 * pad);
    gl_Position = vec4((p / uViewport * 2.0 - 1.0) * vec2(1, -1), 0, 1);
  }`;
  function instrument(source) {
    function replace(anchor, next) {
      assert(source.split(anchor).length === 2, "Unexpected renderer source at " + anchor);
      source = source.replace(anchor, () => next);
    }
    // Compare the original full stack and its instanced equivalent.
    // The instanced shader owns its uniform locations on every pass.
    replace("const scrollLayers = page &&", "const scrollLayers = false && page &&");
    replace("function makeProgram(gl, fragment, deferCheck = false)",
      "function makeProgram(gl, fragment, deferCheck = false, vertex = vertexShader)");
    replace("[gl.VERTEX_SHADER, vertexShader]", "[gl.VERTEX_SHADER, vertex]");
    replace("const program = prepared?.program ?? makeProgram(gl, fragmentShader(scrolling));", `
      const probe = projection?.page && window.glassProbe;
      const instanced = probe && probe.variant === "B";
      const fragment = fragmentShader(scrolling);
      const program = prepared?.program ?? (instanced ? makeProgram(gl,
        fragment.replace("in vec2 pagePoint;", "flat in highp ivec2 lensRange; uniform vec2 uPixelSize; vec2 pagePoint;")
          .replace("for (int i = 0; i < uCount; ++i) {\\n    vec4 shell = uShells[i];",
            "for (int i = lensRange.x; i < lensRange.y; ++i) {\\n    vec4 shell = uShells[i];")
          .replace("void main() {", "void main() { pagePoint = vec2(gl_FragCoord.x * uPixelSize.x, uViewport.y - gl_FragCoord.y * uPixelSize.y);"),
        false, ${JSON.stringify(vertex)}) : makeProgram(gl, fragment));
      const copy = instanced && makeProgram(gl, fragment.slice(0, fragment.indexOf("vec4 samplePage(")) +
        "void main() { color = rawPage(pageUV(pagePoint)); }");
      const copyView = copy && gl.getUniformLocation(copy, "uViewport");
      const copySource = copy && gl.getUniformLocation(copy, "uSource");
      const pixelSize = copy && gl.getUniformLocation(program, "uPixelSize");
      if (probe) probe.renderer = instanced ? "B" : "A";
    `);
    replace("gl.deleteProgram(program);\n  }\n  function restoreCss", `gl.deleteProgram(program);
    if (copy) gl.deleteProgram(copy);
  }
  function restoreCss`);
    replace("const firstRow = Math.round(offset * scale);", `
      if (probe) probe.start(gl);
      const firstRow = Math.round(offset * scale);`);
    replace("gl.drawArrays(gl.TRIANGLES, 0, 3);", `
      if (probe) probe.pass(group.count);
      if (!instanced) gl.drawArrays(gl.TRIANGLES, 0, 3);
      else {
        gl.useProgram(copy);
        gl.uniform2f(copyView, stage.width, stage.height);
        if (index) gl.uniform4f(copySource, stage.height, -stage.height, 0, h);
        else gl.uniform4f(copySource, (view.top - firstRow) / scale, view.rows / scale, view.head, view.rows);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.useProgram(program);
        gl.uniform2f(pixelSize, stage.width / w, stage.height / h);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, group.count);
      }`);
    replace("drawnOffset = offset;", `
      if (probe) probe.end(gl, uploaded);
      drawnOffset = offset;`);
    return source;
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
        variant: "A", draws: 0, passes: 0, uploads: 0, queries: [], maxGroup: 0,
        start(gl) {
          if (!this.timing) return;
          const query = gl.createQuery();
          gl.beginQuery(this.ext.TIME_ELAPSED_EXT, query);
          this.queries.push(query);
        },
        pass(count) {
          this.passes++;
          this.maxGroup = Math.max(this.maxGroup, count);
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
    const order = searchParams.get("order") === "BAAB" ? "BAAB" : "ABBA";
    const result = { viewport, dpr: 2, quality: "high", order, runs: [] };
    const scenarios = [
      ["portal", 1, 1, ".av-portal"],
      ["page", 4, 3, ".av-portal"],
      ["depth", 6, 5, "#ad-stack"],
      ["depth", 7, 1, ".ad-samples > div:first-child"],
      ["depth", 8, 5, "#ad-stack"],
      ["depth", 12, 6, "#ad-details"],
    ];
    const button = name => tab.getByRole("button", { name, exact: true }).first();
    const quality = tab.getByLabel("Rendering quality", { exact: true });
    const root = tab.locator(".av-document, .ad-document");
    const selected = scenarios.filter(([, n]) => !searchParams.has("only") || n === Number(searchParams.get("only")));
    assert(selected.length, "No such lens count");
    for (const [route, count, layers, panel] of selected) {
      // A fresh demo for each scene. Keep the same DOM and trajectory across
      // variants. Toggle CSS to tear down the previous program before linking.
      await tab.goto("about:blank");
      await tab.goto(origin + "/auto#" + route);
      if (route !== "depth") await button("Open portal").click();
      else if (count >= 7) {
        // A diagnostic with only the bar, dock and five independent lenses.
        if (count === 7) {
          await button("Toggle Artwork").click();
          await button("Toggle Stack").click();
          await tab.addStyleTag({ content: ".ad-palette { display:none }" });
        }
        if (count === 12) await button("Toggle Details").click();
        // Eight active lenses = default Depth plus two of the five samples.
        if (count === 8) await tab.addStyleTag({ content: ".ad-samples > div:nth-child(n+3) { display:none }" });
        await button("Stress test").click();
      }
      await tab.mouse.move(4, 404);
      await tab.evaluate(() => document.fonts.ready);
      for (const variant of order) {
        await quality.selectOption("css");
        await tab.waitForFunction(() => !document.querySelector("[data-glass-planes]"));
        await tab.evaluate(variant => {
          window.glassProbe.variant = variant;
          window.scrollTo({ top: 0, behavior: "instant" });
        }, variant);
        await tab.waitForTimeout(160);
        await quality.selectOption("high");
        try {
          await tab.waitForSelector('[data-glass-active="' + count + '"][data-glass-renderer="webgl"][data-glass-ratio="2.00"]',
            { timeout: 6200 });
        } catch (error) { throw problem ?? new Error(reports.join("\n") || error.message); }
        const report = await root.evaluate(async (host, { variant, count, layers, panel }) => {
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
            if (count === 7) {
              const x = Math.round(-60 + 55 * Math.sin(angle));
              const y = Math.round(-92 + 66 * Math.cos(angle));
              mount.style.transform = "translate(" + x + "px," + y + "px)";
              return;
            }
            mount.style.left = Math.round(640 + 166 * Math.sin(angle)) + "px";
            mount.style.top = Math.round(228 + 115 * Math.cos(angle)) + "px";
          };
          const scroll = step => window.scrollTo({ top: 10 * step, behavior: "instant" });
          probe.ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
          assert(probe.ext, "GPU timer unavailable");
          const debug = gl.getExtension("WEBGL_debug_renderer_info");
          const device = debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL);
          position(0);
          scroll(0);
          await wait(480);
          check();

          // Read back only outside the timed section, before discard. Compare
          // the complete viewport including shadow tails, labels and seams.
          async function compare(key) {
            probe.image = null;
            probe.capture = true;
            scroll(key);
            await wait(330);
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
          const pixels = await compare(6);
          if (pixels) assert(pixels.max <= 1, "Pixel mismatch " + JSON.stringify(pixels));

          async function measure(update) {
            position(0);
            scroll(0);
            await wait(260);
            for (let i = 1; i <= 12; ++i) { await frame(); update(i); }
            let prev = await frame();
            gl.getParameter(probe.ext.GPU_DISJOINT_EXT);
            probe.draws = probe.passes = probe.uploads = probe.maxGroup = 0;
            probe.timing = true;
            const raf = [];
            for (let i = 13; i <= 60; ++i) {
              update(i);
              const t = await frame();
              raf.push(t - prev);
              prev = t;
            }
            probe.timing = false;
            const { draws, passes, uploads, maxGroup } = probe;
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
            const metrics = data => {
              data.sort((a, b) => a - b);
              const round = n => Math.round(1000 * n) / 1000;
              return { p50: round(data[Math.ceil(data.length * .5) - 1]), p95: round(data[Math.ceil(data.length * .95) - 1]),
                mean: round(data.reduce((a, b) => a + b, 0) / data.length) };
            };
            return { draws, passes, maxGroup, uploads, gpu: metrics(gpu), raf: metrics(raf),
              overBudget: gpu.filter(ms => ms > 1000 / 60).length, lateCallbacks: raf.filter(ms => ms > 24).length,
              gpuSamples: gpu.map(ms => Math.round(ms * 1000) / 1000) };
          }
          const drag = await measure(position);
          const scrolling = await measure(scroll);
          assert(scrollY === 600, "Scroll failed");
          await wait(320);
          probe.draws = 0;
          await wait(340);
          return { device, pixels, drag, scrolling, idle: probe.draws };
        }, { variant, count, layers, panel });
        assert(report.idle === 0, "Redrawing while idle");
        result.runs.push({ route, variant, count, layers, ...report });
        assert(!reports.length, reports.join("\n"));
      }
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
          probe.capture = true;
          probe.image = null;
          window.scrollTo({ top: 42, behavior: "instant" });
          await new Promise(resolve => setTimeout(resolve, 300));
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
      const rows = result.runs.filter(run => run.count === count);
      for (const job of ["drag", "scrolling"]) {
        const [A, B] = ["A", "B"].map(variant => {
          const runs = rows.filter(run => run.variant === variant).map(run => run[job]);
          const times = runs.flatMap(run => run.gpuSamples).sort((a, b) => a - b);
          return {
            n: times.length, p50: times[Math.ceil(.5 * times.length) - 1], p95: times[Math.ceil(.95 * times.length) - 1],
            lateCallbacks: runs.reduce((sum, row) => sum + row.lateCallbacks, 0),
          };
        });
        summary.push({ route, count, layers, job, A, B, gpuTimeChangePct: +(100 * (B.p50 / A.p50 - 1)).toFixed(1),
          maxDifference: Math.max(...rows.map(row => row.pixels?.max ?? 0)) });
      }
    }
    return { device: result.runs[0].device, order, viewport, dpr: 2, quality: "high", summary, stripes: result.stripes };
  } finally { await context.close(); }
}
