import { expect, it } from "vitest";
import registry from "../registry.json";
import { registryGroups } from "../src/landing/component-demos";
import { renderPage } from "../src/entry-server";
import { seoRoutes } from "../src/seo";

it("offers a live demo and installation command for each registry item", () => {
  const names = registryGroups.flatMap(group => group.items.map(item => item.name));
  expect(names.sort()).toEqual(registry.items.map(item => item.name).sort());
});

it("keeps just the hero and material gallery on home with a complete CSS first paint", async () => {
  const { appHtml: html } = await renderPage("/");
  expect(html.match(/data-glass-root=""/g)).toHaveLength(1);
  expect(html).not.toMatch(/<canvas|data-glass-(regions|ink|layer|viewport|source|underlay)=/);
  expect(html.match(/<main /g)).toHaveLength(1);
  expect(html).toContain('class="optics-gallery"');
  expect(html).not.toMatch(/live-example|guide-list|<details/);
  expect(html.match(/class="wallpaper"/g)).toHaveLength(1);
  expect(html.match(/class="glass-surface plate"/g)).toHaveLength(5);
  expect(html.match(/data-slot="button"/g)).toHaveLength(2);
  expect(html).toContain('data-slot="icon-button"');
  expect(html).toContain('class="glass-surface site-nav-glass"');
  expect(html).toContain('data-variant="primary"');
  expect(html).toContain("glass-kit-paint");
});

it("prerenders the shadcn adoption samples in one root with native CSS lens paint", async () => {
  const { appHtml: html } = await renderPage("/adoption");
  expect(html.match(/data-glass-root=""/g)).toHaveLength(1);
  expect(html.match(/data-glass-paint="lens"/g)).toHaveLength(8);
  expect(html).toContain('class="adoption-stage"');
  for (const slot of ["button", "input", "tabs-list", "slider", "switch", "checkbox", "badge", "card"]) {
    expect(html).toContain(`data-slot="${slot}"`);
  }
  const parts = [...html.matchAll(/data-slot="(switch-thumb|slider-thumb|tabs-trigger)"[^>]*><span [^>]*class="glass-surface pg-surface"/g)];
  expect(parts.map(match => match[1]).sort()).toEqual(["slider-thumb", "switch-thumb", "switch-thumb", "tabs-trigger"]);
  expect(html).toContain("Fallback Only");
  expect(html).toContain("Show toast");
  expect(html).not.toMatch(/<canvas|data-glass-optics="lit"|data-slot="dialog-content"|data-sonner-toast/);
});

it("renders the interactive workbench on its own page", async () => {
  const { appHtml: html } = await renderPage("/installation");
  expect(html.match(/data-glass-root=""/g)).toHaveLength(1);
  expect(html.match(/class="demo-image"/g)).toHaveLength(1);
  expect(html).toContain('data-slot="tabs-list"');
  expect(html).toContain('/r/button.json');
  expect(html).toContain("glass-kit-paint");
  expect(html).not.toMatch(/optics-gallery|<details/);
});

it("lists each guide and the FAQ together without the workbench", async () => {
  const { appHtml: html } = await renderPage("/guides");
  for (const route of seoRoutes) {
    if ("parent" in route) expect(html).toContain(`href="${route.path}"`);
  }
  expect(html.match(/<details/g)).toHaveLength(4);
  expect(html).not.toMatch(/optics-gallery|live-example/);
});

it.each(seoRoutes.filter(route => route.path !== "/auto"))(
  "renders the primary navigation as page links on $path", async route => {
    const { appHtml: html } = await renderPage(route.path);
    const primary = html.match(/<nav [^>]*aria-label="Primary"[^>]*>(.*?)<\/nav>/)?.[1] ?? "";
    const links = primary.match(/<a [^>]+>/g) ?? [];
    expect(links.map(tag => tag.match(/href="([^"]+)"/)?.[1])).toEqual([
      "/", "/customize", "/adoption", "/installation", "/guides",
    ]);
    const current = links.filter(tag => tag.includes('aria-current="page"'));
    expect(current).toHaveLength(1);
    expect(current[0]).toContain(`href="${"parent" in route ? route.parent : route.path}"`);
    expect(primary).not.toMatch(/role="tab|aria-controls|aria-selected/);
  },
);
