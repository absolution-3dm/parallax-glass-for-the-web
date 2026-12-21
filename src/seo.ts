export const SITE_ORIGIN = "https://parallax-glass.vercel.app";
export const SITE_NAME = "Parallax Glass";
export const GITHUB_REPOSITORY =
  "https://github.com/absolution-3dm/parallax-glass-for-the-web";
export const OG_IMAGE = "/images/parallax-glass-react.jpg";
const imageAlt = "Parallax Glass — Liquid Glass for the Web. Five translucent panels illustrate the open-source React components.";

export const seoRoutes = [
  {
    path: "/",
    title: "Liquid Glass Components for React | Parallax Glass",
    description:
      "Try open-source Liquid Glass buttons, menus and navigation for React. Customize the glass, copy the JSX and install editable components with shadcn.",
    heading: "Liquid Glass for the Web",
  },
  {
    path: "/liquid-glass-react",
    parent: "/guides",
    title: "How to Use Liquid Glass in React | Parallax Glass",
    description:
      "Install a React glass button with shadcn. Wrap your app in GlassRoot to enable automatic refraction and keep labels sharp and controls interactive.",
    heading: "Liquid Glass React Component",
  },
  {
    path: "/liquid-glass-shadcn",
    parent: "/guides",
    title: "Install Liquid Glass with shadcn/ui | Parallax Glass",
    description:
      "Add Liquid Glass to your React project with the shadcn CLI. Try the controls, copy install commands and see which components need Motion.",
    heading: "Liquid Glass for shadcn/ui",
  },
  {
    path: "/auto",
    title: "Automatic Liquid Glass Rendering for React | Parallax Glass",
    description:
      "Try a live React layout that groups glass controls automatically. See how they share a background for WebGL refraction and fall back to CSS glass.",
    heading: "Automatic glass",
  },
  {
    path: "/customize",
    title: "Liquid Glass Generator for React | Parallax Glass",
    description:
      "Drag a glass lens over an image and adjust blur, tint, refraction and lighting. Copy the generated React JSX or export your settings as JSON.",
    heading: "Liquid Glass Customizer",
  },
  {
    path: "/adoption",
    title: "shadcn/ui Glass Adoption | Parallax Glass",
    description:
      "Try shadcn/ui controls with Liquid Glass. Compare WebGL refraction and the CSS fallback on live buttons, fields, tabs, cards and dialogs.",
    heading: "Adoption",
  },
  {
    path: "/installation",
    title: "Install Liquid Glass Components in React | Parallax Glass",
    description:
      "Preview each Liquid Glass component, copy its shadcn install command and get a TSX example for a card, fixed navigation or a scroll area.",
    heading: "Install React components",
  },
  {
    path: "/guides",
    title: "Liquid Glass Guides and FAQ | Parallax Glass",
    description:
      "Learn how to use Liquid Glass in React, install components with shadcn and check browser support for WebGL refraction and the CSS fallback.",
    heading: "Guides",
  },
  {
    path: "/guides/how-liquid-glass-works",
    parent: "/guides",
    title: "How Liquid Glass Works in CSS and WebGL | Parallax Glass",
    description:
      "Follow a ray through a rounded glass edge. Learn how CSS creates a frosted surface and how a WebGL shader bends the background and separates colors.",
    heading: "How Liquid Glass Works on the Web",
  },
  {
    path: "/browser-support",
    parent: "/guides",
    title: "Liquid Glass Browser Support and CSS Fallback | Parallax Glass",
    description:
      "Check which browsers support Liquid Glass refraction with WebGL 2 and HTML-in-Canvas. Learn how to detect the CSS fallback used in Safari and Firefox.",
    heading: "Liquid Glass Browser Support",
  },
] as const;

export type SeoPath = (typeof seoRoutes)[number]["path"];
export type SeoRoute = (typeof seoRoutes)[number];

export function normalizeSeoPath(pathname: string): SeoPath | null {
  const normalized = pathname === "/" ? "/" : pathname.replace(/\/+$/, "");
  return seoRoutes.some((route) => route.path === normalized)
    ? (normalized as SeoPath)
    : null;
}

export function getSeoRoute(pathname: string): SeoRoute {
  const normalized = normalizeSeoPath(pathname);
  return seoRoutes.find((route) => route.path === normalized) ?? seoRoutes[0];
}

export function canonicalUrl(path: SeoPath) {
  return path === "/" ? `${SITE_ORIGIN}/` : `${SITE_ORIGIN}${path}`;
}

export function structuredDataFor(path: SeoPath) {
  const route = getSeoRoute(path);
  if (path === "/") {
    return {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "WebSite",
          "@id": `${SITE_ORIGIN}/#website`,
          url: `${SITE_ORIGIN}/`,
          name: SITE_NAME,
          alternateName: route.heading,
          description: route.description,
        },
        {
          "@type": "SoftwareSourceCode",
          "@id": `${SITE_ORIGIN}/#source`,
          name: SITE_NAME,
          alternateName: "Liquid Glass for React and the Web",
          description: route.description,
          url: `${SITE_ORIGIN}/`,
          codeRepository: GITHUB_REPOSITORY,
          license: `${GITHUB_REPOSITORY}/blob/main/LICENSE`,
          programmingLanguage: ["TypeScript", "CSS", "GLSL"],
          runtimePlatform: "Web Browser",
          isAccessibleForFree: true,
        },
      ],
    };
  }

  const trail = "parent" in route ? [getSeoRoute(route.parent), route] : [route];
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: `${SITE_ORIGIN}/`,
      },
      ...trail.map((entry, index) => ({
        "@type": "ListItem",
        position: index + 2,
        name: entry.heading,
        item: canonicalUrl(entry.path),
      })),
    ],
  };
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function metaTagsFor(route: SeoRoute) {
  const image = `${SITE_ORIGIN}${OG_IMAGE}`;
  return [
    ["name", "description", route.description],
    ["name", "robots", "index,follow"],
    ["property", "og:type", "website"],
    ["property", "og:site_name", SITE_NAME],
    ["property", "og:title", route.title],
    ["property", "og:description", route.description],
    ["property", "og:url", canonicalUrl(route.path)],
    ["property", "og:image", image],
    ["property", "og:image:type", "image/jpeg"],
    ["property", "og:image:width", "1200"],
    ["property", "og:image:height", "630"],
    ["property", "og:image:alt", imageAlt],
    ["name", "twitter:card", "summary_large_image"],
    ["name", "twitter:title", route.title],
    ["name", "twitter:description", route.description],
    ["name", "twitter:image", image],
    ["name", "twitter:image:alt", imageAlt],
  ] as const;
}

export function renderSeoHead(pathname: string) {
  const route = getSeoRoute(pathname);
  const jsonLd = JSON.stringify(structuredDataFor(route.path)).replace(/</g, "\\u003c");

  return [
    `<title>${escapeHtml(route.title)}</title>`,
    `<link rel="canonical" href="${canonicalUrl(route.path)}" />`,
    ...metaTagsFor(route).map(([attribute, key, content]) =>
      `<meta ${attribute}="${key}" content="${escapeHtml(content)}" />`,
    ),
    `<script type="application/ld+json" data-parallax-glass-seo="structured-data">${jsonLd}</script>`,
  ].join("\n    ");
}
