# Parallax Glass

Liquid Glass surfaces and controls for React. `LiquidGlassStage` uses
WebGL 2 to refract a supplied backdrop, reflect nearby colors along the
rim and light up the point where you press. Controls keep their CSS blur,
tint and directional highlights when WebGL or native drawing is unavailable.

[Live demo](https://parallax-glass.vercel.app/) ·
[Material customizer](https://parallax-glass.vercel.app/customize) ·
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

A stage handles up to eight visible glass surfaces and one segmented
selection. Within one stage, place the rear surface first in the DOM.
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

Use `settings` on the stage to adjust the WebGL effect for all its lenses.
The stage merges partial settings with [the site defaults](registry/liquid-glass/studio/studio-settings.ts).

| Setting | Default | Effect |
| --- | --- | --- |
| `refThickness`, `refDistance`, `refFactor` | 20.3, 0.05, 1.76 | Bevel width, sampling distance and refractive index |
| `refSplay` | 0% | From 0% to 100%, spreads the visible pattern toward both ends of each edge. |
| `refDispersion` | 7.92 | Separation of red and blue around the green ray. Zero skips the extra samples. |
| `reflectionStrength`, `reflectionWidth`, `reflectionReach` | 100%, 2 px, 160 px | How strongly the rim reflects nearby light, how wide it is and how far it looks |
| `blurRadius`, `shellBlur` | 12, 0 | GPU blur radius in backing pixels and optional final shell blur in CSS pixels |
| `themeFill`, `saturation` | 100%, 110% | Theme paint strength and saturation before the fill |

Both WebGL blurs run on the GPU. A positive `shellBlur` softens the finished
glass inside its outline. Zero skips that step and its temporary textures.
Pass percentages as numbers, such as `reflectionStrength: 50` for 50%.
The [customizer](https://parallax-glass.vercel.app/customize) generates
React JSX from the preview. Choose **View JSX** in the toolbar or under
**Settings** to copy the component or download its TSX source and JSON settings.
**Fallback only** switches the whole preview to CSS. Dial Kit preserves
WebGL-only values and disables their controls until WebGL resumes.
Edit opacity in the Fill and Tint color pickers. Under **Settings**, choose
**Site defaults** to restore the tuned lens or **Studio defaults** to try
the original settings.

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

| Item | Motion | What it installs |
| --- | --- | --- |
| `liquid-glass` | No | CSS surface, WebGL stage, materials and shaders |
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
`registry.json`. Regenerate the files in `public/r/` before building the site.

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
