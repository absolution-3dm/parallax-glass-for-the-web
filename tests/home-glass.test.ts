import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Playground } from "../src/playground";
import { Router } from "../src/playground/router";

it("renders the home page with one automatic root and a complete CSS first paint", () => {
  const html = renderToStaticMarkup(h(Router, { initialPath: "/", children: h(Playground) }));
  expect(html.match(/data-glass-root=""/g)).toHaveLength(1);
  expect(html.match(/data-glass-regions="native"/g)).toHaveLength(1);
  expect(html).not.toMatch(/<canvas|data-glass-(layer|viewport|source|underlay)=/);
  expect(html.match(/<img[^>]*class="hero-media__scene"/g)).toHaveLength(1);
  expect(html.match(/<img[^>]*class="showcase-card__scene"/g)).toHaveLength(1);
  expect(html.match(/\bhero-orbit__capsule-glass\b/g)).toHaveLength(5);
  expect(html.match(/class="hero-cta"/g)).toHaveLength(2);
  expect(html).toContain("glass-kit-paint");
});
