import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { MaterialAttributesGrid } from "../src/playground/material-attributes-grid";
import { Router } from "../src/playground/router";

it("reserves the only live material stage for the pointer and ships both artwork sizes", () => {
  const html = renderToStaticMarkup(h(Router, {
    initialPath: "/",
    children: h(MaterialAttributesGrid),
  }));
  expect(html.match(/data-glass-renderer=/g)).toHaveLength(1);
  expect(html).toContain("Hover or press");
  expect(html.match(/<h3/g)).toHaveLength(6);
  expect(html.match(/<picture>/g)).toHaveLength(5);
  const artwork = new Set(html.match(/\/images\/materials\/[\w-]+\.webp/g));
  expect(artwork.size).toBe(10);
  for (const path of artwork) {
    const file = readFileSync(new URL("../public" + path, import.meta.url));
    expect(file.toString("ascii", 8, 12)).toBe("WEBP");
  }
});
