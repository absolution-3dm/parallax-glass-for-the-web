# Parallax Glass regression guard

This repository distributes editable source through the shadcn Registry.
Keep `registry/liquid-glass/` free of private runtime packages, Next.js route
dependencies and `@/` imports. Only the animated compositions require Motion.

## WebGL refraction

Read [the rendering notes](docs/glass-refraction.md) before changing optics.
`LiquidGlassStage` draws the supplied backdrop through HTML-in-Canvas and
WebGL 2. Keep the original backdrop mounted once and controls in the foreground.

- Calculate the full two-dimensional ray in the fragment shader. All active
  lenses, including the pressed selection, share one refraction draw per stage.
- Keep Gaussian blur preparation separate and reuse the filtered texture when
  only geometry or lighting changes. The inline blur radii are 0 and 1.
- Keep the lens array size in sync with the measured bounds. Extra surfaces
  retain their CSS material. Disable CSS paint only after a successful draw.
- Preserve the Liquid Glass Studio license alongside the shader source.
- Keep the stage defaults in `studio/studio-settings.ts` and the control presets
  in `materials/materials.json`. Navigation, control and panel use 3px CSS blur.

## Fallback and content

Safari, Firefox, standalone controls and browsers without native drawable
support use CSS blur, tint and highlights. Preserve the original backdrop and
its event handlers on initialization failure, context loss and teardown.

- Never filter unrelated page content, capture or clone the page, or replace
  live content with an image copy.
- Inline vector paths paint edges and masks only. Keep displacement out of
  the CSS fallback.

Check high-contrast stripes across all four edges in both themes, verify
CSS fallback and test dragging after a resize. Regenerate `public/r/` with
`pnpm registry:build` whenever the installable source or manifest changes.
