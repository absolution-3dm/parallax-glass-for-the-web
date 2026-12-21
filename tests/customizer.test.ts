import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CustomizeShowcase } from "../src/playground/customize-showcase";
import { Router } from "../src/playground/router";
import { previewCode, type PreviewSettings } from "../src/customizer-params";
import { siteDefaults } from "../registry/liquid-glass/studio/studio-settings";

const defaults: PreviewSettings = {
  settings: siteDefaults,
  material: { preset: "navigation" },
  materialMode: "dark",
  pointerHighlight: true,
  renderer: "auto",
  borderRadius: 36,
};

it("prerenders the original artwork and CSS lens without mounting the body portal", () => {
  const html = renderToStaticMarkup(h(Router, {
    initialPath: "/customize", children: h(CustomizeShowcase),
  }));
  expect(html.match(/data-glass-root=""/g)).toHaveLength(1);
  expect(html.match(/<main /g)).toHaveLength(1);
  expect(html.match(/class="customizer-preview__scene"/g)).toHaveLength(1);
  expect(html).toContain("glass-surface customizer-preview__glass");
  expect(html).toContain("glass-kit-paint");
  expect(html).not.toMatch(/<canvas|dialkit-root|data-glass-(layer|regions|ink|underlay)=/);
});

describe("Customizer export", () => {
  it("uses an automatic root and ordinary background and lens siblings", () => {
    const code = previewCode(defaults);
    expect(code.match(/<GlassRoot /g)).toHaveLength(1);
    expect(code).toContain('from "@/components/liquid-glass/glass-root"');
    expect(code).toContain("const settings = {};");
    expect(code).toContain("<GlassRoot settings={settings}>");
    expect(code).toContain('material="navigation"');
    expect(code).toContain("fallbackSettings={settings}");
    expect(code).not.toMatch(/LiquidGlassStage|GlassStack|backdrop=|layer=|data-glass-/);
  });

  it("preserves manual CSS mode, material edits and only the changed optical settings", () => {
    const code = previewCode({
      ...defaults, renderer: "css", materialMode: "light", pointerHighlight: false,
      material: { preset: "panel", fill: "#e4dfda", blur: 4, tint: 0.32 },
      settings: { ...siteDefaults, refFactor: 2.45, refSplay: 48, blurEdge: false },
    });
    expect(code).toContain('<GlassRoot settings={settings} quality="css">');
    for (const prop of ['materialMode="light"', 'preset: "panel"', 'fill: "#e4dfda"', "blur: 4",
      "tint: 0.32", "refFactor: 2.45", "refSplay: 48", "pointerHighlight={false}"]) {
      expect(code).toContain(prop);
    }
    expect(code).not.toContain("shadowX:");
  });
});
