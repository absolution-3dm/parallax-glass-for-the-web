export const chromeDownload = "https://www.google.com/chrome/";

export function chromeLink(url: URL, userAgent: string, touchPoints: number) {
  const { protocol, href } = url;
  if (protocol !== "http:" && protocol !== "https:") return null;
  if (/Android/.test(userAgent)) {
    // Keep fragments from being interpreted as intent extras.
    const target = href.slice(protocol.length).replaceAll("#Intent;", "#Intent%3B");
    return `intent:${target}#Intent;scheme=${protocol.slice(0, -1)};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(chromeDownload)};end`;
  }
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1)) {
    return (protocol === "https:" ? "googlechromes:" : "googlechrome:") + href.slice(protocol.length);
  }
  return `google-chrome:${href}`;
}
