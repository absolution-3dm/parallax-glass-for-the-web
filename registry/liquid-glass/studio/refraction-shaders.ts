import { studioOptics } from "./studio-optics";
import { CONTACT_REACH, HOVER_POWER } from "./pointer-light";
import { sampleWindow } from "./texture-window";

// Full-screen triangle. CSS coordinates and the uploaded DOM both start at the top left.
export const vertexShader = `#version 300 es
uniform vec2 uViewport;
out vec2 pagePoint;

void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  pagePoint = vec2(corner.x, 1.0 - corner.y) * uViewport;
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}
`;

// The optional final blur clips to the same projected faces as refraction.
export const lensGeometry = `
uniform vec4 uShells[8];
uniform vec2 uFaceSizes[8]; // local half extents, zero for screen-aligned lenses
uniform mat3 uInverses[8];
uniform float uRadii[8];
#ifdef SINGLE_LENS
const int uCount = 1;
#else
uniform int uCount;
#endif

// A negative radius selects x³ + y³ = r³ in the corner quadrant.
// Normalize by the gradient at the rim for pixel-width antialiasing.
float boxDepth(vec2 box, float encoded) {
  float radius = abs(encoded);
  vec2 q = box + radius;
  if (encoded < 0.0 && min(q.x, q.y) > 0.0) {
    vec2 square = q * q;
    float norm = pow(dot(q, square), 1.0 / 3.0);
    float correction = norm * norm / max(length(square), 0.000001);
    return (radius - norm) * mix(1.0, correction, min(norm / radius, 1.0));
  }
  return radius - length(max(box + radius, 0.0)) - min(max(box.x, box.y) + radius, 0.0);
}

// Keep the inexpensive screen-space rectangle for rejection and pointer
// tracking. Only points near a projected face need a perspective divide.
vec2 facePoint(int i, vec2 point, out vec2 halfSize) {
  vec2 offset = point - uShells[i].xy;
  halfSize = uFaceSizes[i];
  if (halfSize.x == 0.0) {
    halfSize = uShells[i].zw * 0.5;
    return offset - halfSize;
  }
  vec3 local = uInverses[i] * vec3(offset, 1.0);
  return local.xy / local.z;
}
`;

