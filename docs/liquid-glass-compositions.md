# Parallax Glass compositions

Use the [shadcn Registry](../README.md#install) to copy the pieces you
need. The glass controls share the light and dark materials, rim lighting
and pointer feedback of `LiquidGlass`. The standalone magnetic pointer
can also move controls outside the glass components.

| Registry item | Main export | Motion dependency |
| --- | --- | --- |
| `liquid-glass` | `GlassRoot`, `LiquidGlass`, `LiquidGlassStage` | No |
| `liquid-glass-icon-pill` | `GlassIconPill` | No |
| `liquid-glass-magnetic-pointer` | `IOSPointer` | No |
| `liquid-glass-navigation` | `GlassSegmentedControl` | Yes |
| `liquid-glass-capsule` | `LiquidGlassCapsule` | Yes |
| `liquid-glass-menu` | `MorphMenu`, `GlassShellBackdrop` | Yes |

Each item includes its required files. The CLI adds `motion` only for the
three controls that use it for dragging, snapping or resizing.

## Segmented navigation

```bash
pnpm dlx shadcn@latest add https://parallax-glass.vercel.app/r/liquid-glass-navigation.json
```

```tsx
"use client"

import { useState } from "react"
import { GlassSegmentedControl } from "@/components/liquid-glass/compositions/glass-segmented-control"

export function ProjectFilter() {
  const [value, setValue] = useState("all")
  return (
    <GlassSegmentedControl
      items={[
        { value: "all", label: "All" },
        { value: "saved", label: "Saved" },
        { value: "recent", label: "Recent" },
      ]}
      value={value}
      onValueChange={setValue}
      material="navigation"
    />
  )
}
```

The default selection lifts from 40 to 56 CSS pixels high and widens by
14%. Set `radialExpansion` to specify a fixed expansion on every side.
During a drag, the leading edge pulls ahead of the spring by up to 8% of
one item width. The chip compresses slightly on landing. A click or arrow
key moves the selection with a shorter lift. Reduced motion skips the
lift and snap animations.

In a WebGL stage the bar refracts the backdrop. The pressed chip adds
highlights and reflections while the bar stays in place. Plain text grows
under the moving chip and changes color at its edges. Custom React labels
retain their own layout. Each item keeps a single live, accessible label.

The control reports the selected value on release. Use `onValueChange` for
filtering or navigation. An item with an `href` renders as a link and
preserves native modifier-click behavior.

## Icon actions and magnetic attraction

`GlassIconPill` draws a circular surface. Put a button or link inside and
give icon-only controls an accessible name.

```tsx
import { GlassIconPill } from "@/components/liquid-glass/compositions/glass-icon-pill"

export function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <GlassIconPill size={48} material="control">
      <button type="button" aria-label="Close" onClick={onClose}>×</button>
    </GlassIconPill>
  )
}
```

Registry `Button` and `IconButton` include elastic press and drag feedback
on fine pointers. Dragging moves the control by up to 8 CSS pixels.
Set `pointerAttraction={false}` to keep the simple press.
For hover attraction, install `liquid-glass-magnetic-pointer` and mount
`<IOSPointer />` once near the root. Import it from
`components/liquid-glass/compositions/ios-pointer`. Buttons and links
inside glass follow the native cursor on fine-pointer devices. Mark
additional elements with `data-ios-pointer-target`.

Attraction moves the control. Pointer lighting brightens its surface.
On `LiquidGlass`, use `pointerAttraction={false}` and
`pointerHighlight={false}` to disable them independently.

## Draggable capsule

Place `LiquidGlassCapsule` in a positioned container. Give it an initial
position with `initial={{ x: 24, y: 24 }}` and optionally pass a parent ref
as `dragConstraints`. The shell squashes on press, stretches with horizontal
velocity and settles where you release it. Its label stays at its original
scale. The item also includes the separate `useGlassLeash` hook for a
spring return.

## Expanding menu

Place `MorphMenu.Trigger` and `MorphMenu.Content` inside
`MorphMenu.Container`, under `MorphMenu.Root`. Both surfaces use the
`panel` material by default. Set `material` and `materialMode` on the
container to change both. Supply a custom `backdrop` to replace the
built-in `GlassShellBackdrop` or use `backdrop={null}` for a plain container.
Click the trigger to toggle the panel. Both surfaces retain their dimensions
when the pointer moves over them, with `offset` setting the gap.

```tsx
import { MorphMenu } from "@/components/liquid-glass/compositions/morph-menu"

export function ProjectMenu({ onSave }: { onSave: () => void }) {
  return (
    <MorphMenu.Root direction="bottom" anchor="start">
      <MorphMenu.Container menuWidth={180}>
        <MorphMenu.Trigger aria-label="Project actions">•••</MorphMenu.Trigger>
        <MorphMenu.Content style={{ padding: 16 }}>
          <MorphMenu.Item onSelect={onSave}>Save project</MorphMenu.Item>
        </MorphMenu.Content>
      </MorphMenu.Container>
    </MorphMenu.Root>
  )
}
```

Escape and outside presses dismiss the menu by default. Use `open` and
`onOpenChange` on the root when the application owns its state.

## Adding refraction

Wrap your app once in [`GlassRoot`](../README.md#automatic-glass).
Keep artwork and controls in separate layers of a positioned, clipped
card or use fixed navigation alongside the page content. Give the scene
room for the full drag area or expanded menu. Standalone components use CSS.

For explicit layers, [`LiquidGlassStage`](../README.md#a-refractive-stage)
still accepts a `backdrop` prop.
Each stage draws up to eight visible glass surfaces in one WebGL draw.
A pressed chip occupies one slot. The shader also draws one
segmented selection. Additional controls keep their CSS lighting. The stage uses
the same CSS material throughout when the browser lacks the required
native drawing APIs.
