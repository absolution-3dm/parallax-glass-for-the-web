import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { LiquidGlass, resolveGlassMaterial } from "../registry/liquid-glass/liquid-glass";
import { LiquidGlassStage } from "../registry/liquid-glass/liquid-glass-stage";
import { supportsGlassStage } from "../registry/liquid-glass/browser-support";

describe("portfolio glass surface", () => {
  it("applies local overrides after theme selection and rejects invalid colors", () => {
    const light = resolveGlassMaterial({ preset: "control", fill: "#ABCDEF", tint: 0, blur: 0 }, "light");
    expect(light).toEqual({ fill: "#abcdef", tint: 0, blur: 0 });
    expect(() => resolveGlassMaterial({ fill: "white" })).toThrow("#RRGGBB");
    expect(resolveGlassMaterial({ tint: 1.5, blur: -1 })).toEqual({ tint: 1, blur: 0, fill: "#000000" });
  });

  it("renders the original backdrop once and samples on the shell before hydration", () => {
    const html = renderToStaticMarkup(h(LiquidGlassStage, {
      backdrop: h("a", { href: "#original" }, "Live background"),
      children: h(LiquidGlass, { material: "control", pointerHighlight: false }, "Sharp foreground"),
    }));
    expect(html.match(/Live background/g)).toHaveLength(1);
    expect(html).toContain('data-glass-renderer="css"');
    expect(html).toMatch(/class="glass-surface"[^>]*backdrop-filter:blur\(var\(--glass-tuning-blur, 3px\)\) saturate/);
    expect(html).toContain('class="glass-kit-paint"');
    expect(html).toContain('class="glass-surface__content">Sharp foreground');
    expect(html).not.toMatch(/<canvas|<filter|feDisplacementMap|glass-pointer-highlight/);
  });

  it("shares one decorative backdrop while keeping both stages' controls in the foreground", () => {
    const html = renderToStaticMarkup(h(LiquidGlassStage, {
      decorativeBackdrop: true,
      backdrop: h("span", null, "Wallpaper"),
      wrapBackdrop: layer => h(LiquidGlassStage, {
        decorativeBackdrop: true,
        backdrop: layer,
        children: h("button", null, "Preview"),
      }),
      children: h("button", null, "Toolbar"),
    }));
    expect(html.match(/Wallpaper/g)).toHaveLength(1);
    expect(html.match(/data-glass-renderer="css"/g)).toHaveLength(2);
    expect(html).toContain("</div></div><button>Preview</button></div><button>Toolbar</button>");
  });

  it("inherits stage optics per layer while preserving the original backdrop and local blur", () => {
    const html = renderToStaticMarkup(h(LiquidGlassStage, {
      renderer: "css",
      maxPixelRatio: 1.5,
      settings: { saturation: 120, blurRadius: 15 },
      backdrop: h(LiquidGlass, { material: "navigation" }),
      layers: [{ id: "rear", settings: { saturation: 70, blurRadius: 9 },
        foreground: h(LiquidGlass, { material: "panel" }) }],
      children: [
        h(LiquidGlass, { key: "rear", layer: "rear" }),
        h(LiquidGlass, { key: "front" }),
        h(LiquidGlass, { key: "local", material: { blur: 0 } }),
        h(LiquidGlass, { key: "chip", backdrop: false }),
      ],
    }));
    expect(html).toContain("--glass-max-pixel-ratio:1.5");
    expect(html.match(/data-glass-paint="shell"/g)).toHaveLength(4);
    expect(html.match(/--glass-studio-saturation:0\.7;/g)).toHaveLength(2);
    expect(html.match(/--glass-studio-saturation:1\.2;/g)).toHaveLength(2);
    expect(html.match(/--glass-studio-blur:calc\(3px/g)).toHaveLength(2);
    expect(html).toContain("--glass-studio-blur:calc(5px");
    expect(html).toContain("--glass-studio-blur:0px");
  });

  it("resets the outer material when entering a nested stage", () => {
    const html = renderToStaticMarkup(h(LiquidGlassStage, {
      settings: { tintColor: "#aa1122" }, backdrop: null,
      children: h(LiquidGlassStage, {
        settings: { tintColor: "#bb3344" }, backdrop: null,
        children: h(LiquidGlass, { material: "panel" }),
      }),
    }));
    expect(html).toContain("--glass-studio-tint:#bb3344");
    expect(html).not.toContain("#aa1122");
  });

  it("leaves backdrop-free controls sharp with independent attraction and lighting", () => {
    const html = renderToStaticMarkup(h(LiquidGlass, { backdrop: false, pointerAttraction: false }));
    expect(html).toContain('data-glass-backdrop="false"');
    expect(html).toContain("backdrop-filter:none");
    expect(html).toContain("data-ios-pointer-attraction-disabled");
    expect(html).toContain("glass-pointer-highlight");
  });

  it("requires the entire native drawable API before attempting WebGL", () => {
    expect(supportsGlassStage()).toBe(false);
    try {
      vi.stubGlobal("HTMLCanvasElement", { prototype: { moveBefore() {}, requestPaint() {}, updateElementGeometry() {} } });
      vi.stubGlobal("WebGL2RenderingContext", { prototype: {} });
      expect(supportsGlassStage()).toBe(false);
      vi.stubGlobal("WebGL2RenderingContext", { prototype: { texElementSubImage2D() {} } });
      expect(supportsGlassStage()).toBe(true);
      vi.stubGlobal("HTMLCanvasElement", { prototype: { requestPaint() {}, updateElementGeometry() {} } });
      expect(supportsGlassStage()).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
