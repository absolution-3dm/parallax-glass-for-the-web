export const tahoeWallpaper = "/images/macos-tahoe-dark.webp";

export const topNavigationItems = [
  { value: "menu", label: "Home", href: "#menu" },
  { value: "customize", label: "Customize", href: "#customize" },
  { value: "installation", label: "Installation", href: "#installation" },
  { value: "guides", label: "Guides", href: "#guides" },
];

/** Hero Get component CTA — cooler blue glass pill. */
export const heroCtaMaterial = {
  preset: "control" as const,
  fill: "#0071e3",
  tint: 0.08,
};

/** Shared by the Hero secondary button and both customizer controls. */
export const heroSecondarySurface = {
  height: 44,
  borderRadius: 22,
  material: { preset: "control", fill: "#080808", tint: 0.28 },
  reflectionWidth: 2,
  className: "hero-cta__glass",
} as const;
