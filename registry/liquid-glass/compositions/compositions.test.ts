import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, expectTypeOf, it } from "vitest";
import { GlassMaterial } from "../glass-root";
import { LiquidGlass } from "../liquid-glass";
import { GlassSegmentedControl } from "./glass-segmented-control";
import { GlassShellBackdrop } from "./glass-shell-backdrop";
import { MorphMenu } from "./morph-menu";
import { LiquidGlassCapsule, type LiquidGlassCapsuleProps } from "./liquid-glass-capsule";

const registry = JSON.parse(readFileSync("registry.json", "utf8")) as {
  items: Array<{
    name: string;
    dependencies?: string[];
    files: Array<{ path: string; target: string }>;
  }>;
};

const compositionSources = [
  "registry/liquid-glass/compositions/glass-icon-pill.tsx",
  "registry/liquid-glass/compositions/glass-segmented-control.tsx",
  "registry/liquid-glass/compositions/liquid-glass-capsule.tsx",
  "registry/liquid-glass/compositions/glass-shell-backdrop.tsx",
  "registry/liquid-glass/compositions/ios-pointer.tsx",
  "registry/liquid-glass/compositions/morph-menu/container.tsx",
  "registry/liquid-glass/compositions/morph-menu/parts.tsx",
];

describe("LiquidGlass composition registry", () => {
  it("shares CSS blending across surfaces and shells and resets it for isolated popups", () => {
    const pair = createElement("div", null, createElement(LiquidGlass), createElement(GlassShellBackdrop));
    const html = renderToStaticMarkup(createElement(GlassMaterial, {
      blendWithBackdrop: true,
      settings: { saturation: 125 },
      children: [createElement("div", { key: "panel" }, pair),
        createElement(GlassMaterial, { key: "popup", blendWithBackdrop: false, children: pair })],
    }));
    expect(html.match(/data-glass-paint="\w+"/g)).toEqual([
      'data-glass-paint="lens"', 'data-glass-paint="lens"',
      'data-glass-paint="shell"', 'data-glass-paint="shell"',
    ]);
    expect(html.match(/--glass-studio-saturation:1.25;/g)).toHaveLength(2);
  });

  it("keeps the base primitive motion-free", () => {
    const base = registry.items.find((item) => item.name === "liquid-glass");
    expect(base?.dependencies ?? []).not.toContain("motion");
    expect(readFileSync("registry/liquid-glass/liquid-glass.tsx", "utf8")).not.toMatch(
      /from ["'](?:motion|motion\/react|framer-motion)["']/,
    );
  });

  it("declares Motion only on animated composition items", () => {
    expect(registry.items.find((item) => item.name === "liquid-glass-icon-pill")?.dependencies ?? [])
      .not.toContain("motion");
    expect(registry.items.find((item) => item.name === "liquid-glass-magnetic-pointer")?.dependencies ?? [])
      .not.toContain("motion");
    for (const name of ["liquid-glass-navigation", "liquid-glass-capsule", "liquid-glass-menu"]) {
      expect(registry.items.find((item) => item.name === name)?.dependencies).toContain("motion");
    }
  });

  it("removes source-app aliases and route coupling", () => {
    const source = compositionSources.map((file) => readFileSync(file, "utf8")).join("\n");
    expect(source).not.toContain('from "@/');
    expect(source).not.toMatch(/next-intl|next\/navigation|lenis|Hugeicons/);
  });

  it("installs composition source under components/liquid-glass", () => {
    for (const item of registry.items) {
      for (const file of item.files) {
        expect(file.target).toMatch(/^components\/liquid-glass\//);
      }
    }
  });

  it("shares the CSS paint with menus and samples only on the moving shell", () => {
    const html = renderToStaticMarkup(createElement(GlassShellBackdrop));
    expect(html).toContain("glass-kit-paint");
    expect(html).toContain("glass-pointer-highlight");
    expect(html).not.toMatch(/feDisplacementMap|<canvas|backdrop-filter/);
    const css = readFileSync("registry/liquid-glass/compositions/liquid-glass-compositions.css", "utf8");
    expect(css).toMatch(/\.glass-shell\s*\{[^}]*backdrop-filter:\s*blur\(/);
  });

  it("keeps the menu trigger and popup as separate, non-attracting surfaces", () => {
    const renderMenu = (open: boolean) => renderToStaticMarkup(
      createElement(MorphMenu.Root, { open, children:
        createElement(MorphMenu.Container, { children: [
          createElement(MorphMenu.Trigger, { key: "trigger", children: "Actions" }),
          createElement(MorphMenu.Content, { key: "content", children:
            createElement(MorphMenu.Item, { children: "Save" }),
          }),
        ], buttonSize: 48, menuWidth: 180, offset: 8 }),
      }),
    );
    const closed = renderMenu(false);
    const open = renderMenu(true);
    const triggerGeometry = "position:relative;width:48px;height:48px;border-radius:24px";
    expect(closed).toContain(triggerGeometry);
    expect(open).toContain(triggerGeometry);
    expect(closed).not.toContain('role="menu"');
    expect(open).toContain('role="menu"');
    expect(open).toContain("width:180px;border-radius:24px");
    expect(open).toContain("top:calc(100% + 8px)");
    expect(open.match(/data-ios-pointer-attraction-disabled/g)).toHaveLength(2);
    expect(open).not.toMatch(/data-ios-pointer-(?:target|hit-area|visual)=/);
  });

  it("lets the stage track the capsule and keeps the label outside its lens", () => {
    expectTypeOf<LiquidGlassCapsuleProps>().not.toHaveProperty("engine");
    const html = renderToStaticMarkup(createElement(LiquidGlassCapsule, {
      material: { preset: "control", blur: 5 },
      children: "Drag me",
    }));
    expect(html.match(/data-glass-backdrop="true"/g)).toHaveLength(1);
    expect(html).toContain("--glass-blur:5px");
    expect(html).toContain('class="glass-kit-paint"');
    expect(html).toContain('class="liquid-glass-capsule__content">Drag me');
    expect(html).not.toMatch(/data-glass-css|<filter|<canvas|feDisplacementMap/);
  });

  it("uses a shared backdrop and independent fill masks for the pressed selection", () => {
    const html = renderToStaticMarkup(createElement(GlassSegmentedControl, {
      items: [{ label: "One", value: "one" }, { label: "Two", value: "two" }],
      value: "one",
      onValueChange: () => {},
      materialMode: "light",
    }));
    expect(html.match(/data-glass-backdrop="true"/g)).toHaveLength(1);
    expect(html.match(/data-glass-backdrop="false"/g)).toHaveLength(1);
    expect(html.match(/data-glass-mode="light"/g)).toHaveLength(2);
    expect(html).toContain("glass-state-chip--pressed");
    expect(html).toContain("glass-segmented-drag-surface");
    const masks = [...html.matchAll(/<mask id="([^"]+)"/g)].map(match => match[1]);
    expect(new Set(masks).size).toBe(4);
    for (const id of masks) expect(html).toContain(`mask="url(#${id})"`);
  });

  it("keeps segmented items free of hover fill", () => {
    const source = readFileSync(
      "registry/liquid-glass/compositions/liquid-glass-compositions.css",
      "utf8",
    );
    expect(source).toContain(
      ".site-hover-fill:hover:not(.glass-segmented-item)",
    );
    expect(source).not.toContain("--glass-segmented-hover-fill");
    expect(source).not.toMatch(
      /\.glass-segmented-item:hover[\s\S]*background-color/,
    );
  });
});
