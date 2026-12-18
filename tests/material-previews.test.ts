import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { MaterialAttributesGrid } from "../src/playground/material-attributes-grid";
import { Router } from "../src/playground/router";

it("ships six static material previews including the pointer hover in both sizes", () => {
  const html = renderToStaticMarkup(h(Router, {
    initialPath: "/",
    children: h(MaterialAttributesGrid),
  }));
  expect(html).not.toContain("data-glass-renderer=");
  expect(html).not.toContain("Hover or press");
  expect(html).toContain("Pointer highlight");
  expect(html.match(/<h3/g)).toHaveLength(6);
  expect(html.match(/<picture>/g)).toHaveLength(6);
  const artwork = new Set(html.match(/\/images\/materials\/[\w-]+\.webp/g));
  expect(artwork.size).toBe(12);
  expect(artwork.has("/images/materials/pointer.webp")).toBe(true);
  expect(artwork.has("/images/materials/pointer-wide.webp")).toBe(true);
  for (const path of artwork) {
    const file = readFileSync(new URL("../public" + path, import.meta.url));
    expect(file.toString("ascii", 8, 12)).toBe("WEBP");
  }
});
