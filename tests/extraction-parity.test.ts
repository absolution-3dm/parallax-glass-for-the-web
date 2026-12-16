import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import registry from "../registry.json";
import { fragmentShader } from "../registry/liquid-glass/studio/refraction-shaders";

const root = resolve(import.meta.dirname, "..");

describe("LiquidGlass extraction contract", () => {
  it("refracts every lens in one stage draw using a two-dimensional ray", () => {
    const renderer = readFileSync(resolve(root, "registry/liquid-glass/studio/render-glass.ts"), "utf8");
    expect(renderer).toContain("gl.texElementSubImage2D(");
    expect(renderer.match(/gl\.drawArrays\(/g)).toHaveLength(1);
    expect(fragmentShader).toContain("float bend = studioRefraction(depth)");
    expect(fragmentShader).toContain("vec2 ray = -normal *");
    expect(fragmentShader.match(/= transmitted\(/g)).toHaveLength(1);
    expect(fragmentShader).toContain("u_refDispersion");
  });

  it("traces each lower layer at the refracted coordinates and lights the stack in reverse", () => {
    const stack = fragmentShader.slice(fragmentShader.indexOf("vec4 shadeGlass("));
    expect(stack).toContain("for (int i = uCount - 1; i >= 0; --i)");
    expect(stack).toContain("intersectLayer(i, q, pixel");
    expect(stack).toContain("q += hit.ray");
    expect(stack).toContain("intersectLayer(i, red, pixel");
    expect(stack).toContain("intersectLayer(i, blue, pixel");
    const composite = stack.slice(stack.indexOf("vec4 through = transmitted(q,"));
    expect(composite).toContain("for (int i = 0; i < uCount; ++i)");
    expect(composite).toContain("lightSurface(painted, hit.surface, through, hit.point,");
  });

  it("adds only highlights and reflections over the finished navigation bar on press", () => {
    const trace = fragmentShader.slice(fragmentShader.indexOf("vec4 shadeGlass("), fragmentShader.indexOf("void main("));
    expect(trace).toContain("if (i == uDrag) continue;");
    expect(trace).toContain("selectionCoverage(hit.point, pixel)");
    expect(fragmentShader).toContain("Intersection(Surface(normal, depth, uGlow[i], 0.0), vec2(0.0), 0.0, weight)");
    expect(fragmentShader).toContain("i == uDrag ? vec4(0.0) : u_tint");
    expect(fragmentShader).toContain("if (i != uDrag && tail > 0.0");
    const overlay = fragmentShader.slice(fragmentShader.indexOf("vec4 base = shadeGlass("));
    expect(overlay).toContain("lightSurface(base, chip.surface, base, point, uDrag)");
    expect(overlay).not.toContain("paintMaterial(");
  });

  it("keeps the standard CSS blur fallback and has no app coupling", () => {
    const runtimeFiles = registry.items[0].files.map(({ path }) =>
      readFileSync(resolve(root, path), "utf8"),
    );

    const source = runtimeFiles.join("\n");
    expect(source).toContain("glassBackdropFilter(resolved.blur");
    expect(source).toContain("observeNearViewport");
    expect(source).not.toMatch(/from ["'](@\/|next\/|(?:framer-)?motion(?:\/react)?["'])/);
    expect(source).not.toMatch(/cloneNode|html2canvas|foreignObject|toDataURL/);
  });

  it("ships the source, dynamic renderer and license without a private runtime", () => {
    const base = registry.items[0];
    expect(base.dependencies).toBeUndefined();
    expect(base.files.map(file => file.target)).toEqual(expect.arrayContaining([
      "components/liquid-glass/liquid-glass-stage.tsx",
      "components/liquid-glass/studio/render-glass.ts",
      "components/liquid-glass/studio/LIQUID-GLASS-STUDIO-LICENSE.txt",
      "components/liquid-glass/paint/glass-paint.css",
    ]));
  });

  it.each(registry.items)("resolves every local import in $name after installation", ({ files }) => {
    const targets = new Set(files.map(file => resolve(root, file.target)));
    expect(targets.size).toBe(files.length);
    for (const file of files) {
      expect(file.target).toMatch(/^components\/liquid-glass\//);
      expect(file.target).not.toContain(".test.");
      const content = readFileSync(resolve(root, file.path), "utf8");
      expect(file.target).not.toContain("/refraction/");
      expect(content).not.toMatch(/feDisplacementMap|generateAxisLensMaps|backdrop-filter:\s*url\(/);
      // A Vite consumer may have no Node globals. The shadcn class
      // transformer also strips single-space string separators.
      expect(content).not.toContain("process.env");
      expect(content).not.toContain('.join(" ")');
      const imports = content.matchAll(/(?:from\s+|import\s*\(?\s*)["'](\.[^"']+)["']/g);
      for (const [, path] of imports) {
        const base = resolve(root, dirname(file.target), path);
        expect(["", ".ts", ".tsx", "/index.ts"].some(ext => targets.has(base + ext)),
          `Missing ${path} imported by ${file.target}`).toBe(true);
      }
    }
  });
});
