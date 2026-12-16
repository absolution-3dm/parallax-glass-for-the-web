// Liquid Glass Studio © 2024 Charles Yin, MIT. See LIQUID-GLASS-STUDIO-LICENSE.txt.
// https://github.com/iyinchao/liquid-glass-studio/tree/f7b28c36305a862f5cffed3ddd51511cf1204f56/src/shaders
// WebGL fragment-main.glsl, STEP 9. The page supplies its own measured SDF,
// image sampling and premultiplied alpha. Keep the original optical equations,
// colour conversions and UI uniform names; omit the eight diagnostic modes.
export const studioOptics = `
#define PI (3.14159265359)

const float N_R = 1.0 - 0.02;
const float N_G = 1.0;
const float N_B = 1.0 + 0.02;

uniform float u_refThickness;
uniform float u_refDistance;
uniform float u_refFactor;
uniform float u_refDispersion;
uniform float u_refFresnelRange;
uniform float u_refFresnelFactor;
uniform float u_refFresnelHardness;
uniform float u_glareRange;
uniform float u_glareConvergence;
uniform float u_glareOppositeFactor;
uniform float u_glareFactor;
uniform float u_glareHardness;
uniform float u_glareAngle;
uniform int u_blurEdge;

float safeAsin(float x) {
  return asin(clamp(x, -1.0, 1.0));
}

// Pixel depth replaces -merged * u_resolution1x.y. Test the flat face
// first to avoid pow on a negative base, undefined in GLSL ES.
float studioRefraction(float nmerged) {
  if (nmerged >= u_refThickness || u_refFactor <= 1.0) return 0.0;
  float x_R_ratio = 1.0 - nmerged / u_refThickness;
  float thetaI = safeAsin(pow(x_R_ratio, 2.0));
  float thetaT = safeAsin(1.0 / u_refFactor * sin(thetaI));
  float edgeFactor = -1.0 * tan(thetaT - thetaI);
  return edgeFactor;
}

// LCH stack from https://github.com/Rachmanin0xFF/GLSL-Color-Functions/blob/main/color-functions.glsl
const vec3 D65_WHITE = vec3(0.95045592705, 1.0, 1.08905775076);
//                          0.3457/0.3585  1.0  (1.0-0.3457-0.3585)/0.3585
const vec3 D50_WHITE = vec3(0.96429567643, 1.0, 0.82510460251);
vec3 WHITE = D65_WHITE;
const mat3 RGB_TO_XYZ_M = mat3(
  0.4124, 0.3576, 0.1805,
  0.2126, 0.7152, 0.0722,
  0.0193, 0.1192, 0.9505
);
const mat3 XYZ_TO_XYZ50_M = mat3(
   1.0479298208405488  ,  0.022946793341019088, -0.05019222954313557 ,
   0.029627815688159344,  0.990434484573249   , -0.01707382502938514 ,
  -0.009243058152591178,  0.015055144896577895,  0.7518742899580008
);
const mat3 XYZ_TO_RGB_M = mat3(
   3.2406255, -1.537208 , -0.4986286,
  -0.9689307,  1.8757561,  0.0415175,
   0.0557101, -0.2040211,  1.0569959
);
const mat3 XYZ50_TO_XYZ_M = mat3(
   0.9554734527042182  , -0.023098536874261423,  0.0632593086610217  ,
  -0.028369706963208136,  1.0099954580058226  ,  0.021041398966943008,
   0.012314001688319899, -0.020507696433477912,  1.3303659366080753
);
float UNCOMPAND_SRGB(float a) {
  return a > 0.04045
    ? pow((a + 0.055) / 1.055, 2.4)
    : a / 12.92;
}
float COMPAND_RGB(float a) {
  return a <= 0.0031308
    ? 12.92 * a
    : 1.055 * pow(a, 0.41666666666) - 0.055;
}
vec3 RGB_TO_XYZ(vec3 rgb) {
  return WHITE == D65_WHITE
    ? rgb * RGB_TO_XYZ_M
    : rgb * RGB_TO_XYZ_M * XYZ_TO_XYZ50_M;
}
vec3 SRGB_TO_RGB(vec3 srgb) {
  return vec3(UNCOMPAND_SRGB(srgb.x), UNCOMPAND_SRGB(srgb.y), UNCOMPAND_SRGB(srgb.z));
}
vec3 RGB_TO_SRGB(vec3 rgb) {
  return vec3(COMPAND_RGB(rgb.x), COMPAND_RGB(rgb.y), COMPAND_RGB(rgb.z));
}
vec3 SRGB_TO_XYZ(vec3 srgb) {
  return RGB_TO_XYZ(SRGB_TO_RGB(srgb));
}
float XYZ_TO_LAB_F(float x) {
  //          (24/116)^3                         1/(3*(6/29)^2)     4/29
  return x > 0.00885645167
    ? pow(x, 0.333333333)
    : 7.78703703704 * x + 0.13793103448;
}
vec3 XYZ_TO_LAB(vec3 xyz) {
  vec3 xyz_scaled = xyz / WHITE;
  xyz_scaled = vec3(
    XYZ_TO_LAB_F(xyz_scaled.x),
    XYZ_TO_LAB_F(xyz_scaled.y),
    XYZ_TO_LAB_F(xyz_scaled.z)
  );
  return vec3(
    116.0 * xyz_scaled.y - 16.0,
    500.0 * (xyz_scaled.x - xyz_scaled.y),
    200.0 * (xyz_scaled.y - xyz_scaled.z)
  );
}
vec3 SRGB_TO_LAB(vec3 srgb) {
  return XYZ_TO_LAB(SRGB_TO_XYZ(srgb));
}
vec3 LAB_TO_LCH(vec3 Lab) {
  return vec3(Lab.x, sqrt(dot(Lab.yz, Lab.yz)), (dot(Lab.yz, Lab.yz) > 0.0 ? atan(Lab.z, Lab.y) : 0.0) * 57.2957795131);
}
vec3 SRGB_TO_LCH(vec3 srgb) {
  return LAB_TO_LCH(SRGB_TO_LAB(srgb));
}
vec3 XYZ_TO_RGB(vec3 xyz) {
  return WHITE == D65_WHITE
    ? xyz * XYZ_TO_RGB_M
    : xyz * XYZ50_TO_XYZ_M * XYZ_TO_RGB_M;
}
vec3 XYZ_TO_SRGB(vec3 xyz) {
  return RGB_TO_SRGB(XYZ_TO_RGB(xyz));
}
float LAB_TO_XYZ_F(float x) {
  //                                     3*(6/29)^2         4/29
  return x > 0.206897
    ? x * x * x
    : 0.12841854934 * (x - 0.137931034);
}
vec3 LAB_TO_XYZ(vec3 Lab) {
  float w = (Lab.x + 16.0) / 116.0;
  return WHITE *
  vec3(LAB_TO_XYZ_F(w + Lab.y / 500.0), LAB_TO_XYZ_F(w), LAB_TO_XYZ_F(w - Lab.z / 200.0));
}
vec3 LAB_TO_SRGB(vec3 lab) {
  return XYZ_TO_SRGB(LAB_TO_XYZ(lab));
}
vec3 LCH_TO_LAB(vec3 LCh) {
  return vec3(LCh.x, LCh.y * cos(LCh.z * 0.01745329251), LCh.y * sin(LCh.z * 0.01745329251));
}
vec3 LCH_TO_SRGB(vec3 lch) {
  return LAB_TO_SRGB(LCH_TO_LAB(lch));
}

float studioFalloff(float depth, float extent, float hardness) {
  if (extent <= 0.0) return 0.0;
  float base = 1.0 - depth / 1500.0 * pow(500.0 / extent, 2.0) + hardness;
  return pow(max(0.0, base), 5.0);
}

// Normal uses Studio's y-up coordinates. Pass a zero normal on the flat
// face, where the original shader applies just the basic tint.
vec4 studioMaterial(vec4 blurredPixel, vec2 normal, float depth, vec4 u_tint) {
  // basic tint
  vec4 outColor = mix(blurredPixel, vec4(u_tint.r, u_tint.g, u_tint.b, 1.0), u_tint.a * 0.8);

  if (dot(normal, normal) == 0.0) return outColor;

  // add fresnel
  float fresnelFactor = clamp(
    studioFalloff(depth, u_refFresnelRange, u_refFresnelHardness),
    0.0,
    1.0
  );

  float glareGeoFactor = clamp(studioFalloff(depth, u_glareRange, u_glareHardness), 0.0, 1.0);
  if (fresnelFactor == 0.0 && glareGeoFactor == 0.0) return outColor;

  vec3 fresnelTintLCH = SRGB_TO_LCH(
    mix(vec3(1.0), vec3(u_tint.r, u_tint.g, u_tint.b), u_tint.a * 0.5)
  );
  fresnelTintLCH.x += 20.0 * fresnelFactor * u_refFresnelFactor;
  fresnelTintLCH.x = clamp(fresnelTintLCH.x, 0.0, 100.0);

  outColor = mix(
    outColor,
    vec4(LCH_TO_SRGB(fresnelTintLCH), 1.0),
    fresnelFactor * u_refFresnelFactor * 0.7 * length(normal)
  );

  // Studio's directional term is the squared projection onto the light.
  // Its sign before squaring selects the opposite light. This avoids
  // atan(y, +/-0) flipping sides halfway along a horizontal edge.
  vec2 light = vec2(sin(u_glareAngle), cos(u_glareAngle));
  float facing = dot(normalize(normal), light);
  float side = facing < 0.0 ? u_glareOppositeFactor : 1.0;
  float glareAngleFactor = facing * facing * 1.2 * side * u_glareFactor;
  glareAngleFactor = clamp(pow(glareAngleFactor, 0.1 + u_glareConvergence * 2.0), 0.0, 1.0);

  vec3 glareTintLCH = SRGB_TO_LCH(
    mix(blurredPixel.rgb, vec3(u_tint.r, u_tint.g, u_tint.b), u_tint.a * 0.5)
  );
  glareTintLCH.x += 150.0 * glareAngleFactor * glareGeoFactor;
  glareTintLCH.y += 30.0 * glareAngleFactor * glareGeoFactor;
  glareTintLCH.x = clamp(glareTintLCH.x, 0.0, 120.0);

  outColor = mix(
    outColor,
    vec4(LCH_TO_SRGB(glareTintLCH), 1.0),
    glareAngleFactor * glareGeoFactor * length(normal)
  );
  return outColor;
}
`;
