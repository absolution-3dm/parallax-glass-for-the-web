# Liquid Glass rendering

[`LiquidGlassStage`](../registry/liquid-glass/liquid-glass-stage.tsx)
uses WebGL 2 to refract one supplied backdrop under a group of controls.
A standalone [`LiquidGlass`](../registry/liquid-glass/liquid-glass.tsx)
uses the same CSS material that a stage shows before its first frame and
when native drawing is unavailable.

## Automatic DOM layers in the MVP

The [root observer](../registry/liquid-glass/glass-root.tsx) discovers
local scenes inside one application boundary. The [planner](../registry/liquid-glass/root-planes.ts)
sorts positioned branches by numeric z-index and stable DOM order. It
groups the ordinary siblings before any glass into a live source. Each
glass-bearing branch opens a plane. Ordinary siblings after that branch
composite with its sharp foreground before the next refraction draw.

The root projects these branches through named slots in each scene's
shadow tree. Only renderer-owned wrappers move into the drawable canvas.
The renderer maps each measured shell to its assigned branch. In a bounded
overlay scene, reordering a heading reassigns a slot and changing the
number of planes recreates the drawable. A default slot restores unslotted
children on teardown. Each scene draws only its own content. See the
[MVP restrictions](../README.md#automatic-glass).

### Normal flow and local scrolling

Auto-height cards project all ordinary siblings through the same slot.
A spacer follows the intrinsic block height via ResizeObserver. The
absolute canvas stays aligned while the parent and following siblings
continue to respond to text wrapping and expanding articles.

A vertical scrollport keeps its original sticky header and footer outside
the drawable. The wrapper reserves their measured heights with matching
padding and negative margins. Its canvas is sticky and sized to the
scrollport. Both bars share one pass. The same texture window used by
the page viewport now also follows the local scroll event. Hit-test
geometry updates in the capture phase. Removing the last bar tears the
renderer down. The original scroll element and article nodes remain live.

### Fixed navigation, nested glass and portals

In `/auto#page` and `/auto#depth`, one sticky WebGL canvas follows the
window. The page block supplies the scrolling content. Fixed bars share
a viewport-sized foreground. The root can find the page inside ordinary
wrappers when it has a direct fixed child. It also accepts a group of
fixed bars inside `display: contents` directly beneath the page block.
Keep each such group separate from the scrolling content.

The [page planner](../registry/liquid-glass/page-order.ts) walks from
each lens to the page block, collecting stacking contexts. These include
positioned elements with a z-index, indexed flex and grid items, fixed
and sticky elements, and isolated or transformed ancestors. At the first
different context, the lower z-index paints first. DOM order breaks ties.
A large child z-index stays inside its ancestor's context.

A fixed `LiquidGlass` goes one pass above the highest earlier surface
that contains it or overlaps its client rectangle. Disjoint siblings can
share a pass. For example, the Depth demo's bar and dock can share the
first pass, the panel selector reads the bar, and the reset button reads
the selector. Each nested surface's own content becomes a native drawable
and blends after its glass, keeping labels sharp and hit targets live.
Composite controls with labels outside the material shell keep their
base plane. This model approximates CSS painting with rectangular bounds.
It does not reproduce arbitrary clipping or 3D transforms.

React context identifies portal surfaces belonging to the same root.
The observer tracks each registered surface up to its fixed mount and
checks direct body reorders for those mounts. A running opacity transition
or animation reserves a pass even on its transparent first frame. The
renderer multiplies the lens strength by the opacity of its portal
ancestors as the panel moves. A hidden panel without an active fade
releases its pass. Each eligible fixed mount sits directly under
`document.body` above the page and any fixed bars.
Without bars, an auto or zero z-index also works if the mount follows
the application in DOM order. Portals use the same
stacking comparison and each selected portal gets a separate pass after
the fixed surfaces. Changing the portal order or count keeps the viewport
canvas mounted. Use a standard `LiquidGlass` div for a panel. For a
third-party div with one content wrapper, mount `GlassShellBackdrop`
alongside that wrapper. Keep custom slots, shadow trees, embedded
canvases, iframes, popovers and videos out of the projected content.

An open native popover with `GlassShellBackdrop`, or a modal dialog
with a direct `LiquidGlass` child, can supply the front surface. Its
browser-managed layer outranks fixed z-indexes. Only one such foreground
is supported at a time. It keeps its own content, focus and hit testing.
Only surfaces registered through the same React tree participate.

In `/auto#portal`, **Open portal** starts viewport discovery on an
otherwise ordinary page. A full-width block at the document origin must
span at least one viewport. The planner can reuse an unpainted page
wrapper with just one child. For a page that paints its own background
or has multiple direct children, the root projects those blocks together.
A separate application or unrelated popup never supplies the backdrop.
An existing independent scene takes precedence to avoid nested canvases.

**Show bars** adds the fixed navigation and dock to the same canvas.
**Hide bars** removes them. With no fixed foreground the lowest selected
panel reads the scrolling page directly in pass zero. The renderer skips
the empty foreground upload and blend. Closing or hiding the last eligible
popup releases the canvas and restores ordinary document flow. The
original nodes, event handlers and window scroll position survive.

Native element uploads are scoped to the nearest canvas. For each lower
portal, the [portal helper](../registry/liquid-glass/portal-ink.ts)
projects the original content through a shadow slot into a panel-sized
2D canvas. For an auto-height panel the canvas stays in the layout and
follows the projected content's height. This keeps a Sonner notification
from collapsing when another toast appears above it.
WebGL blends that canvas over the panel before the next lens
samples it. Once presented, the transparent 2D canvas continues to route
input to the same controls. A front `LiquidGlass` portal or native popover
keeps its foreground in ordinary DOM. A fixed `GlassShellBackdrop` panel
with a single content wrapper keeps its 2D canvas mounted even at the front.
It paints directly at device resolution (up to 2×) without uploading the
controls to WebGL until another lens covers it. The page uses one WebGL
context across all of these passes.

During a drag, a front portal can move in the DOM one frame before the
native canvas paint becomes visible. The renderer coalesces style changes
on the portal into one animation frame and draws the moving lens against
the cached lower passes before composition. Native paint still handles
changes to the backdrop, labels, viewport size and stacking order. Both
callbacks share the same press highlight sample.

Automatic page canvases no longer need `preserveDrawingBuffer` for portals.
When only the front portal translates, a simple full-screen draw reads one
texel per pixel from the existing sharp input. A lone portal reads the
scrolling page directly, accounting for flipped and wrapped native rows.
A stacked portal reads the preceding pass. This restores the old location
without allocating another texture. A single scissored refraction draw
then covers just the current face, shadow and edge padding.

Scrolling skips the portal copy. A resize, new backdrop, changed lower
layer, material update, restack or unavailable copy program also bypasses
the drag optimization. The independent retained paths for bounded stacks
and animated underlays are unchanged.

### Scrolling through multiple layers

During a steady page scroll, the first two passes fill both alternating
targets. Intermediate pass `i` then writes to the target holding pass
`i - 2` from **this same frame**. Outside the combined area of passes
`i - 1` and `i`, the old target already contains the correct pixels.
The scissor includes the faces, shadow tails, native labels and an edge
margin. Unbounded foregrounds require a full write and a full following
pass. The display buffer always receives the entire viewport. No extra
texture, page capture or copy is needed.

For stacks of at least three passes the renderer computes the empty
vertical band for each group independently. The base still samples the
circular page texture. An upper pass with a single lens can use a second
program compiled from the same optical shader with a constant lens count
and a regular framebuffer input. If it fails to link, the general program
continues to draw. The resolution, Gaussian kernel, color separation,
sample count and foreground order stay the same. Geometry or material
changes, reordering, resizing and final shell blur use the full path.

### Viewport budget

Automatic viewport rendering has three limits. The shader accepts eight
lenses per pass. The planner allows up to eight stacked passes. A 32-bit
change mask tracks up to 32 measured lenses across the viewport. The
planner reserves a base pass only when a fixed foreground exists.
It reserves one pass and one slot per portal, starting at the front.
Up to eight portals fit on a plain page, or seven with fixed bars. When
capacity runs short, it admits fixed controls before decorations and
recomputes dependencies in paint order. A button belongs to its nearest
glass surface. A CSS-only predecessor still paints into the base
foreground. Portals beyond the available passes keep their own CSS
paint outside the canvas and cannot be sampled by higher glass.

During overflow the planner excludes fully offscreen candidates. An
IntersectionObserver watches for viewport crossings so a returning panel
can reclaim its slot without sorting the page on each drag update.

For example, on a wide screen in Depth, open **Details** and enable
**Stress test**. The five sample lenses can share a pass with the bar
and dock. Two nested surfaces and three portals each need their own
pass. This layout fits twelve lenses into six refraction passes.
Choose **Overlap** to reverse the local and ancestor z-indices and
stack the five samples across five passes. The page then uses eight
refraction passes. Press **+** once for a sixth sample. With three portals
the page can fit five overlapping sample passes, and one decorative
sample gets an amber CSS outline. Moving a panel entirely offscreen frees
its pass. Filtering and foreground blending add separate draws.

With `quality="auto"`, the [budget controller](../registry/liquid-glass/studio/viewport-budget.ts)
sets a render scale from device pixel ratio, viewport area and planned
passes. Deeper stacks have a smaller pixel allowance. After a successful
draw, a single animation frame callback measures the delay from the start
of drawing until the browser can run another frame. The next input may
arrive much later. Setup, texture reallocations and changes to stacking
order are excluded. The controller lowers the scale only when at least
six of twelve samples take 24 ms or more and their capped window average
also reaches 24 ms. It waits for six smooth windows before increasing
resolution during motion. After 450 ms of inactivity, a single redraw
restores the normal scale if needed.
The manual quality caps bypass this adjustment. The Depth dock reads
`data-glass-planes`, `data-glass-active`, `data-glass-total` and
`data-glass-ratio` on the page block. These describe the plan, measured
active lenses, eligible candidates and current scale. These timings include
browser scheduling and other main thread work. They cannot establish
GPU time or power consumption.

The renderer alternates between two intermediate textures. If only the
front panel changes, it can start from the most recent completed lower
image. A change to the next panel down can reuse the other texture.
Earlier changes require redrawing from the base, as do scrolling, changes
in order and resizes. A scale change reallocates the affected textures.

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

- An explicit `LiquidGlassStage` shares a budget of eight visible rounded
  rectangles across its layers. Place overlapping controls in DOM order
  from back to front. A pressed navigation chip uses one slot.
- To tilt a surface, apply a centered transform such as
  `perspective(2200px) rotateX(-22deg) rotateY(-28deg)` to `LiquidGlass`
  itself. A wrapper may translate it. The renderer reads the surface's
  own matrix and does not reconstruct rotations on ancestors.
- The shader draws one segmented selection. Additional groups and surfaces
  beyond the eight-lens limit keep their CSS material.
- The front lens bends the view of each lens behind it. Foreground text
  and controls stay sharp on their own stage.
- Set `renderer="css"` on a stage to disable WebGL for the group, or on an
  individual surface to exclude just that control.

For a foreground control rendered by an external UI portal, pass its glass
shell to `portalSurface`. An open native top-layer popover can also be passed
to `popover`. The stage measures both in the same draw while the portal
continues to own its DOM and interactions.

### Independent stages

The `layers` list specifies physical ordering from back to front. CSS
z-index alone positions DOM elements. Surfaces in a single stage share
their source and their blur. Use a lower stage when the next surface must
also filter the previous highlights, shadow, color and live controls.

The [compositor](../registry/liquid-glass/studio/glass-layers.ts)
partitions the measured lenses once per scene update, mapping navigation,
selection and pointer indices to their local slots. Each stage computes its
2D Snell-law displacement, RGB dispersion and lighting in one refraction
draw. Its `refDistance` controls the optical travel to the preceding plane.
The result is a screen-space approximation with parallel image planes.
It does not model multiple internal reflections or offscreen geometry.

- Give each stage a unique `id`. An omitted settings object uses the host
  settings. Explicit settings merge with the site defaults. The direct
  children use the host settings on the last stage.
- Put a lower panel with labels in its `foreground`. That original DOM root
  becomes an additional transparent drawable of the same canvas. The GPU
  blends its premultiplied pixels over the completed material before the
  next Gaussian and refraction. Sharp reflection taps see the same combined
  image. The final foreground and native top-layer popup remain live above it.
  The browser updates hit-test geometry in paint order. A changed drawable
  triggers a new measurement even during compositor-driven transforms.
- For decorative geometry, `layer` on a surface or `data-glass-layer` on a
  wrapper assigns the material alone to a named stage. This leaves the DOM
  layout in place. A nested decorative preview inside a viewport can use
  these layers. A nested preview with live lower foregrounds retains CSS
  because its detached source must be inert.
- Two alternating framebuffer textures bound the intermediate image count.
  Native textures start at the top, framebuffer textures at the bottom.
  One UV inversion per boundary keeps the sharp and filtered reads aligned.
  The base Gaussian remains cached. Later filters reuse targets by resolution
  and update the reachable region when the lower image changes. Unchanged
  foreground uploads are cached within an 80 MiB budget, with at least one
  scratch slot for large canvases. Each additional stage costs a draw plus
  its filtering and optional foreground blend. Use ordinary same-stage
  surfaces for controls that share one plane.

The [customizer](../src/playground/customize-showcase.tsx) uses one
`GlassRoot` for the wallpaper preview, fixed navigation, panel and dialogs.
The editor uses `quality="high"` to keep the blur calibration stable
at the device pixel ratio, capped at 2×, as menus open. The exported
example uses automatic quality for its bounded preview. **Fallback only**
sets `quality="css"` in the editor and in the exported JSX.

The [Dial Kit adapter](../src/playground/dialkit-panel.tsx) renders
`DialRoot` inline in a draggable body portal. Only the settings scroll.
A separate header row keeps the title legible while WebGL samples the
controls behind an open menu. The stationary wrapper owns the glass.
Opening or closing a menu changes which layer presents the controls.
The slot, focus, scroll position and panel canvas stay in place.
The library's native menus and color canvas stay outside the panel drawable.
Image and color pickers wait for their vertical anchor before appearing.
Switching renderers preserves the controls, preview, image and drag offsets.

### Scrolling backdrops

For a fixed navigation bar, set `viewport` on the stage and pass the
original scrolling content as its backdrop. The backdrop sets the document
height. A sticky canvas moves its sampling window and hit targets together.
Position the foreground bar with CSS.

The [texture window](../registry/liquid-glass/studio/texture-window.ts)
keeps overlapping rows in the same GPU texture as you scroll. Within the
cache, a scroll changes only the sampling coordinates. At the boundary,
the renderer uploads the newly exposed strips and wraps at the end of the
texture. When scrolling back up, a nearby section boundary can split
prefetch across two frames so the hero and grid need separate uploads.
Samples align to backing pixels to keep text sharp.

For a page with independently updating sections, place
`data-glass-regions=""` on the sole backdrop root. Its direct children
must form a stable vertical stack of full-width opaque sections with no
gaps, overlap or outer margins. Keep the root free of padding. Each section
can change height and content independently. A change to one section
refreshes only its cached rows. The renderer can cache up to 3.5 viewports,
subject to an 80 MiB page texture budget and the device's texture size
limit. Gaussian blur reads a smaller window of this cache. Its targets and
pages without sections use the viewport plus at most 384 CSS pixels of
vertical padding. When all viewport lenses are near the top, a scissor
rectangle limits the blur passes to reachable rows. The maximum dispersed
ray includes the tangential spread factor `hypot(1, refSplay / 100)`.
The window also accounts for scroll slack and kernel support. The
full sharp texture stays available for reflections and page content.

The [homepage](../src/landing/index.tsx) uses a single `GlassRoot`. The
fixed navigation and scrolling `main` are siblings. The root recognizes
an unpadded, full-width `main` at the document origin when its children
form a contiguous vertical stack and at least one section has an inert
artwork frame as a direct child. Leave the sections free of slot
assignments and put padding inside them. The page needs no rendering
attributes. The [installation page](../src/landing/installation.tsx)
uses the same layout with its artwork nested inside the component preview.
It opts in with `data-glass-regions="native"` on `main`.

The hero links use the Registry's `Button asChild` and the compact menu
uses `IconButton`. `ControlSurface` places a decorative lens inside each
native control. The control owns pointer events, focus and accessible
content. Both CSS and WebGL pointer lights follow the control. A moving
slider thumb updates the lens when Radix repositions its parent.

While the Slider thumb is lifted, the renderer measures the actual track
and fill capsules alongside the lens. The same fragment shader samples
their colors along the thumb's refracted ray, shortening its travel toward
the centre to keep the rail at its normal thickness there. After a successful
draw, a mask hides just the segment of the DOM rail under the lens.
Release, context loss and teardown restore the full track. CSS rendering
and custom paints such as gradients keep the full DOM rail throughout.

The Slider motion follows Apple's [control demonstration](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass#Controls)
and [WWDC25 UIKit session at 18:07](https://developer.apple.com/videos/play/wwdc2025/284/?time=1087).
Measure press and release at approximately 33 ms intervals. Compare the
square root of thumb width times height to separate the lift from the
stretch along the drag axis. A damped spring drives the two inverse scales
while Radix owns the position. A single fill follows the full percentage
of the rail, and a range connects the two thumb centres. In the light
example, the blue line near the rim reaches about 2.4 times its normal
thickness. Measure the connected blue span to exclude detached highlights.

The Switch follows the [held switch and reversal at 17:43 in the same session](https://developer.apple.com/videos/play/wwdc2025/284/?time=1063).
The 54 × 24 track stays in place as the 30 × 20 thumb lifts to about
46.5 × 31 CSS pixels. Crossing the midpoint previews the other color
and starts a short directional stretch. Only release commits a drag.
The single track uses the same rail uniforms with an empty fill box.
Its broad face contracts inside the lens and curves up at the rim. The
DOM mask follows both rounded ends, including during release. The CSS
fallback always paints the whole track.

The segmented control follows Apple's [For You / Library clip](https://developer.apple.com/tutorials/videos/com.apple.TechnologyOverviews/adoption-guide-segmented-control.mp4)
in [Adopting Liquid Glass](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass#Controls).
At 30 fps, compare frames 7–44, 54–95 and 600–624 (zero-based). Measure
height relative to the resting chip and centre travel relative to the
distance between stops. The video has unequal segment widths and no
touch markers. Use the last sequence as a quick transition reference.
The two drag sequences inform the lift, the horizontal stretch and the
small compression on landing. The foreground uses the same geometry to
scale each text label and move the selected color across its letters.
This preserves one copy of the label and requires no extra texture.

With a single fixed bar in one pass, the browser owns document scrolling.
Each section keeps its original elements in a live HTML-in-Canvas slot
at device resolution. A passive scroll listener schedules one animation
frame to sample the painted sections at the latest window offset. After
the bar draws, the renderer translates the sticky group of slots by that
same offset. A wrapper reserves their measured height in document flow.
This keeps the compositor from scrolling the sections ahead of the glass
and avoids waiting for a fresh native paint on each scroll. If the main
thread stalls, the sections and their refraction wait together. Teardown
removes both wrappers and restores the ordinary slots.

Direct navigation uses a sticky, viewport-sized containing block. It holds
both the navigation and the native strip on short pages. With a bounded
viewport texture, it holds only the navigation. The full-page canvas stays
sticky in its own frame so it can reserve the original document height.
The navigation wrapper's negative margin preserves the page origin. During
elastic overscroll, the browser can move the section slots while reporting
zero for both the scroll offset and client rectangles. The sticky wrapper
follows that same motion, including the controls and their text. Only
in-document offsets move the content inside the slots. Keep native bounce
enabled and check a high-contrast horizontal edge across a lens at the top
of the page, both at rest and while pulling past the boundary.

On a page with a fixed bar and glass dialogs, add `data-glass-portals`
to the same element as `data-glass-regions`. This reserves a stable foreground
for the bar so its labels stay painted from the first frame of a dialog.
Keep the dimming overlay in that fixed foreground above the controls and
mount the dialog itself in a body portal. The next pass reads the complete
page, bar and overlay before applying blur and reflections.

A native strip expands to viewport size while a portal is active, then
returns to the bar bounds. Its section slots and WebGL context stay mounted.
The CSS dimensions change with the finished draw so the compositor never
stretches the previous strip to fill the screen.

The section canvases retain their backing sizes throughout a scroll.
This avoids a blank frame while a newly attached canvas waits for its
first paint. The tradeoff is memory for all sections, including those
outside the viewport.
For RGBA, allow roughly four bytes per CSS pixel times the square of the
device pixel ratio, in addition to the optical textures. If the estimated
section storage exceeds 128 MiB during layout discovery, the root chooses
the bounded texture window described above.

The native strip can split out a first section's inert artwork and put
the remaining children in a device-resolution canvas. This requires an
unpadded block without borders. For a grid, flex or padded section, the
planner keeps the original layout intact in the bounded viewport renderer.
Otherwise the canvas would replace the original grid or flex items, and
each resize could add the section padding to its measured height again.

The fixed bar uses a transparent WebGL surface covering its lenses and
sampling margin. The bar and local previews have independent optical
budgets. An animated first section can supply its own WebGL output
separately from stationary text and controls. Opening the mobile menu
in a React portal on `document.body` switches to the layered viewport so
the menu can sample the bar too. Closing it restores the section slots.
When available, the renderer uses `WEBGL_lose_context` on teardown to
release its own context immediately. A preview sharing the viewport
context leaves that context under the viewport's control.

For both inferred and explicitly marked pages, the root looks for decorative
artwork behind a group of controls. Put an absolutely positioned
`inert` frame with `inset: 0` in a positioned container. Give it one
`aria-hidden="true"` div that fills the frame and contains only static
artwork. Style that div independently of its ancestors. It moves into a
sibling source canvas for native rasterization and returns to the frame
on teardown. Keep the frame and its child mounted together. The original
buttons, text and links stay in place. The renderer infers the order of
the glass faces from stacking contexts and overlap. Text stays above
the faces in these decorative previews. Wrap the controls in
`GlassMaterial settings={…}` for a shared optical preset per preview
or per portal panel. This provider adds no element or canvas.

For explicit scenes, a stage with static artwork can opt into
`decorativeBackdrop`. This makes its backdrop inert. Keep links, buttons
and other interactive content in the foreground. The renderer moves the
artwork to a separate source canvas beside the viewport canvas to avoid
nesting native drawables in Chromium. The inner stage's WebGL output stays
in place. Nested stages with interactive backdrops keep their CSS material.

When two groups of controls need independent optics over the same artwork,
use `wrapBackdrop` on a decorative stage inside the viewport. Pass its layer
once as the backdrop of a second decorative stage. The first stage renders
against the original artwork and the second samples that result. Keep both
sets of controls in their respective foregrounds and keep the wrapper mounted
when settings change. The shared-context `layers` API above is preferable
for an ordered stack of panes at the same resolution.

A nested decorative preview can start up to 1.5 viewport heights ahead.
The renderer starts one such context per frame and polls for parallel
shader completion when available. A viewport with an animated underlay
can fill its offscreen cache one section at a time after the scene settles.
Scroll or a longer sampling range releases any rows needed for that frame.

In the composited viewport, when a decorative frame fills the first section,
`GlassRoot` shares the viewport context with that preview. In explicit stage layouts,
put `data-glass-underlay=""` on the first section only when a single
`decorativeBackdrop` stage fills it edge to edge. The artwork must be opaque
and the section background transparent. Keep text and controls above the artwork
and avoid CSS blending or backdrop filters that depend on the artwork.

In this mode both stages use the viewport's WebGL context. The decorative
stage writes to a retained texture at its own pixel ratio. The viewport
composites the original foreground over that texture when sampling the page,
including on the first Gaussian pass. Moving a pane redraws its old and new
bounds, shadows and any panes in front that could refract it. Rows above
the change stay blurred until scrolling or a longer ray needs more rows.
Losing the shared context restores both original backdrops and CSS paints.

The viewport with this animated underlay retains its drawing buffer.
For an underlay-only update, the parent maps the changed rectangle through
the two backing resolutions and includes a margin for bilinear sampling.
It also redraws all viewport lenses since they can see the change through
reflections or refraction. Scrolling, resizing, changed lens geometry and
unbounded page uploads still redraw the full viewport.

Standalone stacks with live lower foregrounds also retain their drawing
buffer. When each intermediate pass has its own texture, unchanged lower
passes can be skipped. Moving lenses include their old and new shadows.
Pointer light covers its old and new footprints. Each higher pass expands
that area for lenses that can sample the change through blur, refraction
or reflection. A vacant final pass can be omitted. Deeper stacks that
overwrite intermediate textures, material changes and final shell blur
use full redraws.

For a transparent foreground or the first section above a shared underlay,
an optional single descendant with `data-glass-ink="32"` bounds all visible
DOM paint after WebGL takes over. The number adds padding in CSS pixels on
all sides for overflow, focus rings and transforms. The renderer updates
the union of the previous and current rectangles. Omit the marker if other
content paints outside it. Unmarked drawables use full uploads.

The first region can retain the final image even with a deeper stack.
For a control in the base pass, the renderer bounds the previous and new
faces, shadow support, both pointer masks and rays arriving from other
base faces. When that patch is clear of all upper paint, an exact WebGL
blit keeps the other intermediate and the display in sync. A separate
test includes refraction, dispersion, blur and exterior reflections.
Lenses that cannot see the patch keep their previous result. If a lens
can see the patch, rendering resumes at the earliest affected pass with
a surviving input, or rebuilds the stack when that input was overwritten.

When controls and decorative panes move together, only the first draw
covers both areas. Higher passes stay within the affected stack. For a
stationary final lens with the same input texture, crop and radius, the
native-resolution Gaussian updates only the changed strip and kernel
margin. Coarser grids share scratch storage and rebuild the crop.
A new backdrop, resize, material change or new partition invalidates the
shortcut. This path adds no textures and leaves the optical shader, backing
resolution and pointer animation unchanged.

The homepage's five decorative panes send their vertical offsets directly
to the renderer while lit. Each update uses the original measured top and
the new offset, leaving the DOM and all material uniforms alone. Changes to
layout or style still trigger a full measurement. When a pane returns to
CSS it resumes at its current offset. The CSS path sets `translate`
directly on the shell to avoid invalidating inherited styles throughout
the SVG paint tree. The idle wave advances one fixed step at 30 Hz and
never catches up after a stall. A 5 px amplitude over
5.6 seconds limits a step to 0.187 CSS px. Pointer response and drag feedback
continue at display cadence.

## One WebGL draw for all active lenses in each stage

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

When the entire stage contains just one refractive lens, the shader can skip
the stack and use the same intersection, transmission and lighting directly.
It makes this decision for the whole stage because even a pixel that initially
hits one surface can bend into another.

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

Every measured face limits its bevel before the nearest edge normal changes.
The maximum depth on a 44px pill is 22px. A smooth distance limit keeps the
entire RGB ray inside the same region of the face, using the rounded
rectangle's medial axis in local coordinates. Tilted panes convert the
limit through their inverse projection. This keeps refraction continuous
at the centre and along diagonals, even at high distance, thickness and
dispersion settings.

All presets default to 36% splay. Set `settings={{ refSplay: 0 }}` on
`GlassRoot` or `LiquidGlassStage` to disable it. The shader projects the local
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
Positive values run an optional [WebGL post-process](../registry/liquid-glass/studio/shell-blur.ts)
on the finished frame. It converts the CSS-pixel sigma to a backing-pixel
kernel, then mixes the result only inside the projected lens outlines.
The pressed chip adds no blur outside the bar. Intersecting lenses in a single stage share
one final blur. Independent stages apply their own final blur before foreground composition. The Gaussian and mask can differ along the rim from a
browser's CSS filter. At zero no post-process resources are allocated.

### Lighting and press feedback

The shader adjusts saturation, applies the theme paints and adds tint,
Fresnel light, glare and environmental reflections. It compares nearby
light with the untinted scene in linear RGB. A uniform background contributes
no extra reflection. By default the outer 2 CSS px reflect colors from up
to 160 CSS px away, bounded by the stage.

[Pointer lighting](../registry/liquid-glass/studio/pointer-light.ts) uses
screen distance from the contact point. A primary press reaches full
intensity in 80 ms and spreads over 160 ms. Release fades over 180 ms.
Reduced motion skips expansion. The light follows the same antialiased
outline as the glass, all the way to the rim. A pressed chip and its
parent share one light, including where the chip overhangs the parent.
Use `pointerHighlight={false}` to disable it on a surface.

The shader increases glare chroma along the existing Lab a/b direction,
equivalent to increasing LCh chroma at fixed hue. White Fresnel light is
already at the lightness ceiling. Only custom tints or negative boosts need
the full colour conversion there.

## CSS material and fallback

The [capability check](../registry/liquid-glass/browser-support.ts) runs
after hydration. A supported stage loads the WebGL renderer as it approaches
the viewport. Safari, Firefox and browsers missing the required drawing
APIs keep the original backdrop and CSS paint.

Only successfully drawn shells receive `data-glass-optics="lit"`. The
renderer immediately disables the shell's backdrop filter and CSS paint.
React unmounts the SVG masks, edge lights, pointer overlay and their
observers and handlers. The navigation keeps its selection geometry for
the shader. Its transparent pressed chip can stay idle without a lens slot
or CSS paint. The capsule's outer wrapper still uses CSS for its press shadow.
Controls outside the lens budget and explicitly CSS controls keep their own
paint. If a shader fails, the first paint times out or the context is lost,
the renderer restores the original backdrop and CSS material.
Inspect `data-glass-renderer` on the stage or use `onRendererChange` in a
client component to distinguish `css` and `webgl`.

In CSS mode the shell applies one backdrop filter. The
[presets](../registry/liquid-glass/materials/materials.json) use 3 CSS px of
blur for navigation, controls and panels, 6 px for the five physical
presets and 0 px for a pressed selection. Saturation starts at 2.
Setting `backdrop={false}` removes that sampler. Keep the filter directly
on a transformed shell. A nested filter can report the expected blur
while leaving the background sharp.

The [CSS paint](../registry/liquid-glass/paint/glass-paint.tsx) applies
a base, luminosity, inner shade, two soft directional lights and a thin rim.
Inline SVG paths paint the edge highlights and inner shade. Six matching
ribbons mask the fills under the bright arcs, letting through more of the
background color. Resizing updates these paths in place. Keep the paint
wrappers free of isolation so that color dodge and burn see the sampled
colors. CSS softens the backdrop and leaves straight lines straight.

Stage controls inherit the settings of their named layer, or the stage
settings when the layer has no overrides. A nested stage starts a new
scope. The supplying stage leaves its backdrop content alone. Transformed
controls sample the backdrop on their outer shell. Without a configured
blur radius they keep the material preset.

Customize uses `<GlassMaterial settings={settings} blendWithBackdrop>`.
The exported example uses `fallbackSettings={settings}` for a free-standing lens with cubic corners and an exterior SVG shadow. A configured
blur radius converts to CSS pixels by dividing by three times the renderer
pixel ratio. An explicit fallback blur overrides that conversion. Tint, saturation,
edge lights and shade follow the same controls. Offset SVG strokes approximate
the shader's exponential shadow around the measured contour. Keep the
shadow in the backdrop's blending group so color burn can sample it.
CSS omits ray displacement and environment reflections. Dial Kit disables
unsupported controls while preserving their values for WebGL.

### CSS blending

Use `<GlassMaterial blendWithBackdrop>` around a region whose glass shares
a blending group with the artwork. Both `LiquidGlass` and `GlassShellBackdrop`
then sample through the lens and apply the masked luminosity fill directly.
This only changes CSS paint. The region inherits the existing optical settings.
React portals also inherit the choice. For an isolated popup, start a nested
`<GlassMaterial blendWithBackdrop={false}>` to restore shell sampling and
approximate dark neutral fills.

In Customize, the navigation and Dial Kit panel switch to absolute positioning
on the locked page in CSS mode. Paint them after the artwork without a fixed
or transformed ancestor, isolation or a numeric z-index. Drag the panel with
margins so the fill keeps blending with the wallpaper.

The [Adoption controls](../src/adoption/adoption.css) use the same principle.
Radix positions the horizontal slider thumb at its center. A negative half-width
margin replaces its centering transform to keep the lens in the artwork's
blending group. The switch thumb moves with `left`. Paint the rails outside
the thumbs so the foreground leaves the WebGL lenses visible. Sonner animates
its own fixed portal, so the toast uses the isolated shell profile.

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

The local Vite dev server also exposes the renderer source to these
Playwright CLI probes. Use a dedicated tab with native drawable support.

```sh
playwright-cli -s=glass open http://localhost:5173/customize --config=scripts/glass-chrome.json
playwright-cli -s=glass run-code --filename=scripts/check-dialkit.js
playwright-cli -s=glass run-code --filename=scripts/check-dialkit-frames.js
playwright-cli -s=glass run-code --filename=scripts/check-fallback.js
playwright-cli -s=glass run-code --filename=scripts/check-glass-layers.js
playwright-cli -s=glass run-code --filename=scripts/check-pointer-light.js
playwright-cli -s=glass run-code --filename=scripts/measure-pointer.js
playwright-cli -s=glass run-code --filename=scripts/check-glass-home.js
playwright-cli -s=glass run-code --filename=scripts/check-glass-controls.js
playwright-cli -s=glass run-code --filename=scripts/check-glass-segmented.js
playwright-cli -s=glass run-code --filename=scripts/check-adoption.js
playwright-cli -s=glass run-code --filename=scripts/check-glass-scroll.js
playwright-cli -s=glass run-code --filename=scripts/check-glass-root.js
playwright-cli -s=glass run-code --filename=scripts/check-glass-flow.js
playwright-cli -s=glass run-code --filename=scripts/check-glass-page.js
playwright-cli -s=glass run-code --filename=scripts/check-glass-portal.js
playwright-cli -s=glass run-code --filename=scripts/check-glass-depth.js
playwright-cli -s=glass run-code --filename=scripts/check-glass-drag.js
playwright-cli -s=glass run-code --filename=scripts/measure-glass-depth.js
playwright-cli -s=glass run-code --filename=scripts/measure-glass-dirty.js
playwright-cli -s=glass close
```

The controls probe exercises the Registry Switch and Slider in CSS and WebGL.
It checks the Switch's lifted size and how the green track narrows inside the lens.
It checks drag previews, cancellation, keyboard input, RTL, form reset,
vertical and range sliders, resize, elastic limits and reduced motion.
It samples the blue fill against achromatic stripes to verify that the
rim bends and the centre stays narrow. It also checks that
losing the WebGL context during a press restores the entire rail.

The segmented probe checks both renderers for chip size, label scaling
at the midpoint, reversal, touch cancellation, drag after resize, a parent
rejecting a selection, disabled items and reduced motion.

The adoption probe compares the bounds of shadcn/ui thumbs and the selected
tab with their lenses in both renderers. It checks keyboard input, the
first visible frame of a Sonner toast, hover expansion, individual
dismissal, renderer changes during a stack, focus restoration,
mobile dragging and automatic CSS fallback.

The root probe compares pixel changes inside each lens as the title moves
through both planes. It then exercises CSS, resize, drag, dynamic removal
and forced context loss. The flow probe verifies viewport sizing, sticky
positions, dynamic document height, clicks, focus, text selection,
switching CSS and restoring content on context loss. The page probe
compares a line behind the nested lens and text behind the portal.
It checks the same canvas across popup changes, keyboard focus, scrolling,
dragging after a resize and CSS recovery.

Use `check-glass-home.js` for the desktop and mobile hero, all twelve live
installation previews, navigation and menu focus, drag after resize,
context loss and initial CSS fallback.

Use `check-glass-scroll.js` to check visual continuity separately from
frame timing. In a local test tab it adds a green stripe to the live
foreground of each section and samples every other compositor frame
during slow and fast scrolls in both directions. It allows three sampled
rows of antialiasing at a section boundary. It also checks that the
browser keeps the same foreground canvases and backing sizes throughout.
On desktop, diagonal red and blue stripes cross the navigation bar.
The probe compares their positions through the flat centre of the glass
and on the page in the same compositor frame, allowing one CSS pixel of
error. A settled screenshot would miss a lag that disappears at rest.

Use `check-glass-portal.js` to compare the same 4px line in an article
before and after moving the only lens over it. The probe toggles the
bars and checks canvas reuse, focus and scroll. It also checks teardown
on dismissal, visibility changes, stacking changes and context loss.

Use `check-glass-depth.js` for the nested controls and overlapping portals
on `/auto#depth`. In the demo, use **Stress test** to compare the dock's
active and total counts with five additional lenses. Change portal order
while watching a lower panel's text through the foreground glass.
Check that each panel still takes clicks. In a separate tab,
`check-glass-drag.js` compares a marker in the live panel with one drawn
using its shader coordinates. It samples composited strips while dragging
in both directions and checks alignment within one CSS pixel.

`measure-glass-depth.js` compares Auto and High with three panels and
the extra lenses at the same viewport size and device pixel ratio. It
moves the front panel, scrolls the document and checks idle drawing.
Compare the render scale range, upload count, draw calls and submitted
pixel area per update. The p50 and p95 intervals describe animation frame
callback cadence. They do not measure frames presented on screen.
The final check spaces input every two and four frames, then introduces
a bounded 28 ms submission delay in the isolated test tab. Only the
delayed draws should lower Auto resolution. The scale should recover
after the gesture settles.

`measure-glass-dirty.js` compares full-frame drawing (A) with the default
renderer (B) on the local Vite demo. Launch on `/auto?order=ARBBRA` to
include the previous retained-buffer implementation (R). Rotate the order
with `RBAABR` and `BARRAB`. Run separately from other GPU workloads in
Chrome with WebGL timer queries enabled. The probe checks viewport pixels
during motion, after jumps, while dragging across the texture wrap and
after reversing a scroll. A steady drag in B requires one background copy
and one clipped refraction pass without new uploads. A scroll uses no
copy and clips only eligible intermediate passes. The probe also checks
both themes after a resize. GPU timings include any copies and exclude
browser composition. The refraction area counts only pixels covered by
the optical draw.

For the multi-layer scroll comparison, open the local Vite demo on
`/auto?scroll=layers&order=ABBA` and run the same probe. Repeat with
`order=BAAB`. A disables the scroll optimizations, B uses the renderer
as shipped. Both use High quality at 1280 × 800 and DPR 2. The 5-, 6-
and 8-pass scenes include nested controls, three-panel stress and
overlapping samples. The probe checks full-frame pixels during motion,
at texture wraps and after reversing direction. It times individual
scroll updates and separately replays batches of ten renders against a
settled cache to isolate throughput. Replay time excludes actual scrolling
and uploads. Add `&trace=1` for a separate Chrome compositor run with real
pointer and wheel input, without GPU queries or pixel reads. It scrolls
1800 CSS pixels down and 1200 back, tracking renderer updates separately. Use complete,
partial and dropped presentation counts to assess frame delivery.

The Dial Kit probe checks the fixed panel header, native menu and dialog
refraction, wallpaper placement, both drag handles after a resize and
the mobile layout. `check-dialkit-frames.js` compares the title and a slider
in compositor frames while the preset and version menus open and close.
This catches missing or doubled text even when layout stays fixed.
The fallback probe reads the first frame, checks
that the original DOM survives renderer changes and tests both downloads.
The glass layers probe compares all four edges of a live striped foreground
in both themes, checks the flat centre and forces context loss on that
synthetic scene. The pointer light probe checks hover and press brightness
just inside and outside the glass, behind an overlapping lens and on a
raised chip. `measure-pointer.js` measures idle, hover entry, stationary
hover, pointer motion and press on Customize and the homepage. Compare runs at the same viewport
and device pixel ratio. `drawMP` sums submitted draw rectangles in megapixels
after scissoring, including intermediate passes. `uploadMP` counts drawable
and canvas uploads in megapixels. Neither metric measures power consumption.

## Measuring the homepage

Use a production preview and a dedicated Chrome session with GPU acceleration
and native drawable support. Keep the tab visible. Start the preview with
`pnpm build && pnpm exec vite preview --host 127.0.0.1 --port 4173 --strictPort`.
In a second terminal, run the following from the project root with Playwright CLI.

```sh
playwright-cli -s=glass open http://127.0.0.1:4173/ --config=scripts/glass-chrome.json
playwright-cli -s=glass run-code --filename=scripts/measure-glass.js
playwright-cli -s=glass run-code --filename=scripts/measure-scroll.js
playwright-cli -s=glass close
```

The [probe](../scripts/measure-glass.js) measures one 5.6 s wave, a simulated
hover sweep and one second of settled reduced motion. At 1440 × 900 and
2× DPR, expect about 168 geometry updates per wave, a maximum idle step
below 0.19 CSS px, zero backdrop uploads at rest and zero draws during
settled reduced motion. The probe observes the five optical passes on
the local hero canvas. Additional draws prepare their Gaussian inputs.
The seven active hero shells should have zero CSS paint layers and zero
backdrop filters. `viewportRedrawPercent` reports the average area submitted
to the final hero draw as a percentage of its full backing resolution.

The probe counts WebGL submissions and reports Chrome main-thread time.
For displayed frames use compositor traces. For power, run separately without
instrumentation, alternate builds under the same load, and record the static
baseline. Keep system power separate from CPU and GPU counters. A desktop
Chrome WebGL measurement does not exercise the CSS path used on iOS.

For the two elastic hero links, open the production preview at
`/robots.txt` in a dedicated session so the launcher runs no animation.
Run `playwright-cli -s=glass run-code --filename=scripts/measure-glass-interactions.js`.
The [interaction probe](../scripts/measure-glass-interactions.js) leaves
the wave on and records wall-clock windows for settled hover, 300 mouse
moves over the control and the same path while pressed. It checks backing
sizes and the final stretch and release. Add `?button=2` to the launcher
URL for Customize. Alternate builds and align a separate energy counter
with each window. GPU energy divided by the sampled duration gives average
GPU power across the device. Run again with `?work=1` to count WebGL
draws and scissored pixels, including a separate count for framebuffer
copies. Keep instrumented runs out of the power comparison.

The [scroll probe](../scripts/measure-scroll.js) traces a mouse scroll
down, up and down at 1,200 CSS pixels per second, then up and down at 7,200
in a fresh tab. It reports Chrome compositor states for each leg. Compare
partial and dropped frames separately. Idle frames require no update.
The probe also checks that all six material previews loaded as static images.

## Homepage material previews

All six material cards use [offline artwork](../scripts/material-previews/render.tsx)
with HTML captions. The pointer illustration freezes a soft light at the tip
of a simulated cursor. Cards scale the artwork uniformly, using a wider crop
for screens up to 580 CSS pixels wide. The switchable installation demo
and the customizer still render live glass.

To refresh the artwork, start the Vite development server with `pnpm dev`.
Run these commands from the checkout using Chrome with drawable support,
Playwright CLI and `cwebp`. Keep the viewport at DPR 2. The export checks
for a successful WebGL draw in an isolated scene before saving each image.

```sh
mkdir -p output/playwright
playwright-cli -s=art open http://localhost:5173/scripts/material-previews/ --config=scripts/glass-chrome.json
playwright-cli -s=art run-code --filename=scripts/material-previews/export.js
playwright-cli -s=art close
for scene in pointer dispersion reflections refraction splay blur; do
  for suffix in '' -wide; do
    cwebp -quiet -q 96 -sharp_yuv -m 6 "output/playwright/$scene$suffix.png" -o "public/images/materials/$scene$suffix.webp"
  done
done
```

## Corner profiles

The site uses cubic superellipse corners for rectangular panels in supporting
browsers. CSS uses `corner-shape: superellipse(1.5849625)` since the exponent
is 2 raised to the CSS parameter. The opt-in `--glass-corner-power: 3` on
the measured shell encodes the clamped radius as a negative value for WebGL.
Refraction, contact, shadows and final blur share the same contour. The
gradient of the cubic supplies the corner normal. The SVG edges and shadow
follow the same profile in fallback mode. Browsers without corner-shape
support use circular arcs, as do circular and capsule controls.
