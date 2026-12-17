# Liquid Glass rendering

[`LiquidGlassStage`](../registry/liquid-glass/liquid-glass-stage.tsx)
uses WebGL 2 to refract one supplied backdrop under a group of controls.
A standalone [`LiquidGlass`](../registry/liquid-glass/liquid-glass.tsx)
uses the same CSS material that a stage shows before its first frame and
when native drawing is unavailable.

## What the stage draws

Pass the background scene to `backdrop` once. Its absolute layer fills the
space determined by the foreground and the stage’s CSS. Labels, buttons
and other controls stay in the foreground DOM. Keep the stage large enough
for a dragged lens or an expanded menu.

The [renderer](../registry/liquid-glass/studio/render-glass.ts) sets up a
native HTML-in-Canvas drawable for the scene. It moves the original
backdrop into the canvas with `moveBefore`, updates its hit testing with
`updateElementGeometry` and uploads its pixels to a WebGL texture with
`texElementSubImage2D` during a paint event. The stage never captures the
surrounding page, duplicates DOM or filters unrelated content.

The [geometry pass](../registry/liquid-glass/studio/glass-bounds.ts) measures
the visible shells relative to the stage. It sends their positions, sizes,
corner radii and theme colors to the shader. Measurements account for
movement during a drag, a resize or a menu transition.

- Each stage handles up to eight visible rounded rectangles.
  Place overlapping controls in DOM order from back to front. A pressed
  navigation chip uses one slot.
- To tilt a surface, apply a centered transform such as
  `perspective(2200px) rotateX(-22deg) rotateY(-28deg)` to `LiquidGlass`
  itself. A wrapper may translate it. The renderer reads the surface's
  own matrix and does not reconstruct rotations on ancestors.
- The shader draws one segmented selection. Additional groups and surfaces
  beyond the eight-lens limit keep their CSS material.
- The front lens bends the view of each lens behind it. Foreground text
  and controls stay out of the source texture.
- Set `renderer="css"` on a stage to disable WebGL for the group, or on an
  individual surface to exclude just that control.

### Scrolling backdrops

For a fixed navigation bar, set `viewport` on the stage and pass the
original scrolling content as its backdrop. The backdrop sets the document
height. A sticky canvas moves its sampling window and hit targets together.
Position the foreground bar with CSS.

The [texture window](../registry/liquid-glass/studio/texture-window.ts)
keeps overlapping rows in the same GPU texture as you scroll. Within the
cache, a scroll changes only the sampling coordinates. At the boundary,
the renderer uploads the newly exposed strips and wraps at the end of the
texture. It aligns samples to backing pixels to keep text sharp.

For a page like the [playground](../src/playground.tsx), place
`data-glass-regions=""` on the sole backdrop root. Its direct children
must form a stable vertical stack of full-width opaque sections with no
gaps, overlap or outer margins. Keep the root free of padding. Each section
can change height and content independently. A change to one section
refreshes only its cached rows. The renderer can cache up to 3.5 viewports,
subject to an 80 MiB page texture budget and the device's texture size
limit. Gaussian blur reads a smaller window of this cache. Its targets and
pages without sections use the viewport plus at most 384 CSS pixels of
vertical padding. When all viewport lenses are near the top and splay is
zero, a scissor rectangle limits the blur passes to reachable rows. It
includes the maximum dispersed ray, scroll slack and kernel support. The
full sharp texture stays available for reflections and page content.

Inside this scrolling content, a stage with static artwork can opt into
`decorativeBackdrop`. This makes its backdrop inert. Keep links, buttons
and other interactive content in the foreground. The renderer moves the
artwork to a separate source canvas beside the viewport canvas to avoid
nesting native drawables in Chromium. The inner stage's WebGL output stays
in place. Nested stages with interactive backdrops keep their CSS material.

For an animated first section, the playground uses `data-glass-underlay=""`
on that section. Use this only when a single `decorativeBackdrop` stage
fills the section edge to edge. The artwork must be opaque and the section
and stage backgrounds transparent. Keep text and controls above the artwork
and avoid CSS blending or backdrop filters that depend on the artwork.

In this mode both stages use the viewport's WebGL context. The decorative
stage writes to a retained texture at its own pixel ratio. The viewport
composites the original foreground over that texture when sampling the page,
including on the first Gaussian pass. Moving a pane redraws its old and new
bounds, shadows and any panes in front that could refract it. Rows above
the change stay blurred until scrolling or a longer ray needs more rows.
Losing the shared context restores both original backdrops and CSS paints.

## One WebGL draw for all active lenses

On each redraw, the stage passes the full set of measured shells to the
[fragment shader](../registry/liquid-glass/studio/refraction-shaders.ts).
A single `gl.drawArrays` call computes refraction across all active lenses.
For each sample, the shader finds the distance to the rounded edge, derives
its normal and calculates the two-dimensional offset directly. It uses
that offset to read the shared background texture. Dispersion, reflections,
edge smoothing and pointer light run in the same draw.

The stage may prepare a second, blurred texture before this draw. When
`blurRadius` exceeds 1, the [Gaussian blur](../registry/liquid-glass/studio/studio-blur.ts)
runs in separate passes and caches the result. Moving a lens over an
unchanged scene reuses that texture.

### Overlapping glass

For a tilted pane the bounding rectangle only rules out distant samples.
The renderer inverts the projection of the pane's plane and reuses that
matrix while the pane moves. The shader locates each intersection in
local coordinates, then transforms the edge normal back into screen space
for refraction and reflections.

