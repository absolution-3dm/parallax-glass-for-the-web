import { createElement as h, Fragment } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GlassStack } from "../registry/liquid-glass/liquid-glass-stage";
import { Button } from "../registry/liquid-glass/button";
import { stackPixelRatio } from "../registry/liquid-glass/studio/studio-settings";
import { hasGlassContent } from "../registry/liquid-glass/stack-content";
import { splitPlanes } from "../registry/liquid-glass/root-planes";
import { GlassRoot } from "../registry/liquid-glass/glass-root";
import { PageGlass } from "../src/playground/page-glass";
import { AutoGlassPage } from "../src/playground/auto-glass-page";

describe("GlassStack", () => {
  it("preserves a single live first slot and keeps nested controls in the foreground", () => {
    const scene = h(Fragment, null, h("button", { id: "scene" }, "Next"), h("span", null, "Artwork"));
    const html = render(h(GlassStack, null, scene, h("nav", null, h(Button, null, "Save"))));
    expect(html.match(/id="scene"/g)).toHaveLength(1);
    expect(html).toContain('data-glass-renderer="css"');
    expect(html).toContain("Artwork</span></div></div><nav>");
    expect(html).toContain("glass-surface__lens");
    expect(html).not.toContain("<canvas");
  });

  it("does not promote a control when the first slot is loading", () => {
    const html = render(h(GlassStack, null, null, h(Button, null, "Save")));
    expect(html).toMatch(/data-glass-source=""[^>]*><\/div><\/div><button/);
  });

  it("only starts with ordinary content and a lens owned by this root", () => {
    const outer = {};
    const nested = { closest: () => outer };
    const foreground = { closest: () => root };
    const background = { closest: () => root };
    const lenses = [nested, background];
    const root = {
      parentElement: { closest: () => null }, querySelectorAll: () => lenses,
    } as unknown as HTMLElement;
    const content = {
      childElementCount: 1, querySelector: () => null, contains: (node: unknown) => node === background,
    };
    const viable = () => hasGlassContent(root, content as unknown as HTMLElement);
    expect(viable()).toBe(false);
    lenses.push(foreground);
    expect(viable()).toBe(true);
    content.childElementCount = 0;
    expect(viable()).toBe(false);
    content.childElementCount = 1;
    Object.assign(content, { querySelector: () => nested });
    expect(viable()).toBe(false);
  });

  it("limits supersampling by area without downsampling below CSS pixels", () => {
    expect(stackPixelRatio(320, 200)).toBe(2);
    expect(stackPixelRatio(1000, 1000)).toBeCloseTo(Math.SQRT2);
    expect(stackPixelRatio(3840, 2160)).toBe(1);
  });
});

describe("GlassRoot", () => {
  const art = { node: "art", glass: false, z: -1 };
  const label = { node: "label", glass: false, z: 0 };
  const left = { node: "left", glass: true, z: 0 };
  const right = { node: "right", glass: true, z: 0 };

  it("uses z-index first and DOM order for ties, regardless of the first child", () => {
    expect(splitPlanes([left, label, right, art])).toEqual([["art"], ["left", "label"], ["right"]]);
    expect(splitPlanes([label, left, right, art])).toEqual([["art", "label"], ["left"], ["right"]]);
    expect(splitPlanes([left, right, label, art])).toEqual([["art"], ["left"], ["right", "label"]]);
    expect(splitPlanes([{ ...left, z: 2 }, label, right, art])).toEqual([["art", "label"], ["right"], ["left"]]);
  });

  it("paints normal block flow behind positioned controls in either DOM order", () => {
    const paragraph = { ...label, ordinary: true };
    const body = { ...paragraph, node: "body" };
    expect(splitPlanes([left, paragraph, right, body, art])).toEqual([
      ["art", "label", "body"], ["left"], ["right"],
    ]);
    expect(splitPlanes([paragraph, left])).toEqual([["label"], ["left"]]);
  });

  it("keeps CSS when no backdrop exists behind the first glass or there is no glass", () => {
    expect(splitPlanes([left, right, label])).toBeUndefined();
    expect(splitPlanes([label, art])).toBeUndefined();
    expect(splitPlanes([])).toBeUndefined();
  });

  it("keeps a single app root and real nested markup before viewport rendering starts", () => {
    const html = render(h(GlassRoot, { children: h(PageGlass, {
      quality: "auto", setQuality: () => {}, showCode: () => {},
    }) }));
    expect(html.match(/data-glass-root=""/g)).toHaveLength(1);
    expect(html).toMatch(/<header[^>]*>.*av-bar.*av-nested.*Open portal.*<\/header>.*<main/);
    expect(html.match(/data-glass-backdrop="true"/g)).toHaveLength(3);
    expect(html).not.toMatch(/<canvas|data-glass-layer=|data-glass-source=|class="av-portal"/);
  });

  it("renders a regular page with no in-tree glass before opening a portal", () => {
    const html = render(h(GlassRoot, { children: h(PageGlass, {
      quality: "auto", setQuality: () => {}, showCode: () => {}, portalOnly: true,
    }) }));
    expect(html.match(/data-glass-root=""/g)).toHaveLength(1);
    expect(html).toMatch(/<main[^>]*>.*Open portal.*Artist note.*<\/main>/);
    expect(html).not.toMatch(/<canvas|<header|<footer|data-glass-backdrop|class="av-portal"/);
  });

  it("renders one root around the whole demo, with glass first and a live background last", () => {
    const html = render(h(AutoGlassPage));
    expect(html.match(/data-glass-root=""/g)).toHaveLength(1);
    expect(html).not.toContain("data-glass-stack");
    expect(html).not.toContain("<canvas");
    expect(html.indexOf('class="ag-field"')).toBeLessThan(html.indexOf('class="ag-caption"'));
    expect(html.lastIndexOf('class="ag-field"')).toBeLessThan(html.indexOf('class="ag-art"'));
    expect(html.match(/data-glass-backdrop="true"/g)).toHaveLength(6);
    expect(html.match(/aria-label="Next artwork"/g)).toHaveLength(1);
  });
});
