type Photo = {
  id: number;
  alt: string;
  photographer: string;
  url: string;
  src: { medium: string; landscape: string };
};

export async function searchPexels(url: URL, key = process.env.PEXELS_API_KEY) {
  const query = url.searchParams.get("q")?.trim();
  if (!query || query.length > 80) return Response.json({ error: "Enter a search term up to 80 characters." }, { status: 400 });
  if (!key) return Response.json({ error: "Pexels search is unavailable. Choose a wallpaper or upload an image in Background." }, { status: 503 });

  const endpoint = new URL("https://api.pexels.com/v1/search");
  endpoint.search = new URLSearchParams({ query, orientation: "landscape", per_page: "12" }).toString();
  try {
    const response = await fetch(endpoint, { headers: { Authorization: key }, signal: AbortSignal.timeout(8000) });
    if (response.status === 429) return Response.json({ error: "Search limit reached. Try again later." }, { status: 429 });
    if (!response.ok) throw new Error();
    const { photos }: { photos: Photo[] } = await response.json();
    return Response.json(photos.map(({ id, alt, photographer, url, src }) => ({
      id, alt, photographer, url, thumbnail: src.medium, image: src.landscape,
    })), { headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" } });
  } catch {
    return Response.json({ error: "Could not reach Pexels. Try again later." }, { status: 502 });
  }
}

export function GET(request: Request) {
  return searchPexels(new URL(request.url));
}
