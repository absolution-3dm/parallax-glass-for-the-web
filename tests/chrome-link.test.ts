import { expect, it } from "vitest";
import { chromeLink } from "../src/playground/chrome-link";

const page = new URL("https://example.org/customize?theme=dark#menu");

it("passes the complete page to desktop Chrome", () => {
  expect(chromeLink(page, "Macintosh", 0)).toBe(`google-chrome:${page.href}`);
});

it("uses the matching Chrome scheme on iPhone and desktop-mode iPad", () => {
  expect(chromeLink(page, "Macintosh", 5)).toBe("googlechromes://example.org/customize?theme=dark#menu");
  expect(chromeLink(new URL("http://localhost:5173/"), "iPhone", 5)).toBe("googlechrome://localhost:5173/");
});

it("targets stable Chrome on Android and escapes injected intent extras", () => {
  const link = chromeLink(new URL("https://example.org/#Intent;package=bad;end"), "Android", 5);
  expect(link).toBe("intent://example.org/#Intent%3Bpackage=bad;end#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=https%3A%2F%2Fwww.google.com%2Fchrome%2F;end");
});
