# Parallax Glass

Liquid Glass surfaces and controls for React. Try the experimental
[`GlassRoot`](#automatic-glass) once around an app or wrap one scene in
[`GlassStack`](#single-scene-stack). Use
[`LiquidGlassStage`](#a-refractive-stage) for explicit layers or scrolling.
Controls keep their CSS blur, tint and directional highlights when WebGL
or native drawing is unavailable.

[Live demo](https://parallax-glass.vercel.app/) ·
[Material customizer](https://parallax-glass.vercel.app/customize) ·
[Installation](https://parallax-glass.vercel.app/installation) ·
[Guides](https://parallax-glass.vercel.app/guides) ·
[Browser support](https://parallax-glass.vercel.app/browser-support)

## Install

Run either command at the root of a shadcn project.

```bash
pnpm dlx shadcn@latest add https://parallax-glass.vercel.app/r/liquid-glass.json
```

```bash
npx shadcn@latest add https://parallax-glass.vercel.app/r/liquid-glass.json
```

The [shadcn Registry](https://ui.shadcn.com/docs/registry) copies the
TypeScript, CSS, material presets and shaders into `components/liquid-glass/`.
You can edit them directly. The core item requires neither Motion nor a
private runtime package. Adjust the example imports to match your aliases.

## Trying shadcn/ui components

Run `pnpm dev` and open [Adoption](http://localhost:5173/adoption).
The [live example](src/adoption/adoption-page.tsx) uses one `GlassRoot`.
The Slider and Switch accept a decorative `ControlSurface` inside their
Radix thumbs. Only the selected Tabs trigger mounts a surface. Radix
keeps control of focus, pointer input and keyboard navigation.
The button, input, checkbox and card use `LiquidGlass` around their content.

The badge counts the eight in-page surfaces that WebGL can render.
Try the striped backdrop, switch between **Dark** and **Light**, and turn
on **Fallback Only** to compare the same controls in CSS. Use the slider
to zoom and **Mirror backdrop** to move the switch in either renderer.
Click **Show toast** repeatedly to stack Sonner notifications. Hover to
expand the latest three and dismiss any one of them. Each notification
shows its own renderer and updates as you change the theme or material.
The settings button on the card changes the glass preset.
**View code** shows a copyable button example for the selected settings.

## Automatic glass

Run `pnpm dev` and open `/auto`. Under **Title depth**, switch between
**Behind**, **Between** and **In front**. Each button reorders the same
live heading in the DOM. The left lens is behind the title by default.
The right one refracts it. **View code** provides the local shadcn command
and a minimal example for the selected material and quality.

```tsx
import { GlassRoot } from "@/components/liquid-glass/glass-root"

export function Root() {
  return (
    <GlassRoot>
      <App />
    </GlassRoot>
  )
}
```

Open `/auto#scroll` for the **Scroll** demo. Scroll the journal, expand
a note, change text size, and add entries. Compare the viewport height
with the full document height in the inspector. Both sticky bars share
one canvas sized to the scrollport. **View code** includes a working
example with ordinary React children.

Open `/auto#page` to scroll the whole document behind fixed navigation.
The glass button inside the bar refracts the bar's contents. Open the
popup and drag it across the navigation to see the popup refract both
layers. One `GlassRoot` handles the page and the React portal. No child
has a reserved background position.

Open `/auto#portal` for a plain page with no fixed bars or inline glass.
Choose **Open portal** and drag the panel across the title. **Show bars**
and **Hide bars** switch between one and three refraction passes while
the panel stays open. Close the last panel with the bars hidden to
return to the original page with no canvas.

Open `/auto#depth` for three nested glass surfaces in the navigation bar
and two overlapping React portals. Drag **Stack** across the title in
**Artwork**, then click the lower panel to bring it forward. Open
**Details** for a third portal. You can also focus a panel's grip and
move it with the arrow keys. Turn on **Stripes** to inspect the edges
and **Stress test** to add five lenses. The dock reports planned layers,
active WebGL lenses out of eligible surfaces, and the render scale.

`GlassRoot` is experimental. The root discovers these layouts.

- **Overlays** use a positioned container with `overflow: hidden` or
  `clip`. The artwork can come last when it has a lower z-index.
  Equal positioned siblings use DOM order. Each glass-bearing branch
  opens a plane. Its nested controls share that plane.
- **Auto-height cards** use an unpadded block container with the same
  clipping and positioning. Plain block content sets the height. Put
  glass in absolute overlays. Normal static text paints behind those
  overlays, including when it comes later in JSX. Put grid or flex
  layouts inside the content block.
- **Vertical scroll containers** use an unpadded block with
  `overflow-y: auto` or `scroll`. Put sticky glass in the first header
  or last footer with positive z-index and zero vertical margins.
  Place padding inside the articles. The browser keeps the original
  scroll position and hit targets. The GPU samples a window of the
  document with cached rows above and below it.
- **Page navigation** uses an unpadded full-width block at the document
  origin, at least one viewport tall. Keep scrolling content and fixed
  glass bars as siblings. Give each bar a positive z-index. Keep the page
  and its ancestors free of transforms, filters, containment and vertical
  scroll containers. Inside the bars, ordinary wrappers can separate
  nested `LiquidGlass` surfaces. Overlapping surfaces and children read
  the glass below them. Disjoint surfaces can share a pass.
- **Decorative previews** on the [homepage](src/landing/index.tsx) share
  a single `GlassRoot` with the fixed navigation. The root recognizes the
  full-width sections in `main` and their inert artwork frames. Each
  section keeps its live text and controls at device resolution as it
  scrolls past the bar. The bar samples only a narrow strip. Use
  `GlassMaterial` to share settings within a preview or portal panel.
  For native CSS luminosity, use `<GlassMaterial blendWithBackdrop>` when
  the glass and artwork [share a blending group](docs/glass-refraction.md#css-blending).
  See the [layout and memory considerations](docs/glass-refraction.md#scrolling-backdrops).
- **Page popups** use `createPortal(…, document.body)` from the same React
  tree. A plain full-width page at the document origin, at least one
  viewport tall, can be the only child of `GlassRoot`. Give each popup
  a fixed mount above the page and any fixed bars. Put a standard
  `LiquidGlass` div inside it, with the controls inside the glass.
  The popups follow z-index and then DOM order. Raising one changes
  which text the other panels refract. An existing independently rendered
  card or scroll container keeps its own canvas and the popup keeps CSS.

In Depth, choose **Overlap** after enabling the stress test to stack the
five lenses. Their local z-indices run opposite to their parent order.
With all three panels open, press **+** once for a sixth sample. At the
eight-pass limit the dock shows 12 WebGL and 1 CSS. The amber outline
marks the decorative sample that kept CSS. Press **−** to free that slot.

The viewport uses one WebGL canvas. Independent previews can each use a
local WebGL canvas. Each portal below another active portal also uses a
small panel-sized 2D canvas for its live content. Fixed third-party panels
such as Dial Kit keep this canvas between menu openings to avoid moving
their live controls during the transition.
The automatic viewport can measure up to 32 lenses across up to eight
refraction passes, with eight shader slots per pass. The frontmost visible
portals get first priority, then fixed controls, then decorations. Excess
lenses keep CSS paint. The default `quality="auto"` adjusts the render
scale to viewport size, layer count and sustained frame delays. Slow
input alone keeps the normal resolution.
Choose `high`, `balanced` or `low` for a fixed resolution cap. See the
[viewport budget](docs/glass-refraction.md#viewport-budget) for details.

The prototype uses named slots in an open shadow root on each discovered
scene. It leaves the light DOM under React's control. A shadow root cannot
be detached, so cleanup leaves a pass-through default slot on that host.
Use plain containers without application slots or other shadow trees.
Arbitrary stacking contexts and native top-layer dialogs are outside
the automatic model. Glass inside a scrolling article stays on CSS to
avoid nesting native drawable canvases. Unsupported layouts keep CSS glass.
Use `quality="css"` to opt out before any shadow root is attached.

## Single scene stack

For the button example below, install the button from your running server.
Change the port if Vite picked a different one.

```bash
npx shadcn@latest add http://localhost:5173/r/button.json
```

`GlassStack` ships with the core item and every glass control. In an existing
React layout, replace the container around the scene and its overlays.
Give the stack a size and keep the first JSX slot stable. A component or
fragment in that slot can contain any ordinary live scene content.

```tsx
import { GlassStack } from "@/components/liquid-glass/liquid-glass-stage"
import { Button } from "@/components/liquid-glass/button"

export function Hero() {
  return (
    <GlassStack className="grid h-80 place-items-center">
      <img className="size-full object-cover" src="/cover.jpg" alt="" />
      <Button asChild><a href="/photos">Open gallery</a></Button>
    </GlassStack>
  )
}
```

The first slot is mounted once in a full-size layer. Give its contents
their own sizing. The remaining children stay in the foreground. Nested
controls register automatically in DOM order and share one refraction
pass for up to eight surfaces, including a pressed selection. Empty stacks and stacks with no eligible
controls skip WebGL. A null first slot keeps the controls on CSS while
the scene loads. A stack in another stack's background stays on CSS.
For predictable results, keep ordinary HTML in the first slot.

The default `quality="auto"` caps supersampling at 2× and targets up to
two million backing pixels with a 1× floor. This adjusts on resize.
`high`, `balanced` and `low` cap resolution at 2×, 1.5× and 1× respectively.
`css` disables native rendering. You can pass `settings` and
`onRendererChange` just as for a stage. For fixed navigation and portals,
see [automatic glass](#automatic-glass) or use the stage API below for
explicit ordering. A stack does not inspect unrelated page content.

## A refractive stage

Pass the scene to `backdrop` once. Put the glass and its controls in
`children`. This example uses diagonal stripes so you can see the bend at
each edge without loading an image.

```tsx
import { LiquidGlass } from "@/components/liquid-glass/liquid-glass"
import { LiquidGlassStage } from "@/components/liquid-glass/liquid-glass-stage"

export function GlassPreview() {
  return (
    <LiquidGlassStage
      style={{ display: "grid", placeItems: "center", height: 260 }}
      backdrop={
        <div style={{
          height: "100%",
          background: "repeating-linear-gradient(45deg, #3554a3 0 24px, #e5dafa 24px 48px)",
        }} />
      }
      settings={{ refDispersion: 4 }}
    >
      <LiquidGlass material="panel" borderRadius={32}>
        <span style={{ color: "white" }}>Parallax Glass</span>
      </LiquidGlass>
    </LiquidGlassStage>
  )
}
```

Give the stage a measurable size. The backdrop fills the stage and does
not determine its height. **One WebGL draw computes refraction for all
active lenses in a stage.** The shader calculates the full bend directly
from each rounded outline. For `blurRadius` above 1, separate passes prepare
a cached Gaussian blur of the backdrop. Moving a lens over an unchanged
scene reuses that texture.

A stage handles up to eight visible glass surfaces including up to one
segmented selection. Within one stage, place the rear surface first in the DOM.
Each lens refracts the outlines and highlights behind it.
Additional controls keep their CSS material. Labels, buttons
and links stay sharp in the foreground. The stage never captures the
surrounding page or duplicates its content.

For fixed navigation, set `viewport` on the stage, pass the scrolling
content as its backdrop and position the navigation with `position: fixed`.
The stage reuses cached rows as you scroll.
See [scrolling backdrops](docs/glass-refraction.md#scrolling-backdrops)
for nested stages and decorative artwork.

## Independent glass layers

Use `layers` when a front surface should refract a finished rear panel,
including its text and controls. Give each lower stage a stable ID in
back-to-front order. The stage children are on top.

```tsx
<LiquidGlassStage
  style={{ height: 300 }}
  backdrop={<div style={{ height: "100%", background: "linear-gradient(125deg, #183496, #ac61ea)" }} />}
  layers={[{
    id: "panel",
    settings: { blurRadius: 6 },
    foreground: (
      <LiquidGlass width={248} height={190} style={{ position: "absolute", top: 24, left: 16 }}>
        <button>Panel controls</button>
      </LiquidGlass>
    ),
  }]}
  settings={{ blurRadius: 16 }}
>
  <LiquidGlass width={164} height={96} style={{ position: "absolute", top: 100, left: 100 }}>
    <button>Front controls</button>
  </LiquidGlass>
</LiquidGlassStage>
```

Each stage shares one canvas and renders its own glass in one refraction
draw. Only the supplied content participates. The original buttons remain
interactive. For a purely decorative pane, omit `foreground` and assign
`layer="panel"` on the corresponding surface. See the
[rendering notes](docs/glass-refraction.md#independent-stages) for costs and limitations.

## A standalone CSS control

Use `LiquidGlass` on its own for a frosted control over the existing page.

```tsx
import { LiquidGlass } from "@/components/liquid-glass/liquid-glass"

export function GlassButton() {
  return (
    <LiquidGlass
      width={156}
      height={48}
      borderRadius={24}
      material="control"
      materialMode="dark"
    >
      <button type="button" style={{ color: "white" }}>Open project</button>
    </LiquidGlass>
  )
}
```

The outer shell applies CSS blur and saturation directly to its backdrop.
The fill, inner shade, soft highlights and thin vector edges follow the
rounded outline. Children keep their own event handlers. Set foreground
colors to suit the chosen material.

## Browser behavior

| Setup | What appears |
| --- | --- |
| `LiquidGlassStage` with native HTML-in-Canvas and WebGL 2 element uploads | Refracted backdrop, dispersion, reflections, directional glare and press lighting |
| Stage in Safari, Firefox or a browser without the required APIs | The original backdrop with CSS glass |
| Standalone `LiquidGlass` | CSS blur, saturation, theme fills, directional edges and pointer light |

The stage starts with CSS and checks the native drawable APIs at runtime.
It loads the WebGL renderer as it approaches the viewport. After a successful
draw each active shell unmounts its CSS paint, SVG masks and pointer light.
The WebGL shader applies the base color, luminosity fill, tint, reflections
and lighting. A draggable capsule can still cast its CSS press shadow.
If the stage loses its WebGL context, it returns to CSS. Set `renderer="css"` on the
stage for a direct comparison. Inspect `data-glass-renderer` on the stage
or use `onRendererChange` to read the active mode in a client component.

## Material and lens settings

Inside a stage, CSS glass inherits the same settings as its WebGL layer.
An explicit stage or layer blur radius converts to CSS pixels using the
stage's pixel ratio limit. Without a configured radius, the control keeps
its preset blur. An explicit `material.blur` overrides either value.
Standalone controls keep their own presets.

Use `material` for the appearance of one control. The CSS and WebGL paths
share the same light and dark colors. CSS blur is measured in CSS pixels.
`fill` takes a `#RRGGBB` color and `tint` sets the opacity of the luminosity
layer from 0 to 1.

```tsx
<LiquidGlass
  width="100%"
  height={112}
  material={{ preset: "panel", blur: 4, fill: "#263455", tint: 0.54 }}
  pointerHighlight={false}
>
  Project details
</LiquidGlass>
```

| Presets | CSS blur | Dark appearance |
| --- | --- | --- |
| `ultraThin`, `thin`, `regular`, `thick`, `ultraThick` | 6 px | Black at 6%, 10%, 14%, 24% or 38% |
| `navigation`, `control`, `panel` | 3 px | `#262626` at 67% |
| `selectionPressed` | 0 px | A faint tint on its own. In WebGL navigation, the pressed chip adds only highlights and reflections. |

Light mode uses a white base at 62% and a `#f8f8f8` luminosity layer at 20%.
Explicit overrides apply after the mode is resolved. The component exports
`resolveGlassMaterial` for reading the resulting `blur`, `fill` and `tint`.

Use `settings` on `GlassRoot` or `LiquidGlassStage` to adjust the WebGL effect for all its lenses.
The stage merges partial settings with [the site defaults](registry/liquid-glass/studio/studio-settings.ts).

| Setting | Default | Effect |
| --- | --- | --- |
| `refThickness`, `refDistance`, `refFactor` | 20.3, 0.05, 1.76 | Bevel width, sampling distance and refractive index |
| `refSplay` | 36% | From 0% to 100%, spreads the visible pattern toward both ends of each edge. |
| `refDispersion` | 7.92 | Separation of red and blue around the green ray. Zero skips the extra samples. |
| `reflectionStrength`, `reflectionWidth`, `reflectionReach` | 100%, 2 px, 160 px | How strongly the rim reflects nearby light, how wide it is and how far it looks |
| `blurRadius`, `shellBlur` | 12, 0 | GPU blur radius in backing pixels and optional final shell blur in CSS pixels |
| `themeFill`, `saturation` | 100%, 110% | Theme paint strength and saturation before the fill |

Both WebGL blurs run on the GPU. A positive `shellBlur` softens the finished
glass inside its outline. Zero skips that step and its temporary textures.
Pass percentages as numbers, such as `reflectionStrength: 50` for 50%.
The [customizer](https://parallax-glass.vercel.app/customize) uses one
`GlassRoot` for the preview, toolbar, Dial Kit panel and dialogs.
Choose **Settings → View JSX** to copy an automatic `GlassRoot` example
or download its TSX source and JSON settings.
**Fallback only** switches the whole preview to CSS. Dial Kit preserves
WebGL-only values and disables their controls until WebGL resumes.
Edit opacity in the Fill and Tint color pickers. Under **Settings**, choose
**Site defaults** to restore the tuned lens or **Studio defaults** to try
the Studio lens. Both presets start with 36% splay.

## Component reference

### LiquidGlass

| Prop | Default | Behavior |
| --- | --- | --- |
| `children` | — | Foreground React content |
| `stateLayer`, `overlayLayer` | — | Selection and press feedback layers |
| `width`, `height` | 200, 80 | Numbers in pixels or CSS sizes such as `"100%"` |
| `borderRadius` | 20 | Corner radius in pixels |
| `material` | `"regular"` | Preset name or an object with `preset` and local overrides |
| `materialMode` | `"dark"` | `"dark"` or `"light"` for this surface |
| `renderer` | `"auto"` | Join the WebGL stage when available, or set `"css"` to keep this surface on CSS |
| `backdrop` | `true` | Set to `false` to disable this shell’s backdrop filter |
| `layer` | Enclosing foreground or top | Assign the glass material to a named stage. Use `foreground` to include its contents. |
| `reflectionWidth` | Inherited from the stage | Width of this surface’s WebGL reflection band in CSS pixels. Set to zero to disable reflections. |
| `materialProgress` | — | CSS expression from 0 to 1 for the shell’s blur and saturation |
| `pointerHighlight` | Enabled | Set to `false` to disable hover and press light |
| `pointerHighlightPreview` | — | Drive a highlight at normalized `x`, `y` and optional `strength`. In a stage this keeps the surface on CSS. |
| `pointerAttraction` | `true` | Opt out of the optional magnetic pointer by passing `false` |
| `className`, `style` | — | CSS class and inline styles for the shell |

### LiquidGlassStage

| Prop | Default | Behavior |
| --- | --- | --- |
| `backdrop` | Required | React content to draw behind the lenses |
| `children` | Required | Foreground glass and controls |
| `layers` | None | Ordered lower stages with an `id`, optional `settings` and optional live `foreground` |
| `settings` | `siteDefaults` | Partial `StudioSettings` from `studio/studio-settings` |
| `maxPixelRatio` | 2 | Caps WebGL backing resolution between 1 and 2 without resizing foreground controls. |
| `renderer` | `"auto"` | Attempt WebGL when supported, or use `"css"` to disable it |
| `onRendererChange` | — | Receives `"css"` or `"webgl"` |
| `className`, `style` | — | CSS class and inline styles for the stage |

## Updating an existing install

WebGL replaces the previous SVG refraction API. Review local changes before
updating the copied files. Remove old lens props, keep `blur`, `fill` and
`tint` in the surface material, and pass the background and lens settings
to [`LiquidGlassStage`](#a-refractive-stage). Standalone surfaces use CSS.

## Registry items

The shadcn-compatible controls have short item names. Merge this entry
into your project's `components.json` under `registries`, using the URL
of the server hosting this build.

```json
{
  "registries": {
    "@parallax": "http://localhost:5173/r/{name}.json"
  }
}
```

```bash
npx shadcn@latest add @parallax/button @parallax/icon-button @parallax/switch @parallax/slider @parallax/segmented-control @parallax/tab-bar
```

Each glass item includes `GlassRoot`. Wrap your app [once](#automatic-glass)
and use the controls directly. The root finds the background in supported
layouts and shares rendering work between lenses. Standalone controls
and browsers without native drawing keep their CSS material.

```tsx
import { Button } from "@/components/liquid-glass/button"

export function InstallLink() {
  return (
    <Button asChild variant="primary" size="lg">
      <a href="/installation">Install</a>
    </Button>
  )
}
```

On a fine pointer, press and drag a `Button` or `IconButton` to stretch it.
Releasing after a drag of more than 6 CSS pixels cancels the click.
The spring works with CSS and WebGL and respects reduced motion.
Set `pointerAttraction={false}` to opt out or `draggable` to reserve
native drag-and-drop. The optional `IOSPointer` adds hover attraction.

The six controls share `material`, `materialMode`, `pointerHighlight`,
`reflectionWidth` and `renderer`. Set `renderer="css"` to keep one control
on CSS, or set `quality="css"` on the root for the whole app. For tabs,
apply the options to `TabsList`. Labels, icons and focus targets remain
in the DOM. The animated segmented control uses Motion. The other five
controls use Radix UI. The [installation page](src/landing/installation.tsx)
includes an interactive example for every Registry item.

| Item | Exports | Usage |
| --- | --- | --- |
| `button` | `Button`, `GlassButton` | Native button props, `asChild`, `variant`, `size` |
| `icon-button` | `IconButton`, `GlassIconButton` | Provide `aria-label` or `aria-labelledby` |
| `switch` | `Switch`, `GlassSwitch` | `defaultChecked` or `checked` and `onCheckedChange` |
| `slider` | `Slider`, `GlassSlider` | Array values, `onValueChange`, optional `thumbLabels` for ranges |
| `segmented-control` | `SegmentedControl`, `GlassSegmentedControl` | Items with `value`, `label` and optional `disabled`, supports `defaultValue` and controlled selection |
| `tab-bar` | `Tabs`, `TabsList`, `TabsTrigger`, `TabsContent` | Place `material` and `materialMode` on the list |

The Switch and Slider show a white thumb at rest. Hold it to reveal the
glass underneath. A switch previews its new state past the midpoint and
commits on release. Drag back before releasing to keep the original value.
The slider keeps Radix values within bounds while the thumb and rail stretch
at either end. Only the active thumb lifts in a range. Both controls respect
reduced motion and use `--glass-accent` for the active rail color.

### Core and compositions

| Item | Motion | What it installs |
| --- | --- | --- |
| `liquid-glass` | No | Automatic root, CSS surface, explicit WebGL stage, materials and shaders |
| `liquid-glass-icon-pill` | No | Circular glass for an icon action |
| `liquid-glass-magnetic-pointer` | No | Attraction toward the native cursor, press deformation and spring return |
| `liquid-glass-navigation` | Yes | Segmented control with a stretching, draggable selection |
| `liquid-glass-capsule` | Yes | Free dragging, press deformation and optional leash utilities |
| `liquid-glass-menu` | Yes | Fixed glass trigger and popup menu |

To install a specific control, replace the registry filename.

```bash
pnpm dlx shadcn@latest add https://parallax-glass.vercel.app/r/liquid-glass-navigation.json
```

See the [composition guide](docs/liquid-glass-compositions.md) for
integration examples and dependencies.

## Local development

```bash
pnpm install
pnpm dev
```

The Vite playground runs at `http://localhost:5173` by default. Edit the
installable source in `registry/liquid-glass/` and the item definitions in
`registry/manifest.json`. An item can extend an earlier item's file list.
Declare its package dependencies directly. Regenerate `registry.json`
and `public/r/` before building the site.

```bash
pnpm registry:build
pnpm test
pnpm typecheck
pnpm build
```

See [the rendering notes](docs/glass-refraction.md) for visual checks
covering all four edges, pointer interaction and recovery after context loss.

## License

Parallax Glass is available under the [MIT License](LICENSE). The WebGL
optics adapt [Liquid Glass Studio](https://github.com/iyinchao/liquid-glass-studio)
by Charles Yin. Keep its [MIT notice](registry/liquid-glass/studio/LIQUID-GLASS-STUDIO-LICENSE.txt)
with the shader source.
