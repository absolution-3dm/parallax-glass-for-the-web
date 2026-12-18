import { afterEach, expect, it, vi } from "vitest";
import { searchPexels } from "../api/pexels";

const url = new URL("https://example.org/api/pexels?q=ice%20lake");

afterEach(() => vi.unstubAllGlobals());

it("rejects missing credentials and empty queries without contacting Pexels", async () => {
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  expect((await searchPexels(url, "")).status).toBe(503);
  expect((await searchPexels(new URL("https://example.org/"), "test")).status).toBe(400);
  expect(request).not.toHaveBeenCalled();
});

it("keeps credentials on the server and returns only picker fields", async () => {
  const photo = { id: 1, alt: "Ice", photographer: "Photographer", url: "https://www.pexels.com/photo/1" };
  const request = vi.fn(async () => Response.json({
    photos: [{ ...photo, src: { medium: "thumb", landscape: "large" }, extra: true }],
  }));
  vi.stubGlobal("fetch", request);
  const result = await searchPexels(url, "secret");
  expect(request).toHaveBeenCalledWith(expect.objectContaining({ hostname: "api.pexels.com" }),
    expect.objectContaining({ headers: { Authorization: "secret" } }));
  expect(await result.json()).toEqual([{ ...photo, thumbnail: "thumb", image: "large" }]);
});
