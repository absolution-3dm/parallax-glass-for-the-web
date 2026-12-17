/** Directional lighting from the rounded contour and the light angle. */
export const edgeHighlightRecipe = {
  width: 2, // maximum band thickness in CSS pixels
  angle: 0,
  convergence: 1.5,
  opposite: 0.84,
} as const;

type RimPoint = { x: number; y: number; nx: number; ny: number };

export const innerLightRecipe = { shadeDepth: 16, ambient: 0.2 } as const;

/** Beam travels downward at 0° and rightward at 90°. CSS gradients follow it. */
export function glassLightDirection(degrees: number = edgeHighlightRecipe.angle) {
  const normalized = (degrees % 360 + 360) % 360;
  const radians = normalized * Math.PI / 180;
  return { x: Math.sin(radians), y: Math.cos(radians), cssAngle: 180 - normalized };
}

/** Broad light retains a soft floor along straight sides, unlike a narrow glare arc. */
export function innerLightStrength(nx: number, ny: number, side: "near" | "far", degrees: number = edgeHighlightRecipe.angle) {
  const light = glassLightDirection(degrees);
  const facing = -(nx * light.x + ny * light.y);
  const directed = Math.max(0, side === "near" ? facing : -facing);
  return (innerLightRecipe.ambient + (1 - innerLightRecipe.ambient) * directed) *
    (side === "far" ? edgeHighlightRecipe.opposite : 1);
}

/** Doubled-angle glare creates two opposed arcs with a dimmer far side. */
export function edgeLightStrength(nx: number, ny: number, degrees: number = edgeHighlightRecipe.angle) {
  const light = glassLightDirection(degrees);
  const facing = nx * light.x + ny * light.y;
  const arc = Math.pow(facing ** 2, edgeHighlightRecipe.convergence);
  const farSide = facing > 0;
  return arc * (farSide ? edgeHighlightRecipe.opposite : 1);
}

function ribbons(
  points: RimPoint[],
  maxWidth: number,
  scales: number[],
  strength: (nx: number, ny: number) => number,
) {
  // Move the outer edge a fraction inward to avoid a bright AA silhouette.
  const outerInset = 0.15;
  const point = (p: RimPoint, distance: number) =>
    `${(p.x - p.nx * distance).toFixed(3)},${(p.y - p.ny * distance).toFixed(3)}`;
  // Every band on this contour shares its outer path and light direction.
  const outside = `M${points.map(p => point(p, outerInset)).join(" L")} L`;
  const strengths = points.map(p => strength(p.nx, p.ny));
  return scales.map(scale => {
    const thickness = maxWidth * scale;
    const inside = points.map((p, i) => point(p, outerInset + thickness * strengths[i]));
    return `${outside}${inside.reverse().join(" L")} Z`;
  });
}

function rimContours(width: number, height: number, radius: number) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  const top: RimPoint[] = [{ x: 0, y: height / 2, nx: -1, ny: 0 }];
  const bottom: RimPoint[] = [{ x: width, y: height / 2, nx: 1, ny: 0 }];
  const arc = (points: RimPoint[], cx: number, cy: number, start: number) => {
    // 24 samples per corner keep chord error below 0.03px for header pills.
    for (let step = 0; step <= 24; step++) {
      const angle = start + step * Math.PI / 48;
      const nx = Math.cos(angle);
      const ny = Math.sin(angle);
      points.push({ x: cx + r * nx, y: cy + r * ny, nx, ny });
    }
  };
  arc(top, r, r, Math.PI);
  arc(top, width - r, r, Math.PI * 1.5);
  top.push({ x: width, y: height / 2, nx: 1, ny: 0 });
  arc(bottom, width - r, height - r, 0);
  arc(bottom, r, height - r, Math.PI / 2);
  bottom.push({ x: 0, y: height / 2, nx: -1, ny: 0 });
  return { top, bottom, radius: r };
}

/** Filled contour ribbons taper with the strength of the edge light. */
export function buildEdgeHighlightPaths(width: number, height: number, radius: number, degrees: number = edgeHighlightRecipe.angle) {
  if (width <= 0 || height <= 0) return { top: [], bottom: [] };
  const { top, bottom } = rimContours(width, height, radius);
  // Nested bands approximate the old inward falloff without a filter pass.
  const maxWidth = Math.min(edgeHighlightRecipe.width, width / 4, height / 4);
  const bands = [1, 0.65, 0.3];
  const strength = (nx: number, ny: number) => edgeLightStrength(nx, ny, degrees);
  return {
    top: ribbons(top, maxWidth, bands, strength),
    bottom: ribbons(bottom, maxWidth, bands, strength),
  };
}

// Shared by visible highlights and tint transmission so color never forms an
// independent uniform rim outside the directional lighting geometry.
export const edgeBandOpacities = [0.12, 0.25, 0.7];

// Subpixel distance samples with a quadratic optical-density falloff.
// Incremental alpha accounts for overlap, keeping density stable as sample count
// changes. The 2px paint blur integrates these samples into a soft shade.
const innerShadeSamples = 32;
const innerShadeDensity = 0.55;
export const innerBandOpacities = Array.from({ length: innerShadeSamples }, (_, index) => {
  const previous = index / innerShadeSamples;
  const next = (index + 1) / innerShadeSamples;
  return 1 - Math.exp(-innerShadeDensity * (next * next - previous * previous));
});

/** Distance bands follow both straight segments and corner normals continuously. */
export function buildInnerShadePaths(width: number, height: number, radius: number, degrees: number = edgeHighlightRecipe.angle) {
  if (width <= 0 || height <= 0) return [];
  const contour = rimContours(width, height, radius);
  const points = [...contour.top, ...contour.bottom];
  // Keep opposing bands separated and inward offsets inside each corner radius.
  const limit = Math.min(Math.min(width, height) * 0.35, contour.radius > 0 ? contour.radius * 0.8 : Infinity);
  const shadeDepth = Math.min(innerLightRecipe.shadeDepth, limit);
  const shade = (nx: number, ny: number) => innerLightStrength(nx, ny, "far", degrees) / edgeHighlightRecipe.opposite;
  const bands = innerBandOpacities.map((_, index) => 1 - index / innerBandOpacities.length);
  return ribbons(points, shadeDepth, bands, shade);
}
