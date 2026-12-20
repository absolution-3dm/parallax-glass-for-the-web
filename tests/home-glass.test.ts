import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import registry from "../registry.json";
import { registryGroups } from "../src/landing/component-demos";
import { LandingPage } from "../src/landing";
import { Router } from "../src/playground/router";

it("offers a live demo and installation command for each registry item", () => {
  const names = registryGroups.flatMap(group => group.items.map(item => item.name));
  expect(names.sort()).toEqual(registry.items.map(item => item.name).sort());
});

it("renders the home page with one automatic root and a complete CSS first paint", () => {
  const html = renderToStaticMarkup(h(Router, { initialPath: "/", children: h(LandingPage) }));
  expect(html.match(/data-glass-root=""/g)).toHaveLength(1);
  expect(html).not.toMatch(/<canvas|data-glass-(regions|ink|layer|viewport|source|underlay)=/);
  expect(html.match(/<main /g)).toHaveLength(1);
  expect(html.match(/<section id="installation"/g)).toHaveLength(1);
  expect(html.match(/class="wallpaper"/g)).toHaveLength(1);
  expect(html.match(/class="demo-image"/g)).toHaveLength(1);
  expect(html.match(/class="glass-surface plate"/g)).toHaveLength(5);
  expect(html.match(/data-slot="button"/g)).toHaveLength(3);
  expect(html).toContain('data-slot="icon-button"');
  expect(html).toContain('data-slot="tabs-list"');
  expect(html).toContain('data-slot="segmented-control"');
  expect(html).toContain('data-variant="primary"');
  expect(html).toContain('/r/button.json');
  expect(html).toContain("glass-kit-paint");
});