// A single draw computes both axes, dispersion, reflections and lighting
// for every active lens. The prefiltered backdrop is shared by all of them.
// Single-lens passes share the same optics. A compile-time count lets the
// driver remove the eight-hit stack and the loops for multi-lens rays.
export function fragmentShader(scrolling: boolean, single = false, overlay = false) {
  return `#version 300 es
${single ? "#define SINGLE_LENS" : ""}
precision highp float;

uniform sampler2D uPage;
${overlay ? "uniform bool uCompositePage;" : ""}
uniform sampler2D u_blurredBg;
uniform int u_blurRadius;
uniform vec4 u_tint;
uniform float u_shadowFactor;
uniform float u_shadowExpand;
uniform vec2 u_shadowPosition;
uniform float u_darkEdgeWidth;
uniform float u_darkEdgeFactor;
uniform float u_darkEdgeSoftness;
uniform float u_darkEdgeFade;
uniform float u_darkEdgeRange;
uniform float u_darkEdgeLighting;
uniform float u_reflectionReach;
uniform float u_reflectionStrength;
uniform float u_reflectionWidth;
uniform float u_extraBrightness;
uniform float u_refSplay;
uniform float u_themeFill;
uniform float u_saturation;
uniform float u_selectionStrength;
uniform vec2 uViewport;
uniform vec4 uSource; // top and height in CSS px, first physical row and logical row count
${lensGeometry}
uniform float uStrengths[8];
uniform float uGlow[8];
uniform float uReflectionWidths[8];
uniform vec4 uBases[8]; // straight sRGB, normal blend
uniform vec4 uFills[8]; // straight sRGB, luminosity blend
uniform float uSaturations[8];
uniform int uNavigation;
uniform int uDrag;
uniform vec4 uSelection;
uniform vec2 uSelectionFill; // gray, alpha
uniform int uRailMask;
uniform vec4 uRails[32]; // per lens: track and range boxes, then their straight RGBA colors
uniform vec4 uContact; // stage-local point, intensity, propagation progress
uniform int uContactMask; // the active shell and its pressed chip
uniform vec2 uGap;

in vec2 pagePoint;
out vec4 color;

vec2 pageUV(vec2 p) {
  return vec2(p.x / uViewport.x, (p.y - uSource.x) / uSource.y);
}

${studioOptics}
${scrolling ? sampleWindow : ""}

vec4 rawPage(vec2 uv) {
  // Bounded stages already use the full, edge-clamped texture.
  return ${scrolling ? "sampleWindow(uPage, uv, uSource.zw)" : "textureLod(uPage, uv, 0.0)"};
}

vec4 samplePage(vec2 p, float blur) {
  vec2 uv = pageUV(clamp(p, vec2(0.0), uViewport));
  if (u_blurRadius == 0 || blur <= 0.0) return rawPage(uv);
  vec4 filtered;
  if (u_blurRadius == 1) {
    // Studio's radius-one Gaussian (sigma = 1/3), evaluated inline. Group
    // four neighbouring texels per axis into two linear reads, including
    // the fractional offset of a refracted ray. No extra framebuffer.
    vec2 size = vec2(textureSize(uPage, 0).x, uSource.w);
    vec2 f = fract(uv * size - 0.5);
    const float w = 0.010867542;
    vec2 r = w + (1.0 - 2.0 * w) * f;
    vec2 left = uv - (f + w * (1.0 - f) / (1.0 - r)) / size;
    vec2 right = uv + (1.0 - f + w * f / r) / size;
    filtered = mix(
      mix(rawPage(left), rawPage(vec2(right.x, left.y)), r.x),
      mix(rawPage(vec2(left.x, right.y)), rawPage(right), r.x), r.y);
  } else {
    filtered = textureLod(u_blurredBg, uv, 0.0);
  }
  if (blur >= 1.0) return filtered;
  return mix(rawPage(uv), filtered, blur);
}

// Combine premultiplied samples while preserving green-ray coverage.
vec4 disperse(vec4 pixel, vec4 red, vec4 blue) {
  pixel.rb += pixel.a * vec2(red.r, blue.b) - pixel.rb * vec2(red.a, blue.a);
  return pixel;
}

// One transmission sample for the entire stack, plus two color taps
// only where the rays actually separated.
vec4 transmitted(vec2 point, vec2 redPoint, vec2 bluePoint, float blur) {
  vec4 pixel = samplePage(point, blur);
  if (any(notEqual(redPoint, point)) || any(notEqual(bluePoint, point))) {
    return disperse(pixel, samplePage(redPoint, blur), samplePage(bluePoint, blur));
  }
  return pixel;
}

vec3 toLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
}

vec3 toSRGB(vec3 c) {
  return mix(12.92 * c, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}
vec3 linearLight(vec4 sampleColor) {
  return toLinear(sampleColor.rgb / max(sampleColor.a, 0.0001)) * sampleColor.a;
}

vec3 incidentLight(vec2 p) {
  // Lateral taps near the viewport boundary must stay inside the visible page.
  return linearLight(rawPage(pageUV(clamp(p, vec2(0.5), uViewport - 0.5))));
}

vec4 reflectionPair(vec2 a, vec2 b, vec3 sceneLight) {
  vec3 light = 0.5 * (incidentLight(a) + incidentLight(b));
  // The refracted scene already contains the ambient light. Compare before
  // tint and exposure so a bright, uniform surface cannot light its own rim.
  // Measure the excess per channel, then scale the original reflection
  // equally across RGB to preserve the hue of nearby coloured lights.
  const vec3 luma = vec3(0.2126, 0.7152, 0.0722);
  vec3 excess = max(light - sceneLight, 0.0);
  float contrast = smoothstep(0.0, max(dot(light, luma), 0.0001), dot(excess, luma));

  // Lift midtones before the shell's blur. A common exposure
  // curve keeps the hue, black point and peak white of the reflected light.
  float peak = max(light.r, max(light.g, light.b));
  float gain = (1.0 + u_extraBrightness) / (1.0 + u_extraBrightness * peak);
  return vec4(light, peak) * (gain * contrast);
}

vec4 environmentLight(vec2 rim, vec2 normal, float t, vec4 scene) {
  // Fit the exterior strip to the visible page along the outward ray.
  vec2 room = mix(rim, uViewport - rim, step(vec2(0.0), normal)) - 0.5;
  vec2 limits = room / max(abs(normal), vec2(0.0001));
  float reach = min(u_reflectionReach, min(limits.x, limits.y));
  if (reach <= 1.5) return vec4(0.0);

  vec2 taps = clamp(t + vec2(-0.045, 0.045), 0.0, 1.0);
  vec2 distance = 1.5 + (reach - 1.5) * taps * (0.24 + 0.76 * taps);
  vec2 a = rim + normal * distance.x;
  vec2 b = rim + normal * distance.y;

  // Filter the exposed reflection and its blend weight together. This
  // softens narrow stripes without applying the midtone boost to their blur.
  const float radius = 1.5; // CSS px on the exterior page
  vec2 tangent = vec2(-normal.y, normal.x) * radius;
  vec2 radial = normal * min(radius, min(distance.x - 1.5, reach - distance.y));
  vec3 sceneLight = linearLight(scene);
  vec4 filtered = 0.4 * reflectionPair(a, b, sceneLight)
                + 0.15 * (reflectionPair(a - tangent, b - tangent, sceneLight)
                        + reflectionPair(a + tangent, b + tangent, sceneLight)
                        + reflectionPair(a - radial, b - radial, sceneLight)
                        + reflectionPair(a + radial, b + radial, sceneLight));
  float falloff = 1.0 - smoothstep(0.32, 1.0, t);
  return filtered * (u_reflectionStrength * falloff * smoothstep(1.5, 5.0, reach));
}

// CSS Luminosity (SetLum + ClipColor). Keep the backdrop's chroma, scaling
// it only as far as needed to fit the target luminosity into the sRGB gamut.
vec4 applyFill(vec4 backdrop, vec4 fill) {
  const vec3 weights = vec3(0.30, 0.59, 0.11);
  float target = dot(fill.rgb, weights);
  vec3 rgb = backdrop.rgb / max(backdrop.a, 0.0001);
  vec3 chroma = rgb - dot(rgb, weights);
  float low = min(chroma.r, min(chroma.g, chroma.b));
  float high = max(chroma.r, max(chroma.g, chroma.b));
  if (low < -target) chroma *= -target / low;
  else if (high > 1.0 - target) chroma *= (1.0 - target) / high;
  // Transparent margins receive the fill itself. The destination
  // stays premultiplied, including at a partially transparent image edge.
  vec3 source = mix(fill.rgb, target + chroma, backdrop.a);
  return mix(backdrop, vec4(source, 1.0), fill.a);
}

// Analytic contour length for a rounded DOM box in place of Studio's
// sampled shape contour. Phase runs from side to top in each quadrant.
float darkEdge(vec2 p, vec2 straight, float radius, vec2 normal, float depth, float pixel) {
  float softness = max(u_darkEdgeSoftness, 0.5 * pixel);
  if (u_darkEdgeFactor == 0.0 || u_darkEdgeWidth == 0.0 || u_darkEdgeRange == 0.0 ||
      depth >= u_darkEdgeWidth + softness) return 0.0;
  float quarter = straight.x + straight.y + 0.5 * PI * radius;
  float distance = normal.y == 0.0 ? abs(p.y)
                 : normal.x == 0.0 ? quarter - abs(p.x)
                 : straight.y + radius * safeAsin(abs(normal.y));
  float phi = 0.5 * PI * distance / quarter * (p.x * p.y >= 0.0 ? 1.0 : -1.0);
  vec2 axis = vec2(-sin(u_glareAngle), cos(u_glareAngle));
  float along = dot(vec2(cos(phi), sin(phi)), axis);
  float facing = dot(normal, axis);
  float phase = 1.0 - 2.0 * mix(along * along, facing * facing, u_darkEdgeLighting);
  float progress = acos(clamp(phase, -1.0, 1.0)) / PI;
  float fade = max(u_darkEdgeFade * u_darkEdgeRange, pixel / quarter);
  float shade = 1.0 - smoothstep(max(u_darkEdgeRange - fade, 0.0), u_darkEdgeRange, progress);
  return u_darkEdgeFactor * shade * (1.0 - smoothstep(max(0.0, u_darkEdgeWidth - softness),
                                                      u_darkEdgeWidth + softness, depth));
}

struct Surface {
  vec2 normal;
  float depth;
  float glow;
  float shade;
  float rimWeight;
};

float reflectionWidth(int i) {
  return uReflectionWidths[i] < 0.0 ? u_reflectionWidth : uReflectionWidths[i];
}

vec4 lightSurface(vec4 through, Surface surface, vec4 scene, vec2 point, int i) {
  // Studio's angle convention uses y-up and unit normals. Preserve the
  // kit's softer pressed rim. Plain chips never become refractive lenses.
  vec2 opticalNormal = surface.normal * vec2(1.0, -1.0) * sqrt(clamp(surface.glow / 0.7, 0.0, 1.0));
  if (i != uDrag && (surface.depth >= u_refThickness || u_refFactor <= 1.0)) opticalNormal = vec2(0.0);
  through = studioMaterial(through, opticalNormal, surface.depth, i == uDrag ? vec4(0.0) : u_tint);
  through.rgb = clamp(through.rgb, 0.0, through.a);
  float width = reflectionWidth(i);
  if (u_reflectionStrength > 0.0 && surface.rimWeight > 0.0 && surface.depth < width && through.a > 0.0) {
    vec2 rim = point + surface.normal * surface.depth;
    vec4 reflection = environmentLight(rim, surface.normal, surface.depth / width, scene) * surface.rimWeight;
    if (reflection.a > 0.0) {
      vec3 linear = toLinear(through.rgb / through.a);
      through.rgb = through.a * toSRGB(linear * (1.0 - reflection.a) + reflection.rgb);
    }
  }
  through.rgb *= 1.0 - surface.shade;
  return through;
}

// The contact lives on the finished surface. Its footprint uses screen
// distance only, so neither the refracted ray nor the steep bevel normal
// can focus a soft light into streaks. Preserve the destination alpha.
vec4 contactLight(vec4 pixel, float coverage) {
  vec2 delta = pagePoint - uContact.xy;
  float d2 = dot(delta, delta);
  if (d2 >= ${CONTACT_REACH}.0 * ${CONTACT_REACH}.0) return pixel;

  // Keep the hover footprint during a press. Expand the extra light with
  // a smooth falloff instead of a moving edge.
  const float hover = ${HOVER_POWER};
  float radius = mix(14.0, 44.0, 1.0 - (1.0 - uContact.w) * (1.0 - uContact.w));
  float energy = min(hover, uContact.z) * exp2(-d2 / (32.0 * 32.0))
               + max(0.0, uContact.z - hover) * exp2(-d2 / (radius * radius));
  energy *= coverage;
  // A full-strength white press light clips the unfilled rail on light glass.
  if ((uContactMask & uRailMask) != 0) energy *= 0.12;

  // Plus lighter in premultiplied sRGB, preserving the surface alpha.
  vec3 lit = pixel.rgb + vec3(0.16 * energy * pixel.a);
  return vec4(min(lit, vec3(pixel.a)), pixel.a);
}

float capsuleCoverage(vec2 point, vec4 box, float pixel) {
  vec2 halfSize = 0.5 * box.zw;
  vec2 p = abs(point - box.xy - halfSize);
  float radius = min(halfSize.x, halfSize.y);
  float depth = radius - length(max(p - halfSize + radius, 0.0));
  return clamp(0.5 + depth / pixel, 0.0, 1.0);
}

float selectionCoverage(vec2 point, float pixel) {
  return capsuleCoverage(point, uSelection, pixel);
}

// A switch has no second capsule. Even an empty slider range retains
// the cross-axis thickness of its track.
bool switchRail(int i) {
  return all(equal(uRails[4 * i + 1].zw, vec2(0.0)));
}

// The rail sits directly behind its own thumb, above the more distant
// backdrop. Evaluate the capsules at the exit of the thumb's ray.
vec4 railAt(int i, vec2 p, float pixel, vec4 scene) {
  int j = 4 * i;
  float rail = capsuleCoverage(p, uRails[j], pixel);
  vec4 track = uRails[j + 2], fill = uRails[j + 3];
  float range = uRails[j + 1].z * uRails[j + 1].w > 0.0 ? capsuleCoverage(p, uRails[j + 1], pixel) : 0.0;
  scene = mix(scene, vec4(track.rgb, 1.0), rail * track.a);
  return mix(scene, vec4(fill.rgb, 1.0), min(rail, range) * fill.a);
}

struct Hit {
  vec2 point;
  vec2 ray;
  Surface surface;
  float weight;
};

struct Intersection {
  Surface surface;
  vec2 ray;
  float blur;
  float weight;
};

const Surface emptySurface = Surface(vec2(0.0), 0.0, 0.0, 0.0, 0.0);
const Intersection miss = Intersection(emptySurface, vec2(0.0), 1.0, 0.0);

// The medial axis is the centre segment and the diagonals running from its
// endpoints to the corner centres. The nearest edge changes across it.
float medialClearance(vec2 p, vec2 halfSize, float radius) {
  vec2 q = abs(p);
  float shortHalf = min(halfSize.x, halfSize.y);
  vec2 end = halfSize - shortHalf;
  vec2 offset = q - end;
  float along = clamp(0.5 * (offset.x + offset.y), 0.0, shortHalf - radius);
  vec2 diagonal = offset - along;
  vec2 centre = q - min(q, end);
  return sqrt(min(dot(diagonal, diagonal), dot(centre, centre)));
}

// Convert the local clearance to a screen-space ray length. For a tilted
// pane, the inverse homography maps a screen displacement to a rational
// local displacement; bound that length in either direction for dispersion.
float screenRayLimit(int i, vec2 point, vec2 p, vec2 direction, float clearance) {
  if (uFaceSizes[i].x == 0.0) return clearance;
  mat3 inverse = uInverses[i];
  float w = (inverse * vec3(point - uShells[i].xy, 1.0)).z;
  vec3 delta = inverse * vec3(direction, 0.0);
  return clearance * max(w, 0.0) /
    max(length(delta.xy - p * delta.z) + clearance * abs(delta.z), 0.00001);
}

// The first half of the range is linear. Above it, ease toward the limit
// with a continuous slope, leaving room even for the furthest colour ray.
float limitRay(float requested, float limit) {
  if (requested <= 0.5 * limit) return requested;
  return limit * (1.0 - 0.25 * limit / max(requested, 0.00001));
}

Intersection intersectLayer(int i, vec2 point, float pixel) {
  vec4 shell = uShells[i];
  vec2 bounds = abs(point - shell.xy - shell.zw * 0.5) - shell.zw * 0.5;
  if (max(bounds.x, bounds.y) >= 0.5 * pixel) return miss;
  vec2 halfSize;
  vec2 p = facePoint(i, point, halfSize);
  vec2 box = abs(p) - halfSize;
  float radius = abs(uRadii[i]);
  float inset = boxDepth(box, uRadii[i]);
  if (inset <= -0.5 * pixel) return miss;

  float depth = max(0.0, inset);
  float weight = uStrengths[i] * clamp(inset / pixel + 0.5, 0.0, 1.0);
  // Beyond the bevel and both rim effects, the normal cannot affect the
  // ray or lighting. Keep depth and coverage for pointer light and tint.
  if (i != uDrag && (depth >= u_refThickness || u_refFactor <= 1.0) &&
      depth >= u_darkEdgeWidth + max(u_darkEdgeSoftness, 0.5 * pixel) &&
      depth >= reflectionWidth(i)) {
    return Intersection(Surface(vec2(0.0), depth, 0.0, 0.0, 0.0), vec2(0.0), 1.0, weight);
  }
  vec2 arc = max(box + radius, 0.0);
  if (uRadii[i] < 0.0) arc *= arc;
  vec2 normal = dot(arc, arc) > 0.0 ? normalize(arc)
              : (box.x > box.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0));
  // The bevel becomes flat before the inward normal reaches another edge's
  // territory. A 44px pill, for example, has at most 22px of bevel depth.
  vec2 edgeDepths = halfSize - abs(p);
  float medialDepth = arc.x > 0.0 && arc.y > 0.0 ? radius
    : normal.x > 0.0 ? min(halfSize.x, edgeDepths.y) : min(halfSize.y, edgeDepths.x);
  float thickness = min(u_refThickness, max(0.0, medialDepth));
  float clearance = medialClearance(p, halfSize, radius);
  normal *= sign(p);
  // Project the local position onto the edge tangent. This vanishes at
  // each midpoint and on circles, and varies continuously around corners.
  float splay = 0.0;
  if (u_refSplay != 0.0) {
    vec2 tangent = vec2(-normal.y, normal.x);
    splay = u_refSplay * dot(p, tangent) / max(halfSize.x, halfSize.y);
  }
  if (uFaceSizes[i].x > 0.0) {
    // Transform the tangent line through p as a covector. Its XY part
    // gives the screen normal for refraction and exterior reflections.
    vec3 line = vec3(normal, -dot(normal, p)) * uInverses[i];
    normal = line.xy / max(length(line.xy), 0.00001);
  }
  // The pressed chip uses the rim normal for light only.
  if (i == uDrag) {
    return Intersection(Surface(normal, depth, uGlow[i], 0.0, 1.0), vec2(0.0), 0.0, weight);
  }
  float bend = studioRefraction(depth, thickness);
  // Only the sampling ray fans out. Keep the lighting normal unchanged.
  vec2 ray = vec2(0.0);
  if (bend > 0.0 && u_refDistance != 0.0 && clearance > 0.0) {
    vec2 direction = -normal - vec2(-normal.y, normal.x) * splay;
    float directionLength = length(direction);
    direction /= max(directionLength, 0.00001);
    // The longest RGB ray stays short of the medial axis. Keeping the
    // original channel ratio avoids discontinuities from clipping each tap.
    float dispersion = 1.0 + (N_G - N_R) * abs(u_refDispersion);
    float limit = 0.95 * screenRayLimit(i, point, p, direction, clearance) / dispersion;
    float requested = bend * abs(u_refDistance) * 1414.213562 * directionLength;
    ray = direction * (sign(u_refDistance) * limitRay(requested, limit));
  }
  float blur = u_blurEdge > 0 || bend <= 0.0 ? 1.0 : depth / thickness;
  // Remove the directional lighting continuously where edge normals meet.
  float rimWeight = smoothstep(0.0, 2.0, clearance);
  float opticalWeight = smoothstep(0.0, 2.0, thickness - depth) * rimWeight;
  float glow = uGlow[i] * opticalWeight * opticalWeight;
  float shade = darkEdge(p, halfSize - radius, radius, normal, depth, pixel) * rimWeight;
  Surface surface = Surface(normal, depth, glow, shade, rimWeight);
  return Intersection(surface, ray, blur, weight);
}

vec4 paintMaterial(int i, vec4 through) {
  vec4 base = uBases[i], fill = uFills[i];
  if (fill.a > 0.0 || uSaturations[i] != 1.0) {
    float gray = dot(through.rgb, vec3(0.213, 0.715, 0.072));
    through.rgb = clamp(mix(vec3(gray), through.rgb, u_saturation), 0.0, through.a);
    base.a *= u_themeFill;
    fill.a *= u_themeFill;
  }
  if (base.a > 0.0) through = mix(through, vec4(base.rgb, 1.0), base.a);
  if (fill.a > 0.0) through = applyFill(through, fill);
  return through;
}

vec4 paintHit(int i, Hit hit, vec4 through, float pixel) {
  vec4 painted = paintMaterial(i, through);
  if ((uRailMask & (1 << i)) != 0) {
    // The nearby rail sits above the backdrop tint and below the surface
    // highlights. Shorten its ray toward the centre to keep the line thin.
    float size = min(uShells[i].z, uShells[i].w);
    vec2 ray = hit.ray * (0.885 * (1.0 - smoothstep(0.0, 0.235 * size, hit.surface.depth)));
    if (switchRail(i)) {
      // The broad switch track contracts inside the face and wraps back
      // up the rim. Measure the offset from the track's centre segment.
      vec4 box = uRails[4 * i];
      vec2 halfSize = box.zw * 0.5;
      vec2 axis = halfSize - min(halfSize.x, halfSize.y);
      vec2 q = hit.point - box.xy - halfSize;
      vec2 radial = q - clamp(q, -axis, axis);
      float rim = 1.0 - smoothstep(0.0, 0.15 * size, hit.surface.depth);
      float strength = smoothstep(0.0, 0.015, abs(u_refDistance)) * smoothstep(1.0, 1.2, u_refFactor);
      ray = 0.88 * rim * hit.ray + radial * (0.28 * strength * (1.0 - rim));
    }
    vec2 p = hit.point + ray;
    vec4 scene = railAt(i, p, pixel, painted);
    if (u_refDispersion > 0.0 && dot(ray, ray) > 0.0) {
      // The rail is close enough that the RGB tips stay within a subpixel.
      vec2 split = ray * min((N_G - N_R) * u_refDispersion * 0.12, 0.45 / length(ray));
      scene = disperse(scene, railAt(i, p + split, pixel, painted), railAt(i, p - split, pixel, painted));
    }
    painted = scene;
  }
  vec4 lit = lightSurface(painted, hit.surface, through, hit.point, i);
  if (i == uNavigation) {
    // Leave the track's refraction intact but let the moving rim read
    // through it without a second bright line across the raised chip.
    lit = mix(painted, lit, 0.18);
    float alpha = uSelectionFill.y * u_selectionStrength * selectionCoverage(hit.point, pixel);
    lit = mix(lit, vec4(vec3(uSelectionFill.x), 1.0), alpha);
  }
  return lit;
}

vec4 shadeGlass(vec2 point, float pixel, int candidates, vec4 background, out float contactCoverage) {
  // The intersection already includes antialiasing and surface opacity.
  // Fading again by bevel depth would leave an unlit strip along the rim.
  contactCoverage = 0.0;
  Hit hits[8];
  int mask = 0;
  vec2 q = point, red = point, blue = point;
  float redScale = 1.0 - (N_R - 1.0) * u_refDispersion;
  float blueScale = 1.0 - (N_B - 1.0) * u_refDispersion;
  float blur = 1.0;
  bool split = false;

  // A stage with one refractive lens has no lower outlines to trace.
  // The pressed chip contributes light separately in main(). Check the
  // entire stage, since even a lone pixel hit can bend into a rear pane.
  if (uCount == 1 || (uCount == 2 && uDrag == 1)) {
    if ((candidates & 1) == 0) return background;
    Intersection h = intersectLayer(0, point, pixel);
    if (h.weight <= 0.0) return background;
    q += h.ray;
    red = u_refDispersion > 0.0 ? point + h.ray * redScale : q;
    blue = u_refDispersion > 0.0 ? point + h.ray * blueScale : q;
    vec4 scene = transmitted(q, red, blue, h.blur);
    vec4 lit = paintHit(0, Hit(point, h.ray, h.surface, h.weight), scene, pixel);
    vec4 shaded = mix(background, lit, h.weight);
    if ((uContactMask & 1) != 0) contactCoverage = h.weight;
    return shaded;
  }

  // Follow the ray from front to back. After a bend, a deeper lens can
  // be hit (or missed) even when the original screen point says otherwise.
  for (int i = uCount - 1; i >= 0; --i) {
    if (i == uDrag) continue;
    // A flat face leaves the centre ray inside the original candidate
    // mask. Displaced rays and subpixel samples still test lower outlines.
    if ((candidates & (1 << i)) == 0 && (mask == 0 || (!split && q == pagePoint))) continue;
    Intersection hit = intersectLayer(i, q, pixel);
    // A displaced red or blue ray can meet a different part of the next
    // bevel. Reuse green's geometry until the first dispersive bend.
    if (split) {
      red += intersectLayer(i, red, pixel).ray * redScale;
      blue += intersectLayer(i, blue, pixel).ray * blueScale;
    } else if (u_refDispersion > 0.0 && any(notEqual(hit.ray, vec2(0.0)))) {
      red = q + hit.ray * redScale;
      blue = q + hit.ray * blueScale;
      split = true;
    }
    if (hit.weight > 0.0) {
      hits[i] = Hit(q, hit.ray, hit.surface, hit.weight);
      mask |= 1 << i;
      blur = min(blur, hit.blur);
    }
    q += hit.ray;
  }

  if (mask == 0) return background;
  vec4 through = transmitted(q, split ? red : q, split ? blue : q, blur);
  float coverage = 0.0;
  // Return through the same intersections. A clear front face transmits
  // the rear rim and tint at their refracted positions.
  for (int i = 0; i < uCount; ++i) {
    if ((mask & (1 << i)) == 0) continue;
    Hit hit = hits[i];
    vec4 lit = paintHit(i, hit, through, pixel);
    coverage = max(coverage, hit.weight);
    through = mix(through, lit, hit.weight / coverage);
    if (uContactMask != 0) {
      if ((uContactMask & (1 << i)) != 0) {
        contactCoverage = max(contactCoverage, hit.weight);
      } else {
        contactCoverage *= 1.0 - hit.weight;
      }
    }
  }
  return mix(background, through, coverage);
}

// Fixed sample positions in sixteenths of a device pixel. Each axis
// samples all eight subpixel intervals, even on a straight highlight.
const int edgeSamples = 8;
const vec2 edgeOffsets[edgeSamples] = vec2[edgeSamples](
  vec2( 1, -3), vec2(-1,  3), vec2( 5,  1), vec2(-3, -5),
  vec2(-5,  5), vec2(-7, -1), vec2( 3,  7), vec2( 7, -7)
);

void main() {
  vec2 stepPx = vec2(dFdx(pagePoint.x), -dFdy(pagePoint.y));
  float pixel = max(stepPx.x, stepPx.y);
  float footprint = 0.75 * pixel; // round up the half diagonal
  // An isolated strip is transparent outside its lenses. A portal needs
  // the complete page in its input before compositing the bar's foreground.
  color = ${overlay ? "uCompositePage ? rawPage(pageUV(pagePoint)) : vec4(0.0)" : "rawPage(pageUV(pagePoint))"};
  float pad = footprint;
  float tail = u_shadowFactor > 0.0 ? 5.0 * u_shadowExpand : 0.0;
  pad += tail + abs(u_shadowPosition.y);
  float shadow = 0.0;
  if (uCount == 0 || (pagePoint.y >= uGap.x + pad && pagePoint.y < uGap.y - pad)) return;

  // Read the sharp page and evaluate its soft shadow once. Include pixels
  // whose centres miss a rounded corner but whose footprints touch it.
  int candidates = 0;
  bool edge = false;
  for (int i = 0; i < uCount; ++i) {
    vec4 shell = uShells[i];
    vec2 halfSize = shell.zw * 0.5;
    vec2 offset = pagePoint - shell.xy - halfSize;
    float radius = uRadii[i]; // clamped to the measured shell in glass-bounds
    vec2 outside = abs(offset - u_shadowPosition) - halfSize;
    if (i != uDrag && tail > 0.0 && max(outside.x, outside.y) < tail) {
      vec2 size;
      vec2 shadowPoint = facePoint(i, pagePoint - u_shadowPosition, size);
      vec2 shadowBox = abs(shadowPoint) - size;
      float d = abs(boxDepth(shadowBox, radius));
      float strength = uStrengths[i] * (i == uNavigation ? 0.18 : 1.0);
      // The lifted switch casts a colored shadow on its DOM thumb.
      // Fade the neutral shadow as the lens grows past the track.
      if ((uRailMask & (1 << i)) != 0 && switchRail(i)) {
        strength *= 1.0 - 0.9 * smoothstep(0.85, 1.23, shell.w / uRails[4 * i].w);
      }
      shadow = max(shadow, exp(-d / u_shadowExpand) * 0.6 * u_shadowFactor * strength);
    }
    vec2 box = abs(offset) - halfSize;
    if (max(box.x, box.y) >= footprint) continue;
    vec2 size;
    vec2 p = facePoint(i, pagePoint, size);
    float inset = boxDepth(abs(p) - size, radius);
    if (inset <= -footprint) continue;
    candidates |= 1 << i;
    float band = u_reflectionStrength > 0.0 ? max(4.0, reflectionWidth(i)) : 4.0;
    if (inset < band + footprint) edge = true;
  }
  // Preserve premultiplied alpha in transparent margins.
  color.rgb = max(vec3(0.0), color.rgb - shadow * color.a);
  color.a += shadow * (1.0 - color.a);
  if (candidates == 0) return;

  // Average premultiplied results, never ray positions. The bevel can
  // compress dozens of background texels into a single output pixel.
  int count = edge ? edgeSamples : 1;
  float sampleWidth = pixel / float(count);
  vec4 sum = vec4(0.0);
  for (int j = 0; j < count; ++j) {
    vec2 offset = edge ? stepPx * edgeOffsets[j] / 16.0 : vec2(0.0);
    vec2 point = pagePoint + offset;
    float contactCoverage;
    vec4 base = shadeGlass(point, sampleWidth, candidates, color, contactCoverage);
    // Overlay the chip's light on the finished image, including where
    // the chip extends beyond the bar. It never displaces the bar's edge.
    if (uDrag >= 0 && (candidates & (1 << uDrag)) != 0) {
      Intersection chip = intersectLayer(uDrag, point, sampleWidth);
      if (chip.weight > 0.0) {
        vec4 lit = lightSurface(base, chip.surface, base, point, uDrag);
        base = mix(base, lit, chip.weight);
        // Extend the shared light to the overhang without adding it twice.
        if ((uContactMask & (1 << uDrag)) != 0) contactCoverage = max(contactCoverage, chip.weight);
      }
    }
    if (contactCoverage > 0.0 && base.a > 0.0) base = contactLight(base, contactCoverage);
    sum += base;
  }
  color = sum / float(count);
}
`;
}
