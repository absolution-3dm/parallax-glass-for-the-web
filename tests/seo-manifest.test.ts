import { describe, expect, it } from "vitest";
import registry from "../registry.json";
import { renderPage } from "../src/entry-server";
import {
  canonicalUrl,
  getSeoRoute,
  renderSeoHead,
  seoRoutes,
  SITE_ORIGIN,
  structuredDataFor,
} from "../src/seo";

describe("SEO route manifest", () => {
  it("defines unique, indexable routes", () => {
    expect(getSeoRoute("/auto/").path).toBe("/auto");
    expect(new Set(seoRoutes.map((route) => route.path)).size).toBe(seoRoutes.length);
    expect(new Set(seoRoutes.map((route) => route.title)).size).toBe(seoRoutes.length);
    expect(new Set(seoRoutes.map((route) => route.description)).size).toBe(seoRoutes.length);
  });

  it("builds one canonical URL per route", () => {
    const canonicals = seoRoutes.map((route) => canonicalUrl(route.path));
    expect(new Set(canonicals).size).toBe(seoRoutes.length);
    expect(canonicals.every((url) => url.startsWith(`${SITE_ORIGIN}/`))).toBe(true);
  });

  it("renders complete metadata for every route", () => {
    for (const route of seoRoutes) {
      const head = renderSeoHead(route.path);
      expect(head.match(/<title>/g)).toHaveLength(1);
      expect(head).toContain(route.title.replace("&", "&amp;"));
      expect(head).toContain(route.description);
      expect(head).toContain(canonicalUrl(route.path));
      expect(head).toContain('name="robots" content="index,follow"');
      expect(head).toContain('type="application/ld+json"');
    }
  });

  it("uses website/source data on home and breadcrumbs elsewhere", () => {
    const home = structuredDataFor("/")["@graph"];
    expect(home).toContainEqual(expect.objectContaining({
      "@type": "SoftwareSourceCode",
      description: getSeoRoute("/").description,
      programmingLanguage: expect.arrayContaining(["TypeScript", "CSS", "GLSL"]),
    }));
    for (const route of seoRoutes.slice(1)) {
      expect(structuredDataFor(route.path)).toHaveProperty("@type", "BreadcrumbList");
    }
  });

  it("links guide articles back to the Guides index", () => {
    const path = "/guides/how-liquid-glass-works";
    expect(structuredDataFor(path).itemListElement).toMatchObject([
      { position: 1, item: canonicalUrl("/") },
      { position: 2, name: "Guides", item: canonicalUrl("/guides") },
      { position: 3, item: canonicalUrl(path) },
    ]);
  });

  it.each(["/installation", "/guides"])("prerenders the matching page at %s", async (path) => {
    const route = getSeoRoute(path);
    const { appHtml } = await renderPage(path);
    expect(route.path).toBe(path);
    const headings = [...appHtml.matchAll(/<h1(?:\s[^>]*)?>(.*?)<\/h1>/g)];
    expect(headings.map(match => match[1])).toEqual([route.heading]);
  });

  it("documents every installable item and its Motion dependency", async () => {
    const { appHtml: html } = await renderPage("/liquid-glass-shadcn");
    expect(html.match(/data-glass-root=""/g)).toHaveLength(1);
    expect(html).toContain("pg-preview-scene");
    const rows = html.match(/<tr><td>[\s\S]*?<\/tr>/g) ?? [];
    expect(rows).toHaveLength(registry.items.length);
    for (const item of registry.items) {
      const row = rows.find((value) => value.includes(`<code>${item.name}</code>`));
      const motion = item.dependencies?.includes("motion") ? "Yes" : "No";
      expect(row).toContain(`<td>${motion}</td></tr>`);
    }
  });

  it("falls back to the home manifest entry for an unknown path", () => {
    expect(getSeoRoute("/not-a-route")).toBe(seoRoutes[0]);
  });
});
