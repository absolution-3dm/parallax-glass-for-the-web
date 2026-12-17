import { useEffect } from "react";
import {
  canonicalUrl,
  getSeoRoute,
  metaTagsFor,
  structuredDataFor,
} from "./seo";

function setMeta(selector: string, attributes: Record<string, string>) {
  let node = document.head.querySelector<HTMLMetaElement>(selector);
  if (!node) {
    node = document.createElement("meta");
    document.head.append(node);
  }
  for (const [name, value] of Object.entries(attributes)) {
    node.setAttribute(name, value);
  }
}

export function useSeoHead(pathname: string) {
  useEffect(() => {
    const route = getSeoRoute(pathname);
    const canonical = canonicalUrl(route.path);
    document.title = route.title;

    for (const [attribute, key, content] of metaTagsFor(route)) {
      setMeta(`meta[${attribute}="${key}"]`, { [attribute]: key, content });
    }

    let canonicalNode = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonicalNode) {
      canonicalNode = document.createElement("link");
      canonicalNode.rel = "canonical";
      document.head.append(canonicalNode);
    }
    canonicalNode.href = canonical;

    let jsonLd = document.head.querySelector<HTMLScriptElement>(
      'script[data-parallax-glass-seo="structured-data"]',
    );
    if (!jsonLd) {
      jsonLd = document.createElement("script");
      jsonLd.type = "application/ld+json";
      jsonLd.dataset.parallaxGlassSeo = "structured-data";
      document.head.append(jsonLd);
    }
    jsonLd.text = JSON.stringify(structuredDataFor(route.path));
  }, [pathname]);
}