The shader follows the ray from front to back. After each bend it tests
the next outline at the displaced point. A ray can now enter a lens that
the original screen point missed. Once the colors separate, red and blue
follow their own paths through the remaining lenses.

The shader reads the backdrop at the final coordinates and applies each
surface’s tint, reflections and highlights from back to front. This lets
a rear rim show through a flat front face and bend at its bevel.

The navigation bar uses the normal refraction path. The shader skips the
pressed chip when tracing rays, then adds its highlights and environmental
reflections over the finished bar. This keeps the bar's rim in place and
the chip's overhang transparent, with no additional blur, tint or shadow.

## Optical model

[Studio settings](../registry/liquid-glass/studio/studio-settings.ts) belong
to each stage. Changing a setting updates shader uniforms without rebuilding
the program. The [optical equations](../registry/liquid-glass/studio/studio-optics.ts)
adapt Charles Yin’s Liquid Glass Studio under its
[MIT license](../registry/liquid-glass/studio/LIQUID-GLASS-STUDIO-LICENSE.txt).

### Refraction and dispersion

At the bevel, the sine of the incident angle follows
`(1 - depth / thickness)²`. The shader uses Snell’s law to calculate the
transmitted angle and samples the scene along the inward normal. The bend
fades toward the flat face. Site defaults use a thickness of 20.3, a
distance of 0.05 and a refractive index of 1.76.

The site adds `refSplay` to the Studio lens controls. It projects the local
point onto the edge tangent and divides by the longer half-size. This signed
fraction scales the existing bend along the screen tangent. Increasing splay
from 0% to 100% moves samples toward the midpoint, making the visible
pattern spread toward both ends. Zero keeps the original ray. Lighting uses the unmodified surface normal.

Dispersion offsets the red and blue samples on either side of green. At
the default `refDispersion` of 7.92, each bend is scaled by ±15.84%.
A value of zero skips both extra samples.

### Blur and edge quality

The blur works on premultiplied colors in backing pixels. A radius of zero
bypasses the blur. Radius one uses inline texture samples. Radii 2–200 use
vertical and horizontal passes, with downsampling above eight.

The shader evaluates eight subpixel positions near the rim so thin lines stay
visible as the lens moves. It averages the finished colors, including coverage,
refraction and light. The flat face uses one sample. The default GPU blur
radius is 12 backing pixels. The final `shellBlur` defaults to 0 CSS px.

### Lighting and press feedback

The shader adjusts saturation, applies the theme paints and adds tint,
Fresnel light, glare and environmental reflections. It compares nearby
light with the untinted scene in linear RGB. A uniform background contributes
no extra reflection. By default the outer 2 CSS px reflect colors from up
to 160 CSS px away, bounded by the stage.

[Pointer lighting](../registry/liquid-glass/studio/pointer-light.ts) uses
screen distance from the contact point. A primary press reaches full
intensity in 80 ms and spreads over 160 ms. Release fades over 180 ms.
Reduced motion skips expansion. The pressed chip and its parent share
the light. Use `pointerHighlight={false}` to disable it on a surface.

## CSS material and fallback

The [capability check](../registry/liquid-glass/browser-support.ts) runs
after hydration. A supported stage loads the WebGL renderer as it approaches
the viewport. Safari, Firefox and browsers missing the required drawing
APIs keep the original backdrop and CSS paint.

Only successfully drawn shells receive `data-glass-optics="lit"`. This
turns off duplicate CSS lighting and shadows while preserving the final
shell blur. If a shader fails, the first paint times out or the context
is lost, the renderer restores the original backdrop and CSS material.
Inspect `data-glass-renderer` on the stage or use `onRendererChange` in a
client component to distinguish `css` and `webgl`.

The shell applies one CSS backdrop filter. The
[presets](../registry/liquid-glass/materials/materials.json) use 3 CSS px of
blur for navigation, controls and panels, 6 px for the five physical
presets and 0 px for a pressed selection. Saturation starts at 2.
Setting `backdrop={false}` removes that sampler. Keep the filter directly
on a transformed shell. A nested filter can report the expected blur
while leaving the background sharp.

The [shared paint](../registry/liquid-glass/paint/glass-paint.tsx) applies
a base, luminosity, inner shade, two soft directional lights and a thin rim.
Inline SVG paths paint the edge highlights and inner shade. Six matching
ribbons mask the fills under the bright arcs, letting through more of the
background color. Resizing updates these paths in place. Keep the paint
wrappers free of isolation so that color dodge and burn see the sampled
colors. CSS softens the backdrop and leaves straight lines straight.

## Visual checks

1. Use [the striped example](../README.md#a-refractive-stage). Inspect
   `data-glass-renderer` and check that all four edges bend the stripes
   in WebGL. Compare the straight edges and the rounded corners in both
   light and dark modes.
2. Set `renderer="css"`. The stripes should soften and keep their
   direction. A control with `backdrop={false}` should leave them sharp.
3. Move the lens, resize the stage and drag a navigation selection.
   Check that the shell's rim stays in place under the pressed chip and
   highlights extend beyond it without clipping. Confirm that the label stays
   sharp and another stage keeps its own settings.
4. Overlap two lenses. The rear edge should be visible through the flat
   front face. Tilt the front lens and move its bevel across the rear edge.
   Check that the bend follows the sloped outline through all four corners.
5. Force context loss on a test stage. Verify that the canvas is removed,
   the original backdrop remains interactive, the mode returns to `css`
   and neighboring stages keep their own mode.
